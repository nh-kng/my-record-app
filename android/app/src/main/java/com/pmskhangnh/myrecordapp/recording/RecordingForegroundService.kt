package com.pmskhangnh.myrecordapp.recording

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.os.SystemClock
import android.util.Log
import com.pmskhangnh.myrecordapp.MainActivity
import com.pmskhangnh.myrecordapp.R

class RecordingForegroundService : Service() {

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val action = intent?.action ?: ACTION_START

        when (action) {
            ACTION_START -> handleStart(
                elapsedAtStartMillis = intent?.getLongExtra(EXTRA_ELAPSED_MILLIS, 0L) ?: 0L,
            )

            ACTION_SET_PAUSED -> handleSetPaused(
                paused = intent?.getBooleanExtra(EXTRA_PAUSED, false) ?: false,
                elapsedMillis = intent?.getLongExtra(EXTRA_ELAPSED_MILLIS, 0L) ?: 0L,
            )

            ACTION_STOP -> handleStop()
        }

        return START_NOT_STICKY
    }

    private fun handleStart(elapsedAtStartMillis: Long) {
        ensureChannel()

        val notification = buildNotification(
            paused = false,
            elapsedMillis = elapsedAtStartMillis,
        )

        startForegroundCompat(NOTIFICATION_ID, notification)
    }

    private fun handleSetPaused(paused: Boolean, elapsedMillis: Long) {
        val notification = buildNotification(
            paused = paused,
            elapsedMillis = elapsedMillis,
        )

        val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        manager.notify(NOTIFICATION_ID, notification)
    }

    private fun handleStop() {
        val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        manager.cancel(NOTIFICATION_ID)

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            stopForeground(STOP_FOREGROUND_REMOVE)
        } else {
            @Suppress("DEPRECATION")
            stopForeground(true)
        }

        stopSelf()
    }

    override fun onDestroy() {
        val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        manager.cancel(NOTIFICATION_ID)
        super.onDestroy()
    }

    private fun startForegroundCompat(id: Int, notification: Notification) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(id, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE)
        } else {
            startForeground(id, notification)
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

    private fun buildNotification(paused: Boolean, elapsedMillis: Long): Notification {
        val statusText = getString(R.string.recording_notification_text)

        val openAppIntent = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }

        val openAppPending = PendingIntent.getActivity(
            this,
            REQUEST_OPEN,
            openAppIntent,
            pendingIntentFlags(mutable = false),
        )

        val builder = newNotificationBuilder()
            .setSmallIcon(R.drawable.ic_notif_mic)
            .setColor(getColorCompat(R.color.recording_accent))
            .setContentIntent(openAppPending)
            .setDeleteIntent(actionPending(ACTION_CANCEL))
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setCategory(Notification.CATEGORY_SERVICE)
            .setPriority(Notification.PRIORITY_LOW)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setColorized(false)

        applyTimerStyle(
            builder = builder,
            elapsedMillis = elapsedMillis,
            statusText = statusText,
            paused = paused,
        )

        builder.addAction(
            Notification.Action.Builder(
                if (paused) R.drawable.ic_notif_play else R.drawable.ic_notif_pause,
                getString(
                    if (paused) R.string.recording_notification_action_resume
                    else R.string.recording_notification_action_pause
                ),
                actionPending(ACTION_TOGGLE_PAUSE),
            ).build()
        )

        builder.addAction(
            Notification.Action.Builder(
                R.drawable.ic_notif_stop,
                getString(R.string.recording_notification_action_stop),
                actionPending(ACTION_STOP),
            ).build()
        )

        builder.addAction(
            Notification.Action.Builder(
                R.drawable.ic_notif_close,
                getString(R.string.recording_notification_action_cancel),
                actionPending(ACTION_CANCEL),
            ).build()
        )

        return builder.build().also(::logPromotionDiagnostics)
    }

    private fun applyTimerStyle(
        builder: Notification.Builder,
        elapsedMillis: Long,
        statusText: String,
        paused: Boolean,
    ) {
        val elapsedText = formatElapsed(elapsedMillis)

        if (!paused && applyMetricTimerStyle(builder, elapsedMillis, statusText)) {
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
                    .bigText(statusText)
            )
    }

    private fun applyMetricTimerStyle(
        builder: Notification.Builder,
        elapsedMillis: Long,
        statusText: String,
    ): Boolean {
        if (Build.VERSION.SDK_INT < API_LEVEL_METRIC_STYLE) {
            return false
        }

        return runCatching {
            val metricStyleClass = Class.forName("android.app.Notification\$MetricStyle")
            val metricClass = Class.forName("android.app.Notification\$Metric")
            val timeDifferenceClass = Class.forName("android.app.Notification\$Metric\$TimeDifference")
            val format = metricFormatChronometer(timeDifferenceClass, metricClass)
            val startTime = (SystemClock.elapsedRealtime() - elapsedMillis).coerceAtLeast(0L)
            val timeDifference = timeDifferenceClass
                .getMethod("forStopwatch", Long::class.javaPrimitiveType, Int::class.javaPrimitiveType)
                .invoke(null, startTime, format)

            val metricConstructor = metricClass.constructors.first { constructor ->
                val parameterTypes = constructor.parameterTypes
                parameterTypes.size == 2 &&
                        parameterTypes[0].isAssignableFrom(timeDifference.javaClass) &&
                        parameterTypes[1].isAssignableFrom(String::class.java)
            }
            val metric = metricConstructor.newInstance(timeDifference, "Elapsed")
            val metricStyle = metricStyleClass.getConstructor().newInstance()

            metricStyleClass.getMethod("addMetric", metricClass).invoke(metricStyle, metric)
            metricStyleClass.getMethod("setCriticalMetric", Int::class.javaPrimitiveType)
                .invoke(metricStyle, 0)

            builder
                .setContentTitle(getString(R.string.app_name))
                .setContentText(statusText)
                .setUsesChronometer(false)
                .setShowWhen(false)
                .setStyle(metricStyle as Notification.Style)

            true
        }.getOrElse { error ->
            Log.w(TAG, "Unable to apply MetricStyle notification", error)
            false
        }
    }

    private fun metricFormatChronometer(
        timeDifferenceClass: Class<*>,
        metricClass: Class<*>,
    ): Int {
        return sequenceOf(
            timeDifferenceClass,
            metricClass,
        ).firstNotNullOfOrNull { owner ->
            runCatching {
                owner.getField("FORMAT_CHRONOMETER_AUTOMATIC").getInt(null)
            }.getOrNull() ?: runCatching {
                owner.getField("FORMAT_CHRONOMETER").getInt(null)
            }.getOrNull()
        } ?: METRIC_FORMAT_CHRONOMETER_FALLBACK
    }

    private fun newNotificationBuilder(): Notification.Builder {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Notification.Builder(this, CHANNEL_ID)
        } else {
            @Suppress("DEPRECATION")
            Notification.Builder(this)
        }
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

    private fun actionPending(action: String): PendingIntent {
        val intent = Intent(this, RecordingActionReceiver::class.java).apply {
            this.action = action
            setPackage(packageName)
        }

        return PendingIntent.getBroadcast(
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

    private fun getColorCompat(colorRes: Int): Int {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            getColor(colorRes)
        } else {
            @Suppress("DEPRECATION")
            resources.getColor(colorRes)
        }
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

    companion object {
        private const val TAG = "RecordingForegroundSvc"
        private const val API_LEVEL_METRIC_STYLE = 37
        private const val METRIC_FORMAT_CHRONOMETER_FALLBACK = 1
        const val CHANNEL_ID = "recording_foreground_v1"
        const val NOTIFICATION_ID = 8411
        const val ACTION_START = "com.pmskhangnh.myrecordapp.action.START"
        const val ACTION_SET_PAUSED = "com.pmskhangnh.myrecordapp.action.SET_PAUSED"
        const val ACTION_STOP = "com.pmskhangnh.myrecordapp.action.STOP"
        const val ACTION_TOGGLE_PAUSE = "com.pmskhangnh.myrecordapp.action.TOGGLE_PAUSE"
        const val ACTION_CANCEL = "com.pmskhangnh.myrecordapp.action.CANCEL"

        const val EXTRA_ELAPSED_MILLIS = "extra_elapsed_millis"
        const val EXTRA_PAUSED = "extra_paused"

        private const val REQUEST_OPEN = 101

        fun start(context: Context, elapsedAtStartMillis: Long) {
            val intent = Intent(context, RecordingForegroundService::class.java).apply {
                action = ACTION_START
                putExtra(EXTRA_ELAPSED_MILLIS, elapsedAtStartMillis)
            }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(intent)
            } else {
                context.startService(intent)
            }
        }

        fun setPaused(context: Context, paused: Boolean, elapsedMillis: Long) {
            val intent = Intent(context, RecordingForegroundService::class.java).apply {
                action = ACTION_SET_PAUSED
                putExtra(EXTRA_PAUSED, paused)
                putExtra(EXTRA_ELAPSED_MILLIS, elapsedMillis)
            }

            context.startService(intent)
        }

        fun stop(context: Context) {
            val intent = Intent(context, RecordingForegroundService::class.java).apply {
                action = ACTION_STOP
            }

            context.startService(intent)
        }
    }
}
