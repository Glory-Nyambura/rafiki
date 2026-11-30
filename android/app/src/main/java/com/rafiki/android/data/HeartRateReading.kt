
package com.rafiki.android.data

data class HeartRateReading(
    val bpm: Int,
    val timestamp: Long,
    val deviceName: String,
    val id: String = java.util.UUID.randomUUID().toString()
)

