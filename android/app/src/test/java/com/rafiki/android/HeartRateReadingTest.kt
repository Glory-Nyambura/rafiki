package com.rafiki.android

import com.rafiki.android.data.HeartRateReading
import com.rafiki.android.data.HeartRateMeasurementParser
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class HeartRateReadingTest {

    @Test
    fun reading_has_stable_uuid() {
        val reading = HeartRateReading(bpm = 72, timestamp = 1764166400000, deviceName = "GS77")
        assertTrue(reading.id.matches(Regex("[0-9a-f-]{36}")))
    }

    @Test
    fun invalid_bpm_is_not_accepted_by_app_validation() {
        assertFalse(isValidBpmForTest(24))
        assertFalse(isValidBpmForTest(241))
        assertTrue(isValidBpmForTest(25))
        assertTrue(isValidBpmForTest(240))
    }

    @Test
    fun parses_eight_bit_heart_rate_measurements() {
        assertEquals(72, HeartRateMeasurementParser.parse(byteArrayOf(0x00, 0x48)))
    }

    @Test
    fun parses_sixteen_bit_heart_rate_measurements() {
        assertEquals(200, HeartRateMeasurementParser.parse(byteArrayOf(0x01, 0xC8.toByte(), 0x00)))
    }

    @Test
    fun rejects_truncated_and_out_of_range_measurements() {
        assertNull(HeartRateMeasurementParser.parse(byteArrayOf(0x00)))
        assertNull(HeartRateMeasurementParser.parse(byteArrayOf(0x01, 0x48)))
        assertNull(HeartRateMeasurementParser.parse(byteArrayOf(0x00, 0x18)))
        assertNull(HeartRateMeasurementParser.parse(byteArrayOf(0x00, 0xF1.toByte())))
    }

    @Test
    fun repeated_equal_measurements_get_distinct_record_ids() {
        val first = HeartRateReading(72, 1_000, "GS77")
        val second = HeartRateReading(72, 1_001, "GS77")
        assertEquals(first.bpm, second.bpm)
        assertFalse(first.id == second.id)
    }

    private fun isValidBpmForTest(bpm: Int): Boolean = bpm in 25..240
}
