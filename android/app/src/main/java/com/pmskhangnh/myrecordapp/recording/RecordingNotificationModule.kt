package com.pmskhangnh.myrecordapp.recording

import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.bridge.WritableArray
import com.facebook.react.bridge.WritableMap
import com.facebook.react.modules.core.DeviceEventManagerModule

class RecordingNotificationModule(
    private val reactContext: ReactApplicationContext,
) : ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String = NAME

    override fun initialize() {
        super.initialize()
        register(this)
    }

    override fun invalidate() {
        unregister(this)
        super.invalidate()
    }

    @ReactMethod
    fun startRecording(options: ReadableMap?, promise: Promise) {
        val sampleRate = options?.getInt("sampleRate") ?: RecordingServiceState.DEFAULT_SAMPLE_RATE
        val chunkSeconds = options?.getInt("chunkSeconds") ?: RecordingServiceState.DEFAULT_CHUNK_SECONDS
        RecordingForegroundService.startRecording(
            reactContext.applicationContext,
            sampleRate = sampleRate,
            chunkSeconds = chunkSeconds,
        )
        promise.resolve(null)
    }

    @ReactMethod
    fun pauseRecording(promise: Promise) {
        RecordingForegroundService.pauseRecording(reactContext.applicationContext)
        promise.resolve(null)
    }

    @ReactMethod
    fun resumeRecording(promise: Promise) {
        RecordingForegroundService.resumeRecording(reactContext.applicationContext)
        promise.resolve(null)
    }

    @ReactMethod
    fun stopRecording(promise: Promise) {
        RecordingForegroundService.stopRecording(reactContext.applicationContext)
        promise.resolve(null)
    }

    @ReactMethod
    fun cancelRecording(promise: Promise) {
        RecordingForegroundService.cancelRecording(reactContext.applicationContext)
        promise.resolve(null)
    }

    @ReactMethod
    fun clearSession(promise: Promise) {
        RecordingForegroundService.clearSession(reactContext.applicationContext)
        promise.resolve(null)
    }

    @ReactMethod
    fun getState(promise: Promise) {
        promise.resolve(stateToMap(RecordingForegroundService.loadPersistedState(reactContext.applicationContext)))
    }

    @ReactMethod
    fun listChunks(promise: Promise) {
        promise.resolve(chunksToArray(RecordingForegroundService.loadPersistedState(reactContext.applicationContext).chunks))
    }

    @ReactMethod
    fun addListener(@Suppress("UNUSED_PARAMETER") eventName: String) {
        // Required for RN built-in Event Emitter calls.
    }

    @ReactMethod
    fun removeListeners(@Suppress("UNUSED_PARAMETER") count: Int) {
        // Required for RN built-in Event Emitter calls.
    }

    private fun emitEvent(eventName: String, payload: Any) {
        if (!reactContext.hasActiveReactInstance()) {
            return
        }

        reactContext
            .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
            .emit(eventName, payload)
    }

    companion object {
        const val NAME = "RecordingNotification"
        const val STATE_EVENT = "RecordingState"
        const val CHUNK_EVENT = "RecordingChunk"
        const val LEVEL_EVENT = "RecordingLevel"
        const val COMPLETED_EVENT = "RecordingCompleted"
        const val ERROR_EVENT = "RecordingError"

        @Volatile
        private var sharedModule: RecordingNotificationModule? = null

        fun register(module: RecordingNotificationModule) {
            sharedModule = module
        }

        fun unregister(module: RecordingNotificationModule) {
            if (sharedModule === module) {
                sharedModule = null
            }
        }

        fun emitState(state: RecordingServiceState) {
            sharedModule?.emitEvent(STATE_EVENT, stateToMap(state))
        }

        fun emitChunk(chunk: RecordingChunkInfo) {
            sharedModule?.emitEvent(CHUNK_EVENT, chunkToMap(chunk))
        }

        fun emitLevel(level: Double) {
            sharedModule?.emitEvent(
                LEVEL_EVENT,
                Arguments.createMap().apply {
                    putDouble("level", level)
                },
            )
        }

        fun emitCompleted(session: RecordingSessionInfo) {
            sharedModule?.emitEvent(COMPLETED_EVENT, sessionToMap(session))
        }

        fun emitError(message: String) {
            sharedModule?.emitEvent(
                ERROR_EVENT,
                Arguments.createMap().apply {
                    putString("message", message)
                },
            )
        }

        private fun stateToMap(state: RecordingServiceState): WritableMap {
            return Arguments.createMap().apply {
                putString("status", state.status)
                if (state.sessionId == null) {
                    putNull("sessionId")
                } else {
                    putString("sessionId", state.sessionId)
                }
                putDouble("startedAt", state.startedAtMillis.toDouble())
                putDouble("durationMillis", state.durationMillis(System.currentTimeMillis()).toDouble())
                putInt("sampleRate", state.sampleRate)
                putInt("chunkSeconds", state.chunkSeconds)
                putInt("nextSequence", state.nextSequence)
                putArray("chunks", chunksToArray(state.chunks))
                putBoolean("isActive", state.isActive())
                putBoolean("isPaused", state.isPaused())
            }
        }

        private fun chunksToArray(chunks: List<RecordingChunkInfo>): WritableArray {
            return Arguments.createArray().apply {
                chunks.sortedBy { it.sequence }.forEach { pushMap(chunkToMap(it)) }
            }
        }

        private fun chunkToMap(chunk: RecordingChunkInfo): WritableMap {
            return Arguments.createMap().apply {
                putInt("sequence", chunk.sequence)
                putString("path", chunk.path)
                putString("uri", toFileUri(chunk.path))
                putDouble("sizeBytes", chunk.sizeBytes.toDouble())
                putString("mimeType", chunk.mimeType)
                putDouble("createdAt", chunk.createdAtMillis.toDouble())
                putBoolean("isFinal", chunk.isFinal)
            }
        }

        private fun sessionToMap(session: RecordingSessionInfo): WritableMap {
            return Arguments.createMap().apply {
                putString("id", session.id)
                putArray("chunks", chunksToArray(session.chunks))
                putArray(
                    "playbackUris",
                    Arguments.createArray().apply {
                        session.chunks.forEach { pushString(toFileUri(it.path)) }
                    },
                )
                putDouble("createdAt", session.createdAtMillis.toDouble())
                putDouble("durationMillis", session.durationMillis.toDouble())
                putDouble("totalSizeBytes", session.totalSizeBytes.toDouble())
            }
        }

        private fun toFileUri(path: String): String {
            return if (path.startsWith("file://")) path else "file://$path"
        }
    }
}
