package com.pmskhangnh.myrecordapp.recording

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

class RecordingSessionStore(context: Context) {
    private val preferences = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    fun loadState(): RecordingServiceState {
        val rawState = preferences.getString(KEY_STATE, null) ?: return RecordingServiceState()
        return runCatching {
            val json = JSONObject(rawState)
            RecordingServiceState(
                status = json.optString("status", RecordingServiceState.STATUS_IDLE),
                sessionId = json.optString("sessionId").takeIf { it.isNotBlank() },
                startedAtMillis = json.optLong("startedAtMillis", 0L),
                accumulatedDurationMillis = json.optLong("accumulatedDurationMillis", 0L),
                resumedAtMillis = json.optLong("resumedAtMillis", 0L),
                sampleRate = json.optInt("sampleRate", RecordingServiceState.DEFAULT_SAMPLE_RATE),
                chunkSeconds = json.optInt("chunkSeconds", RecordingServiceState.DEFAULT_CHUNK_SECONDS),
                nextSequence = json.optInt("nextSequence", 1).coerceAtLeast(1),
                chunks = json.optJSONArray("chunks").toChunkList(),
            )
        }.getOrElse {
            RecordingServiceState()
        }
    }

    fun saveState(state: RecordingServiceState) {
        val json = JSONObject()
            .put("status", state.status)
            .put("sessionId", state.sessionId)
            .put("startedAtMillis", state.startedAtMillis)
            .put("accumulatedDurationMillis", state.accumulatedDurationMillis)
            .put("resumedAtMillis", state.resumedAtMillis)
            .put("sampleRate", state.sampleRate)
            .put("chunkSeconds", state.chunkSeconds)
            .put("nextSequence", state.nextSequence)
            .put("chunks", JSONArray().apply {
                state.chunks.forEach { put(it.toJson()) }
            })

        preferences.edit().putString(KEY_STATE, json.toString()).apply()
    }

    fun clear() {
        preferences.edit().remove(KEY_STATE).apply()
    }

    private fun JSONArray?.toChunkList(): List<RecordingChunkInfo> {
        if (this == null) {
            return emptyList()
        }

        return buildList(length()) {
            for (index in 0 until length()) {
                val item = optJSONObject(index) ?: continue
                add(
                    RecordingChunkInfo(
                        sequence = item.optInt("sequence"),
                        path = item.optString("path"),
                        sizeBytes = item.optLong("sizeBytes"),
                        mimeType = item.optString("mimeType", "audio/wav"),
                        createdAtMillis = item.optLong("createdAtMillis"),
                        isFinal = item.optBoolean("isFinal", false),
                    )
                )
            }
        }
    }

    private fun RecordingChunkInfo.toJson(): JSONObject {
        return JSONObject()
            .put("sequence", sequence)
            .put("path", path)
            .put("sizeBytes", sizeBytes)
            .put("mimeType", mimeType)
            .put("createdAtMillis", createdAtMillis)
            .put("isFinal", isFinal)
    }

    companion object {
        private const val PREFS_NAME = "recording_session_store"
        private const val KEY_STATE = "recording_state"
    }
}
