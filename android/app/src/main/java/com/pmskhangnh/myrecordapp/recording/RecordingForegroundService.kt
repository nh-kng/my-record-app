package com.pmskhangnh.myrecordapp.recording

import android.Manifest
import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.util.Log
import androidx.core.content.ContextCompat
import com.pmskhangnh.myrecordapp.MainActivity
import com.pmskhangnh.myrecordapp.R
import java.io.File
import kotlin.math.sqrt

class RecordingForegroundService : Service() {
    private val stateLock = Any()

    private lateinit var sessionStore: RecordingSessionStore
    private lateinit var chunksDirectory: File

    @Volatile
    private var currentState = RecordingServiceState()

    @Volatile
    private var audioRecord: AudioRecord? = null

    @Volatile
    private var recordingThread: Thread? = null

    @Volatile
    private var shouldStopCapture = false

    private var activeChunk: ActiveChunkWriter? = null
    private var lastNotificationSecond = -1L
    private val notificationHandler = Handler(Looper.getMainLooper())
    private val notificationTicker = object : Runnable {
        override fun run() {
            val state = snapshotState()
            if (state.status != RecordingServiceState.STATUS_RECORDING) {
                return
            }

            updateNotificationIfNeeded(state)

            val now = System.currentTimeMillis()
            val delayToNextSecond = (NOTIFICATION_TICK_MS - (now % NOTIFICATION_TICK_MS))
                .coerceAtLeast(1L)
            notificationHandler.postDelayed(this, delayToNextSecond)
        }
    }

    override fun onCreate() {
        super.onCreate()
        sessionStore = RecordingSessionStore(applicationContext)
        chunksDirectory = File(filesDir, AUDIO_CHUNKS_DIR_NAME).apply { mkdirs() }
        currentState = sessionStore.loadState()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val action = intent?.action

        when (action) {
            ACTION_START_RECORDING -> handleStartRecording(
                sampleRate = intent.getIntExtra(
                    EXTRA_SAMPLE_RATE,
                    RecordingServiceState.DEFAULT_SAMPLE_RATE,
                ),
                chunkSeconds = intent.getIntExtra(
                    EXTRA_CHUNK_SECONDS,
                    RecordingServiceState.DEFAULT_CHUNK_SECONDS,
                ),
            )

            ACTION_PAUSE_RECORDING -> handlePauseRecording()
            ACTION_RESUME_RECORDING -> handleResumeRecording()
            ACTION_STOP_RECORDING -> handleStopRecording()
            ACTION_CANCEL_RECORDING -> handleCancelRecording()
            ACTION_CLEAR_SESSION -> handleClearSession()
            null -> handleRestart()
            else -> Log.w(TAG, "Ignoring unknown action: $action")
        }

        return START_STICKY
    }

    override fun onTaskRemoved(rootIntent: Intent?) {
        synchronized(stateLock) {
            sessionStore.saveState(currentState)
        }
        super.onTaskRemoved(rootIntent)
    }

    override fun onDestroy() {
        stopNotificationTicker()
        stopCaptureLoop(finalizeChunk = false, markFinal = false, emitChunk = false)
        super.onDestroy()
    }

    private fun handleRestart() {
        val snapshot = synchronized(stateLock) { currentState }
        if (!snapshot.isActive()) {
            stopSelf()
            return
        }

        ensureChannel()
        startForegroundCompat(
            NOTIFICATION_ID,
            buildNotification(
                status = snapshot.status,
                elapsedMillis = snapshot.durationMillis(System.currentTimeMillis()),
            ),
        )

        if (snapshot.status == RecordingServiceState.STATUS_RECORDING && audioRecord == null) {
            runCatching {
                startCaptureLoop(snapshot.sampleRate)
            }.onFailure { error ->
                Log.e(TAG, "Failed to recover active recorder", error)
                emitError("Failed to recover active recording session")
                handleStopRecording()
            }
        }
    }

