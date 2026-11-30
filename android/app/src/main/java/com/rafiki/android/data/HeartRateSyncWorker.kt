package com.rafiki.android.data

import android.content.Context
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.TimeUnit

class HeartRateSyncWorker(
    context: Context,
    workerParameters: WorkerParameters
) : CoroutineWorker(context, workerParameters) {

    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        val credentialStore = DeviceCredentialStore(applicationContext)
        val credential = credentialStore.credential()
        if (credential.isNullOrBlank()) {
            credentialStore.setError("Pair the phone before cloud sync.")
            return@withContext Result.success()
        }

        val storage = HeartRateStorage(applicationContext)
        val pending = try {
            storage.loadPending(100)
        } catch (_: android.database.sqlite.SQLiteException) {
            credentialStore.setError("Local reading queue could not be opened.")
            return@withContext Result.retry()
        }
        if (pending.isEmpty()) return@withContext Result.success()

        val batchId = java.util.UUID.nameUUIDFromBytes(
            pending.joinToString("|") { "${it.id}:${it.timestamp}:${it.bpm}" }.toByteArray()
        ).toString().replace("-", "")
        val readings = JSONArray()
        pending.forEach { reading ->
            readings.put(JSONObject().apply {
                put("id", reading.id)
                put("bpm", reading.bpm)
                put("timestamp", reading.timestamp)
            })
        }
        val body = JSONObject()
            .put("batchId", batchId)
            .put("readings", readings)
            .toString()
            .toRequestBody("application/json".toMediaType())

        val request = Request.Builder()
            .url(APPDEPLOY_API_BASE + "/api/health-readings")
            .addHeader("Authorization", "Bearer $credential")
            .post(body)
            .build()

        val client = OkHttpClient.Builder()
            .connectTimeout(20, TimeUnit.SECONDS)
            .readTimeout(20, TimeUnit.SECONDS)
            .writeTimeout(20, TimeUnit.SECONDS)
            .build()

        try {
            client.newCall(request).execute().use { response ->
                when {
                    response.isSuccessful -> {
                        val payload = JSONObject(response.body?.string().orEmpty())
                        val acknowledgedIds = payload.optJSONArray("readingIds")
                        val acknowledged = (0 until (acknowledgedIds?.length() ?: 0))
                            .mapNotNull { acknowledgedIds?.optString(it) }
                            .toSet()
                        if (payload.optBoolean("ok", false) &&
                            pending.all { it.id in acknowledged }
                        ) {
                            storage.markUploaded(pending.map { it.id })
                            credentialStore.setLastSync(System.currentTimeMillis())
                            if (storage.loadPending(1).isNotEmpty()) {
                                HeartRateSyncScheduler.enqueueFollowUp(applicationContext)
                            }
                            return@withContext Result.success()
                        }
                        credentialStore.setError("Server rejected the upload acknowledgement.")
                        return@withContext Result.retry()
                    }
                    response.code == 401 || response.code == 403 -> {
                        credentialStore.setError("The paired device credential is invalid or revoked.")
                        return@withContext Result.success()
                    }
                    response.code == 408 || response.code == 429 || response.code >= 500 -> {
                        credentialStore.setError("Temporary sync error (HTTP ${response.code}).")
                        return@withContext Result.retry()
                    }
                    else -> {
                        credentialStore.setError("Upload rejected (HTTP ${response.code}).")
                        return@withContext Result.success()
                    }
                }
            }
        } catch (_: java.io.IOException) {
            credentialStore.setError("Network unavailable. Reading will remain queued.")
            Result.retry()
        } catch (_: org.json.JSONException) {
            credentialStore.setError("The server returned an invalid sync acknowledgement.")
            Result.retry()
        } catch (_: android.database.sqlite.SQLiteException) {
            credentialStore.setError("Local readings remain queued because SQLite could not update sync status.")
            Result.retry()
        }
    }

    companion object {
        private const val APPDEPLOY_API_BASE =
            "https://api-v2.appdeploy.ai/app/rafiki-personal-health-safety-companion-85sh2w"
    }
}
