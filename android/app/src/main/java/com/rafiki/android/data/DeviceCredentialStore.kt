package com.rafiki.android.data

import android.content.Context
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import java.util.UUID

class DeviceCredentialStore(context: Context) {

    private val masterKey = MasterKey.Builder(context)
        .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
        .build()

    private val preferences = EncryptedSharedPreferences.create(
        context,
        "rafiki_device_credentials",
        masterKey,
        EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
        EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
    )

    fun saveCredential(deviceRecordId: String, credential: String) {
        preferences.edit()
            .putString(KEY_DEVICE_RECORD_ID, deviceRecordId)
            .putString(KEY_CREDENTIAL, credential)
            .putLong(KEY_PAIRED_AT, System.currentTimeMillis())
            .remove(KEY_LAST_ERROR)
            .apply()
    }

    fun credential(): String? = preferences.getString(KEY_CREDENTIAL, null)

    fun deviceRecordId(): String? = preferences.getString(KEY_DEVICE_RECORD_ID, null)

    fun deviceId(): String {
        preferences.getString(KEY_DEVICE_ID, null)?.let { return it }
        val deviceId = UUID.randomUUID().toString().replace("-", "")
        preferences.edit().putString(KEY_DEVICE_ID, deviceId).apply()
        return deviceId
    }

    fun isPaired(): Boolean = !credential().isNullOrBlank()

    fun clearCredential() {
        preferences.edit()
            .remove(KEY_DEVICE_RECORD_ID)
            .remove(KEY_CREDENTIAL)
            .remove(KEY_PAIRED_AT)
            .remove(KEY_LAST_SYNC_AT)
            .remove(KEY_LAST_ERROR)
            .apply()
    }

    fun setLastSync(timestamp: Long) {
        preferences.edit()
            .putLong(KEY_LAST_SYNC_AT, timestamp)
            .remove(KEY_LAST_ERROR)
            .apply()
    }

    fun lastSync(): Long = preferences.getLong(KEY_LAST_SYNC_AT, 0)

    fun setError(message: String) {
        preferences.edit().putString(KEY_LAST_ERROR, message).apply()
    }

    fun lastError(): String? = preferences.getString(KEY_LAST_ERROR, null)

    companion object {
        private const val KEY_DEVICE_RECORD_ID = "device_record_id"
        private const val KEY_DEVICE_ID = "device_id"
        private const val KEY_CREDENTIAL = "device_credential"
        private const val KEY_PAIRED_AT = "paired_at"
        private const val KEY_LAST_SYNC_AT = "last_sync_at"
        private const val KEY_LAST_ERROR = "last_sync_error"
    }
}