    private fun handleStartRecording(sampleRate: Int, chunkSeconds: Int) {
        if (!hasMicrophonePermission()) {
            emitError("Microphone permission denied")
            return
        }

        synchronized(stateLock) {
            if (currentState.isActive()) {
                emitState(currentState)
                return
            }
        }

        ensureChannel()

        val now = System.currentTimeMillis()
        val nextState = RecordingServiceState(
            status = RecordingServiceState.STATUS_RECORDING,
            sessionId = now.toString(),
            startedAtMillis = now,
            accumulatedDurationMillis = 0L,
            resumedAtMillis = now,
            sampleRate = sampleRate.coerceAtLeast(8_000),
            chunkSeconds = chunkSeconds.coerceAtLeast(1),
            nextSequence = 1,
            chunks = emptyList(),
        )

        clearChunkFiles()
        synchronized(stateLock) {
            currentState = nextState
            sessionStore.saveState(currentState)
        }

        startForegroundCompat(
            NOTIFICATION_ID,
            buildNotification(status = nextState.status, elapsedMillis = 0L),
        )
        startNotificationTicker()

        runCatching {
            startCaptureLoop(nextState.sampleRate)
            emitState(snapshotState())
        }.onFailure { error ->
            Log.e(TAG, "Failed to start recording", error)
            stopCaptureLoop(finalizeChunk = false, markFinal = false, emitChunk = false)
            synchronized(stateLock) {
                currentState = RecordingServiceState(status = RecordingServiceState.STATUS_ERROR)
                sessionStore.saveState(currentState)
            }
            stopForegroundAndSelf()
            emitError("Failed to start recording")
        }
    }

    private fun handlePauseRecording() {
        val pausedState = synchronized(stateLock) {
            val state = currentState
            if (state.status != RecordingServiceState.STATUS_RECORDING) {
                return
            }

            val nextState = state.copy(
                status = RecordingServiceState.STATUS_PAUSED,
                accumulatedDurationMillis = state.durationMillis(System.currentTimeMillis()),
                resumedAtMillis = 0L,
            )
            currentState = nextState
            sessionStore.saveState(nextState)
            nextState
        }

        stopCaptureLoop(finalizeChunk = true, markFinal = false, emitChunk = true)
        stopNotificationTicker()
        updateNotification(pausedState)
        emitLevel(0.0)
        emitState(pausedState)
    }

    private fun handleResumeRecording() {
        val resumedState = synchronized(stateLock) {
            val state = currentState
            if (state.status != RecordingServiceState.STATUS_PAUSED) {
                return
            }

            val nextState = state.copy(
                status = RecordingServiceState.STATUS_RECORDING,
                resumedAtMillis = System.currentTimeMillis(),
            )
            currentState = nextState
            sessionStore.saveState(nextState)
            nextState
        }

        startNotificationTicker()
        updateNotification(resumedState)
        runCatching {
            startCaptureLoop(resumedState.sampleRate)
            emitState(snapshotState())
        }.onFailure { error ->
            Log.e(TAG, "Failed to resume recording", error)
            emitError("Failed to resume recording")
            handlePauseRecording()
        }
    }

    private fun handleStopRecording() {
        val stoppingState = synchronized(stateLock) {
            val state = currentState
            if (!state.isActive()) {
                return
            }

            val nextState = state.copy(status = RecordingServiceState.STATUS_STOPPING)
            currentState = nextState
            sessionStore.saveState(nextState)
            nextState
        }

        stopNotificationTicker()
        updateNotification(stoppingState)
        emitState(stoppingState)

        stopCaptureLoop(finalizeChunk = true, markFinal = true, emitChunk = true)

        val completedState = synchronized(stateLock) {
            val state = currentState
            val accumulated = when (state.status) {
                RecordingServiceState.STATUS_RECORDING,
                RecordingServiceState.STATUS_STOPPING,
                -> state.durationMillis(System.currentTimeMillis())

                else -> state.accumulatedDurationMillis
            }

            val nextState = state.copy(
                status = RecordingServiceState.STATUS_COMPLETED,
                accumulatedDurationMillis = accumulated,
                resumedAtMillis = 0L,
            )
            currentState = nextState
            sessionStore.saveState(nextState)
            nextState
        }

        stopForegroundAndSelf(removeSession = false)
        completedState.toCompletedSession()?.let(::emitCompleted)
        emitLevel(0.0)
        emitState(completedState)
    }

    private fun handleCancelRecording() {
        val canCancel = synchronized(stateLock) { currentState.isActive() || currentState.status == RecordingServiceState.STATUS_COMPLETED }
        if (!canCancel) {
            return
        }

        stopNotificationTicker()
        stopCaptureLoop(finalizeChunk = false, markFinal = false, emitChunk = false)
        clearChunkFiles()
        synchronized(stateLock) {
            currentState = RecordingServiceState(status = RecordingServiceState.STATUS_CANCELLED)
            sessionStore.clear()
        }
        stopForegroundAndSelf()
        emitLevel(0.0)
        emitState(RecordingServiceState(status = RecordingServiceState.STATUS_CANCELLED))
    }

