package com.pmskhangnh.myrecordapp.recording

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

class RecordingActionReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val action = intent.action ?: return
        RecordingNotificationModule.emitAction(action)
    }
}
