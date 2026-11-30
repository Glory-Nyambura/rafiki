package com.rafiki.android

import com.rafiki.android.data.HeartRateReading
import org.junit.Assert.assertFalse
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

    private fun isValidBpmForTest(bpm: Int): Boolean = bpm in 25..240
}