    private fun handleClearSession() {
        val snapshot = synchronized(stateLock) {
            if (currentState.isActive()) {
                emitError("Cannot clear an active recording session")
                return
            }

            currentState = RecordingServiceState()
            sessionStore.clear()
            currentState
        }

        clearChunkFiles()
        emitState(snapshot)
    }

    @SuppressLint("MissingPermission")
    private fun startCaptureLoop(sampleRate: Int) {
        if (audioRecord != null || recordingThread != null) {
            return
        }

        val minBufferSize = AudioRecord.getMinBufferSize(
            sampleRate,
            AudioFormat.CHANNEL_IN_MONO,
            AudioFormat.ENCODING_PCM_16BIT,
        )
        check(minBufferSize > 0) { "Invalid AudioRecord buffer size: $minBufferSize" }

        val bufferSize = maxOf(minBufferSize, sampleRate * BYTES_PER_SAMPLE)
        val recorder = AudioRecord(
            MediaRecorder.AudioSource.MIC,
            sampleRate,
            AudioFormat.CHANNEL_IN_MONO,
            AudioFormat.ENCODING_PCM_16BIT,
            bufferSize,
        )
        check(recorder.state == AudioRecord.STATE_INITIALIZED) { "AudioRecord initialization failed" }

        shouldStopCapture = false
        recorder.startRecording()
        audioRecord = recorder

        val captureThread = Thread(
            {
                captureLoop(bufferSize)
            },
            "recording-foreground-service",
        )
        recordingThread = captureThread
        captureThread.start()
    }

    private fun captureLoop(bufferSize: Int) {
        val buffer = ByteArray(bufferSize)

        while (!shouldStopCapture) {
            val recorder = audioRecord ?: break
            val read = recorder.read(buffer, 0, buffer.size)

            when {
                read > 0 -> {
                    val activeWriter = synchronized(stateLock) {
                        activeChunk ?: createChunkWriterLocked()
                    }
                    activeWriter.writer.append(buffer, read)
                    emitLevel(calculateLevel(buffer, read))

                    val maxChunkBytes = snapshotState().sampleRate * BYTES_PER_SAMPLE * snapshotState().chunkSeconds
                    if (activeWriter.writer.bytesWritten() >= maxChunkBytes) {
                        synchronized(stateLock) {
                            finalizeActiveChunkLocked(isFinal = false, emitChunk = true)
                            createChunkWriterLocked()
                        }
                        emitState(snapshotState())
                    }
                }

                read == AudioRecord.ERROR_DEAD_OBJECT -> {
                    emitError("Recording device became unavailable")
                    break
                }

                read == AudioRecord.ERROR_INVALID_OPERATION || read == AudioRecord.ERROR_BAD_VALUE -> {
                    emitError("Recording failed")
                    break
                }
            }
        }
    }

    private fun stopCaptureLoop(
        finalizeChunk: Boolean,
        markFinal: Boolean,
        emitChunk: Boolean,
    ) {
        shouldStopCapture = true

        audioRecord?.runCatching {
            stop()
        }
        audioRecord?.release()
        audioRecord = null

        recordingThread?.join(500L)
        recordingThread = null

        synchronized(stateLock) {
            if (finalizeChunk) {
                finalizeActiveChunkLocked(markFinal, emitChunk)
            } else {
                activeChunk?.runCatching {
                    writer.close()
                }
                activeChunk = null
            }
        }
    }

    private fun createChunkWriterLocked(): ActiveChunkWriter {
        val sequence = currentState.nextSequence.coerceAtLeast(1)
        val file = File(chunksDirectory, String.format("chunk_%04d.wav", sequence))
        val writer = WavChunkWriter(file, currentState.sampleRate)
        return ActiveChunkWriter(
            sequence = sequence,
            file = file,
            writer = writer,
            createdAtMillis = System.currentTimeMillis(),
        ).also { activeChunk = it }
    }

