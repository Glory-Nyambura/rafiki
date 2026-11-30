package com.rafiki.android.data

import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import org.json.JSONArray
import java.io.File
import java.util.UUID

class HeartRateStorage(context: Context) {

    private val legacyFile = File(context.filesDir, "heart_rate_history.json")
    private val database = HeartRateDatabase(context.applicationContext, legacyFile)

    fun save(reading: HeartRateReading) {
        database.writableDatabase.insertOrThrow(
            HeartRateDatabase.TABLE_READINGS,
            null,
            reading.toContentValues()
        )
    }

    fun load(): List<HeartRateReading> =
        database.readings(uploadedOnly = null, limit = Int.MAX_VALUE)

    fun loadPending(limit: Int = 100): List<HeartRateReading> {
        require(limit in 1..500) { "Batch size must be between 1 and 500." }
        return database.readings(uploadedOnly = false, limit = limit)
    }

    fun markUploaded(recordIds: List<String>) {
        database.markUploaded(recordIds)
    }

    private class HeartRateDatabase(
        context: Context,
        private val legacyFile: File
    ) : SQLiteOpenHelper(context, "heart_rate_history.db", null, DATABASE_VERSION) {

        override fun onCreate(db: SQLiteDatabase) {
            db.execSQL(
                """
                CREATE TABLE $TABLE_READINGS (
                    record_id TEXT PRIMARY KEY NOT NULL,
                    bpm INTEGER NOT NULL,
                    timestamp_ms INTEGER NOT NULL,
                    device_name TEXT NOT NULL,
                    uploaded INTEGER NOT NULL DEFAULT 0
                )
                """.trimIndent()
            )
            db.execSQL("CREATE INDEX heart_rate_pending_idx ON $TABLE_READINGS(uploaded, timestamp_ms)")
            importLegacyReadings(db)
        }

        override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) = Unit

        fun readings(uploadedOnly: Boolean?, limit: Int): List<HeartRateReading> {
            val selection = if (uploadedOnly == false) "uploaded = 0" else null
            val result = mutableListOf<HeartRateReading>()
            readableDatabase.query(
                TABLE_READINGS,
                arrayOf("record_id", "bpm", "timestamp_ms", "device_name"),
                selection,
                null,
                null,
                null,
                "timestamp_ms ASC",
                limit.toString()
            ).use { cursor ->
                while (cursor.moveToNext()) {
                    result += HeartRateReading(
                        id = cursor.getString(0),
                        bpm = cursor.getInt(1),
                        timestamp = cursor.getLong(2),
                        deviceName = cursor.getString(3)
                    )
                }
            }
            return result
        }

        fun markUploaded(recordIds: List<String>) {
            if (recordIds.isEmpty()) return
            val db = writableDatabase
            db.beginTransaction()
            try {
                recordIds.distinct().forEach { recordId ->
                    db.execSQL(
                        "UPDATE $TABLE_READINGS SET uploaded = 1 WHERE record_id = ?",
                        arrayOf(recordId)
                    )
                }
                db.setTransactionSuccessful()
            } finally {
                db.endTransaction()
            }
        }

        private fun importLegacyReadings(db: SQLiteDatabase) {
            if (!legacyFile.exists()) return
            val rows = try {
                JSONArray(legacyFile.readText())
            } catch (_: Exception) {
                return
            }
            db.beginTransaction()
            try {
                for (index in 0 until rows.length()) {
                    val item = rows.optJSONObject(index) ?: continue
                    val bpm = item.optInt("bpm", -1)
                    val timestamp = item.optLong("timestamp", -1)
                    val deviceName = item.optString("deviceName", "GS77")
                    if (bpm !in 25..240 || timestamp <= 0) continue
                    val recordId = item.optString("id").takeIf(String::isNotBlank)
                        ?: "legacy-$timestamp-$index"
                    db.execSQL(
                        "INSERT OR IGNORE INTO $TABLE_READINGS(record_id, bpm, timestamp_ms, device_name, uploaded) VALUES (?, ?, ?, ?, 0)",
                        arrayOf(recordId, bpm, timestamp, deviceName)
                    )
                }
                db.setTransactionSuccessful()
            } finally {
                db.endTransaction()
            }
        }

        companion object {
            const val TABLE_READINGS = "heart_rate_readings"
            private const val DATABASE_VERSION = 1
        }
    }

    private fun HeartRateReading.toContentValues() = android.content.ContentValues().apply {
        put("record_id", id.ifBlank { UUID.randomUUID().toString() })
        put("bpm", bpm)
        put("timestamp_ms", timestamp)
        put("device_name", deviceName)
        put("uploaded", 0)
    }
}
