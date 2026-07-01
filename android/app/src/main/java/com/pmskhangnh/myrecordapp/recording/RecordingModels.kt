package com.pmskhangnh.myrecordapp.recording

data class RecordingChunkInfo(
    val sequence: Int,
    val path: String,
    val sizeBytes: Long,
    val mimeType: String,
    val createdAtMillis: Long,
    val isFinal: Boolean,
)

data class RecordingSessionInfo(
    val id: String,
    val chunks: List<RecordingChunkInfo>,
    val createdAtMillis: Long,
    val durationMillis: Long,
    val totalSizeBytes: Long,
)

data class RecordingServiceState(
    val status: String = STATUS_IDLE,
    val sessionId: String? = null,
    val startedAtMillis: Long = 0L,
    val accumulatedDurationMillis: Long = 0L,
    val resumedAtMillis: Long = 0L,
    val sampleRate: Int = DEFAULT_SAMPLE_RATE,
    val chunkSeconds: Int = DEFAULT_CHUNK_SECONDS,
    val nextSequence: Int = 1,
    val chunks: List<RecordingChunkInfo> = emptyList(),
) {
    fun isActive(): Boolean = status == STATUS_RECORDING || status == STATUS_PAUSED || status == STATUS_STOPPING

    fun isPaused(): Boolean = status == STATUS_PAUSED

    fun durationMillis(now: Long): Long {
        if (status != STATUS_RECORDING) {
            return accumulatedDurationMillis.coerceAtLeast(0L)
        }

        return (accumulatedDurationMillis + (now - resumedAtMillis)).coerceAtLeast(0L)
    }

    fun toCompletedSession(now: Long = System.currentTimeMillis()): RecordingSessionInfo? {
        val id = sessionId ?: return null
        if (chunks.isEmpty()) {
            return null
        }

        return RecordingSessionInfo(
            id = id,
            chunks = chunks,
            createdAtMillis = startedAtMillis,
            durationMillis = durationMillis(now),
            totalSizeBytes = chunks.sumOf { it.sizeBytes },
        )
    }

    companion object {
        const val STATUS_IDLE = "idle"
        const val STATUS_RECORDING = "recording"
        const val STATUS_PAUSED = "paused"
        const val STATUS_STOPPING = "stopping"
        const val STATUS_COMPLETED = "completed"
        const val STATUS_CANCELLED = "cancelled"
        const val STATUS_ERROR = "error"

        const val DEFAULT_SAMPLE_RATE = 16_000
        const val DEFAULT_CHUNK_SECONDS = 30
    }
}