    private fun finalizeActiveChunkLocked(isFinal: Boolean, emitChunk: Boolean) {
        val chunk = activeChunk ?: return
        activeChunk = null

        runCatching {
            chunk.writer.close()
        }.onFailure {
            Log.e(TAG, "Failed to close WAV chunk", it)
            chunk.file.delete()
            return
        }

        val sizeBytes = chunk.file.length()
        if (sizeBytes <= WAV_HEADER_SIZE) {
            chunk.file.delete()
            return
        }

        val normalizedChunk = RecordingChunkInfo(
            sequence = chunk.sequence,
            path = chunk.file.absolutePath,
            sizeBytes = sizeBytes,
            mimeType = "audio/wav",
            createdAtMillis = chunk.createdAtMillis,
            isFinal = isFinal,
        )

        val nextChunks = currentState.chunks
            .filterNot { it.sequence == normalizedChunk.sequence }
            .plus(normalizedChunk)
            .sortedBy { it.sequence }

        currentState = currentState.copy(
            chunks = nextChunks,
            nextSequence = normalizedChunk.sequence + 1,
        )
        sessionStore.saveState(currentState)

        if (emitChunk) {
            emitChunk(normalizedChunk)
        }
    }

    private fun updateNotification(state: RecordingServiceState) {
        ensureChannel()
        val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        manager.notify(
            NOTIFICATION_ID,
            buildNotification(
                status = state.status,
                elapsedMillis = state.durationMillis(System.currentTimeMillis()),
            ),
        )
    }

    private fun updateNotificationIfNeeded(state: RecordingServiceState) {
        val elapsedMillis = state.durationMillis(System.currentTimeMillis())
        val second = elapsedMillis / 1000L

        if (second == lastNotificationSecond) {
            return
        }

        lastNotificationSecond = second
        updateNotification(state)
    }

    private fun stopForegroundAndSelf(removeSession: Boolean = true) {
        stopNotificationTicker()
        val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        manager.cancel(NOTIFICATION_ID)

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            stopForeground(STOP_FOREGROUND_REMOVE)
        } else {
            @Suppress("DEPRECATION")
            stopForeground(true)
        }

        if (removeSession) {
            synchronized(stateLock) {
                currentState = RecordingServiceState()
                sessionStore.clear()
            }
        }

