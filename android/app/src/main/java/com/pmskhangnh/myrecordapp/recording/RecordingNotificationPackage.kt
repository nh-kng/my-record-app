package com.pmskhangnh.myrecordapp.recording

import com.facebook.react.BaseReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.module.model.ReactModuleInfo
import com.facebook.react.module.model.ReactModuleInfoProvider

class RecordingNotificationPackage : BaseReactPackage() {

    override fun getModule(
        name: String,
        reactContext: ReactApplicationContext,
    ): NativeModule? = when (name) {
        RecordingNotificationModule.NAME -> RecordingNotificationModule(reactContext)
        else -> null
    }

    override fun getReactModuleInfoProvider(): ReactModuleInfoProvider {
        val moduleName = RecordingNotificationModule.NAME
        return ReactModuleInfoProvider {
            mapOf(
                moduleName to ReactModuleInfo(
                    moduleName,
                    RecordingNotificationModule::class.java.name,
                    false,
                    false,
                    false,
                    false,
                ),
            )
        }
    }
}
