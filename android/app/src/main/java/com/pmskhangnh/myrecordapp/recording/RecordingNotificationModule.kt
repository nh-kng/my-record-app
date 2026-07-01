package com.pmskhangnh.myrecordapp.recording

import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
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
    fun start(elapsedAtStartMillis: Double) {
        RecordingForegroundService.start(
            reactContext.applicationContext,
            elapsedAtStartMillis.toLong(),
        )
    }

    @ReactMethod
    fun setPaused(paused: Boolean, elapsedMillis: Double) {
        RecordingForegroundService.setPaused(
            reactContext.applicationContext,
            paused,
            elapsedMillis.toLong(),
        )
    }

    @ReactMethod
    fun stop() {
        RecordingForegroundService.stop(reactContext.applicationContext)
    }

    @ReactMethod
    fun addListener(@Suppress("UNUSED_PARAMETER") eventName: String) {
        // Required for RN built-in Event Emitter Calls.
    }

    @ReactMethod
    fun removeListeners(@Suppress("UNUSED_PARAMETER") count: Int) {
        // Required for RN built-in Event Emitter Calls.
    }

    companion object {
        const val NAME = "RecordingNotification"
        const val ACTION_EVENT = "RecordingNotificationAction"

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

        fun emitAction(action: String) {
            val module = sharedModule ?: return
            val context = module.reactContext
            if (!context.hasActiveReactInstance()) {
                return
            }
            val payload = action.removePrefix("com.pmskhangnh.myrecordapp.action.")
            context
                .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                .emit(ACTION_EVENT, payload)
        }
    }
}
