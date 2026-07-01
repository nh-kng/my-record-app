package com.pmskhangnh.myrecordapp.recording

import java.io.File
import java.io.RandomAccessFile

class WavChunkWriter(
    private val file: File,
    private val sampleRate: Int,
) {
    private val output = RandomAccessFile(file, "rw")
    private var dataBytesWritten: Long = 0L

    init {
        output.setLength(0L)
        output.write(ByteArray(WAV_HEADER_SIZE))
    }

    fun append(buffer: ByteArray, length: Int) {
        output.write(buffer, 0, length)
        dataBytesWritten += length
    }

    fun bytesWritten(): Long = dataBytesWritten

    fun close() {
        output.seek(0L)
        writeHeader()
        output.close()
    }

    private fun writeHeader() {
        val byteRate = sampleRate * CHANNEL_COUNT * (BITS_PER_SAMPLE / 8)
        val blockAlign = CHANNEL_COUNT * (BITS_PER_SAMPLE / 8)
        val chunkSize = (36 + dataBytesWritten).toInt()

        output.writeBytes("RIFF")
        output.writeInt(Integer.reverseBytes(chunkSize))
        output.writeBytes("WAVE")
        output.writeBytes("fmt ")
        output.writeInt(Integer.reverseBytes(16))
        output.writeShort(java.lang.Short.reverseBytes(1.toShort()).toInt())
        output.writeShort(java.lang.Short.reverseBytes(CHANNEL_COUNT.toShort()).toInt())
        output.writeInt(Integer.reverseBytes(sampleRate))
        output.writeInt(Integer.reverseBytes(byteRate))
        output.writeShort(java.lang.Short.reverseBytes(blockAlign.toShort()).toInt())
        output.writeShort(java.lang.Short.reverseBytes(BITS_PER_SAMPLE.toShort()).toInt())
        output.writeBytes("data")
        output.writeInt(Integer.reverseBytes(dataBytesWritten.toInt()))
    }

    companion object {
        private const val CHANNEL_COUNT = 1
        private const val BITS_PER_SAMPLE = 16
        private const val WAV_HEADER_SIZE = 44
    }
}
