package com.rafiki.android.data

object HeartRateMeasurementParser {
    fun parse(value: ByteArray): Int? {
        if (value.size < 2) return null

        val flags = value[0].toInt() and 0xFF
        val heartRate = if ((flags and 0x01) != 0) {
            if (value.size < 3) return null
            (value[1].toInt() and 0xFF) or ((value[2].toInt() and 0xFF) shl 8)
        } else {
            value[1].toInt() and 0xFF
        }

        return heartRate.takeIf { it in 25..240 }
    }
}