        stopSelf()
    }

    private fun buildNotification(status: String, elapsedMillis: Long): Notification {
        val paused = status == RecordingServiceState.STATUS_PAUSED
        val statusText = getString(
            when (status) {
                RecordingServiceState.STATUS_PAUSED -> R.string.recording_notification_paused_text
                RecordingServiceState.STATUS_STOPPING -> R.string.recording_notification_stopping_text
                else -> R.string.recording_notification_text
            },
        )

        val openAppIntent = Intent(
            Intent.ACTION_VIEW,
            Uri.parse("myrecordapp://recorder"),
            this,
            MainActivity::class.java,
        ).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }

        val builder = newNotificationBuilder()
            .setSmallIcon(R.drawable.ic_notif_mic)
            .setColor(getColorCompat(R.color.recording_accent))
            .setContentIntent(
                PendingIntent.getActivity(
                    this,
                    REQUEST_OPEN,
                    openAppIntent,
                    pendingIntentFlags(mutable = false),
                ),
            )
            .setOngoing(status != RecordingServiceState.STATUS_STOPPING)
            .setOnlyAlertOnce(true)
            .setCategory(Notification.CATEGORY_SERVICE)
            .setPriority(Notification.PRIORITY_LOW)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setColorized(false)

        applyTimerStyle(
            builder = builder,
            elapsedMillis = elapsedMillis,
            statusText = statusText,
            paused = paused || status == RecordingServiceState.STATUS_STOPPING,
        )

        if (status != RecordingServiceState.STATUS_STOPPING) {
            builder.addAction(
                Notification.Action.Builder(
                    if (paused) R.drawable.ic_notif_play else R.drawable.ic_notif_pause,
                    getString(
                        if (paused) R.string.recording_notification_action_resume
                        else R.string.recording_notification_action_pause,
                    ),
                    servicePending(if (paused) ACTION_RESUME_RECORDING else ACTION_PAUSE_RECORDING),
                ).build(),
            )

            builder.addAction(
                Notification.Action.Builder(
                    R.drawable.ic_notif_stop,
                    getString(R.string.recording_notification_action_stop),
                    servicePending(ACTION_STOP_RECORDING),
                ).build(),
            )

            builder.addAction(
                Notification.Action.Builder(
                    R.drawable.ic_notif_close,
                    getString(R.string.recording_notification_action_cancel),
                    servicePending(ACTION_CANCEL_RECORDING),
                ).build(),
            )
        }

        return builder.build().also(::logPromotionDiagnostics)
    }

    private fun applyTimerStyle(
        builder: Notification.Builder,
        elapsedMillis: Long,
        statusText: String,
        paused: Boolean,
    ) {
        val elapsedText = formatElapsed(elapsedMillis)

        if (!paused) {
            builder
                .setContentTitle(elapsedText)
                .setContentText(statusText)
                .setUsesChronometer(false)
                .setShowWhen(false)
                .setWhen(0)
                .setStyle(
                    Notification.BigTextStyle()
                        .setBigContentTitle(elapsedText)
                        .bigText(statusText),
                )
            return
        }

        builder
            .setContentTitle(elapsedText)
            .setContentText(statusText)
            .setUsesChronometer(false)
            .setShowWhen(false)
            .setWhen(0)
            .setStyle(
                Notification.BigTextStyle()
                    .setBigContentTitle(elapsedText)
                    .bigText(statusText),
            )
    }

    private fun startNotificationTicker() {
        notificationHandler.removeCallbacks(notificationTicker)
        lastNotificationSecond = -1L
        notificationHandler.post(notificationTicker)
    }

    private fun stopNotificationTicker() {
        notificationHandler.removeCallbacks(notificationTicker)
        lastNotificationSecond = -1L
    }

    private fun newNotificationBuilder(): Notification.Builder {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Notification.Builder(this, CHANNEL_ID)
        } else {
            @Suppress("DEPRECATION")
            Notification.Builder(this)
        }
    }

    private fun ensureChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            return
        }

        val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (manager.getNotificationChannel(CHANNEL_ID) != null) {
            return
        }

        val channel = NotificationChannel(
            CHANNEL_ID,
            getString(R.string.recording_notification_channel_name),
            NotificationManager.IMPORTANCE_LOW,
        ).apply {
            description = getString(R.string.recording_notification_channel_description)
            setShowBadge(false)
            enableLights(false)
            enableVibration(false)
            setSound(null, null)
        }

        manager.createNotificationChannel(channel)
    }

    private fun startForegroundCompat(id: Int, notification: Notification) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(id, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE)
        } else {
            startForeground(id, notification)
        }
    }

    private fun servicePending(action: String): PendingIntent {
        val intent = Intent(this, RecordingForegroundService::class.java).apply {
            this.action = action
        }
        return PendingIntent.getService(
            this,
            action.hashCode(),
            intent,
            pendingIntentFlags(mutable = false),
        )
    }

    private fun pendingIntentFlags(mutable: Boolean): Int {
        var flags = PendingIntent.FLAG_UPDATE_CURRENT

        flags = if (mutable) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                flags or PendingIntent.FLAG_MUTABLE
            } else {
                flags
            }
        } else {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                flags or PendingIntent.FLAG_IMMUTABLE
            } else {
                flags
            }
        }

        return flags
    }

    private fun formatElapsed(elapsedMillis: Long): String {
        val totalSeconds = (elapsedMillis / 1000).coerceAtLeast(0)
        val hours = totalSeconds / 3600
        val minutes = (totalSeconds % 3600) / 60
        val seconds = totalSeconds % 60

        return if (hours > 0) {
            String.format("%d:%02d:%02d", hours, minutes, seconds)
        } else {
            String.format("%02d:%02d", minutes, seconds)
        }
    }

    private fun getColorCompat(colorRes: Int): Int {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            getColor(colorRes)
        } else {
            @Suppress("DEPRECATION")
            resources.getColor(colorRes)
        }
    }

    private fun hasMicrophonePermission(): Boolean {
        return ContextCompat.checkSelfPermission(
            this,
            Manifest.permission.RECORD_AUDIO,
        ) == PackageManager.PERMISSION_GRANTED
    }

    private fun clearChunkFiles() {
        chunksDirectory.listFiles()?.forEach { file ->
            if (!file.delete()) {
                Log.w(TAG, "Failed to delete chunk file ${file.absolutePath}")
            }
        }
    }

    private fun snapshotState(): RecordingServiceState {
        return synchronized(stateLock) { currentState }
    }

    private fun emitState(state: RecordingServiceState) {
        RecordingNotificationModule.emitState(state)
    }

    private fun emitChunk(chunk: RecordingChunkInfo) {
        RecordingNotificationModule.emitChunk(chunk)
    }

    private fun emitLevel(level: Double) {
        RecordingNotificationModule.emitLevel(level)
    }

    private fun emitCompleted(session: RecordingSessionInfo) {
        RecordingNotificationModule.emitCompleted(session)
    }

    private fun emitError(message: String) {
        RecordingNotificationModule.emitError(message)
    }

    private fun calculateLevel(buffer: ByteArray, length: Int): Double {
        var sampleCount = 0
        var totalSquare = 0.0

        var index = 0
        while (index + 1 < length) {
            val sample = ((buffer[index + 1].toInt() shl 8) or (buffer[index].toInt() and 0xFF)).toShort()
            val normalized = sample / 32768.0
            totalSquare += normalized * normalized
            sampleCount += 1
            index += 2
        }

        if (sampleCount == 0) {
            return 0.0
        }

        return sqrt(totalSquare / sampleCount).coerceIn(0.0, 1.0)
    }

    private fun logPromotionDiagnostics(notification: Notification) {
        if (Build.VERSION.SDK_INT < 36) {
            return
        }

        val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

        Log.d(
            TAG,
            "Live update diagnostics: " +
                "promotable=${notification.hasPromotableCharacteristics()}, " +
                "canPostPromoted=${manager.canPostPromotedNotifications()}",
        )
    }

    private data class ActiveChunkWriter(
        val sequence: Int,
        val file: File,
        val writer: WavChunkWriter,
        val createdAtMillis: Long,
    )

    companion object {
        private const val TAG = "RecordingService"
        private const val CHANNEL_ID = "recording_channel"
        private const val NOTIFICATION_ID = 41_001
        private const val REQUEST_OPEN = 101
        private const val BYTES_PER_SAMPLE = 2
        private const val NOTIFICATION_TICK_MS = 1000L
        private const val WAV_HEADER_SIZE = 44L
        private const val AUDIO_CHUNKS_DIR_NAME = "AudioChunks"

        const val ACTION_START_RECORDING = "com.pmskhangnh.myrecordapp.recording.START"
        const val ACTION_PAUSE_RECORDING = "com.pmskhangnh.myrecordapp.recording.PAUSE"
        const val ACTION_RESUME_RECORDING = "com.pmskhangnh.myrecordapp.recording.RESUME"
        const val ACTION_STOP_RECORDING = "com.pmskhangnh.myrecordapp.recording.STOP"
        const val ACTION_CANCEL_RECORDING = "com.pmskhangnh.myrecordapp.recording.CANCEL"
        const val ACTION_CLEAR_SESSION = "com.pmskhangnh.myrecordapp.recording.CLEAR_SESSION"
        const val EXTRA_SAMPLE_RATE = "sampleRate"
        const val EXTRA_CHUNK_SECONDS = "chunkSeconds"

        fun startRecording(
            context: Context,
            sampleRate: Int,
            chunkSeconds: Int,
        ) {
            val intent = Intent(context, RecordingForegroundService::class.java).apply {
                action = ACTION_START_RECORDING
                putExtra(EXTRA_SAMPLE_RATE, sampleRate)
                putExtra(EXTRA_CHUNK_SECONDS, chunkSeconds)
            }
            ContextCompat.startForegroundService(context, intent)
        }

        fun pauseRecording(context: Context) {
            context.startService(
                Intent(context, RecordingForegroundService::class.java).apply {
                    action = ACTION_PAUSE_RECORDING
                },
            )
        }

        fun resumeRecording(context: Context) {
            context.startService(
                Intent(context, RecordingForegroundService::class.java).apply {
                    action = ACTION_RESUME_RECORDING
                },
            )
        }

        fun stopRecording(context: Context) {
            context.startService(
                Intent(context, RecordingForegroundService::class.java).apply {
                    action = ACTION_STOP_RECORDING
                },
            )
        }

        fun cancelRecording(context: Context) {
            context.startService(
                Intent(context, RecordingForegroundService::class.java).apply {
                    action = ACTION_CANCEL_RECORDING
                },
            )
        }

        fun clearSession(context: Context) {
            context.startService(
                Intent(context, RecordingForegroundService::class.java).apply {
                    action = ACTION_CLEAR_SESSION
                },
            )
        }

        fun loadPersistedState(context: Context): RecordingServiceState {
            return RecordingSessionStore(context.applicationContext).loadState()
        }
    }
}
