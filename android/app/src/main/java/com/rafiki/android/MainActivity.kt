
package com.rafiki.android

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.bluetooth.*
import android.bluetooth.le.*
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.graphics.Typeface
import android.view.Gravity
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.EditText
import java.util.UUID
import androidx.work.WorkManager
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.util.concurrent.Executors
import com.rafiki.android.data.HeartRateReading
import com.rafiki.android.data.HeartRateStorage
import com.rafiki.android.data.DeviceCredentialStore
import com.rafiki.android.data.HeartRateSyncScheduler

class MainActivity : Activity() {

    private lateinit var statusText: TextView
    private lateinit var localStorageText: TextView
    private lateinit var cloudSyncText: TextView
    private lateinit var pairingCodeInput: EditText
    private lateinit var pairingButton: Button
    private lateinit var pendingText: TextView
    private lateinit var lastSyncText: TextView
    private lateinit var devicesContainer: LinearLayout
    private lateinit var scanButton: Button

    private lateinit var bluetoothAdapter: BluetoothAdapter
    private var bluetoothScanner: BluetoothLeScanner? = null
    private var bluetoothGatt: BluetoothGatt? = null

    private val handler = Handler(Looper.getMainLooper())
    private val networkExecutor = Executors.newSingleThreadExecutor()
    private val storageExecutor = Executors.newSingleThreadExecutor()
    private val statusRefresh = object : Runnable {
        override fun run() {
            updateCloudStatus()
            handler.postDelayed(this, 15_000)
        }
    }

    private var scanning = false

    private val discoveredDevices =
        linkedMapOf<String, BluetoothDevice>()

    companion object {
        private const val PERMISSION_REQUEST_CODE = 100
        private const val SCAN_DURATION_MS = 15000L

        private val HEART_RATE_SERVICE_UUID =
            UUID.fromString("0000180d-0000-1000-8000-00805f9b34fb")

        private val HEART_RATE_MEASUREMENT_UUID =
            UUID.fromString("00002a37-0000-1000-8000-00805f9b34fb")

        private val CCCD_UUID =
            UUID.fromString("00002902-0000-1000-8000-00805f9b34fb")
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val bluetoothManager =
            getSystemService(BLUETOOTH_SERVICE) as BluetoothManager

        bluetoothAdapter = bluetoothManager.adapter

        createInterface()
    }

    override fun onResume() {
        super.onResume()
        handler.removeCallbacks(statusRefresh)
        handler.post(statusRefresh)
    }

    override fun onPause() {
        handler.removeCallbacks(statusRefresh)
        super.onPause()
    }

    private fun createInterface() {
        val layout = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            setPadding(28, 32, 28, 32)
        }

        val title = TextView(this).apply {
            text = "RAfiki"
            textSize = 30f
            setTypeface(null, Typeface.BOLD)
            gravity = Gravity.CENTER
        }

        val subtitle = TextView(this).apply {
            text = "Personal Health & Safety Companion"
            textSize = 15f
            gravity = Gravity.CENTER
        }

        statusText = TextView(this).apply {
            text = "\nWatch Status: Not connected\n\nBluetooth: Ready"
            textSize = 17f
            gravity = Gravity.CENTER
        }

        localStorageText = TextView(this).apply {
            text = "Local storage: Ready"
            textSize = 14f
            gravity = Gravity.CENTER
        }

        cloudSyncText = TextView(this).apply {
            text = "Cloud sync: Not paired"
            textSize = 14f
            gravity = Gravity.CENTER
        }

        pairingCodeInput = EditText(this).apply {
            hint = "20-character pairing code"
            isAllCaps = true
            minEms = 10
        }

        pairingButton = Button(this).apply {
            text = "Pair with Rafiki account"
            setOnClickListener { redeemPairingCode() }
        }

        pendingText = TextView(this).apply {
            text = "Pending uploads: 0"
            textSize = 14f
            gravity = Gravity.CENTER
        }

        lastSyncText = TextView(this).apply {
            text = "Last sync: Never"
            textSize = 14f
            gravity = Gravity.CENTER
        }

        val unpairButton = Button(this).apply {
            text = "Unpair locally"
            setOnClickListener {
                DeviceCredentialStore(this@MainActivity).clearCredential()
                WorkManager.getInstance(this@MainActivity).cancelAllWorkByTag("heart-rate-sync")
                updateCloudStatus()
            }
        }

        scanButton = Button(this).apply {
            text = "Scan for Smartwatch"
            setOnClickListener {
                checkBluetoothPermissions()
            }
        }

        val devicesTitle = TextView(this).apply {
            text = "\nNearby Bluetooth Devices"
            textSize = 18f
            setTypeface(null, Typeface.BOLD)
        }

        devicesContainer = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
        }

        val scrollView = ScrollView(this).apply {
            addView(devicesContainer)
        }

        layout.addView(title)
        layout.addView(subtitle)
        layout.addView(statusText)
        layout.addView(localStorageText)
        layout.addView(cloudSyncText)
        layout.addView(pairingCodeInput)
        layout.addView(pairingButton)
        layout.addView(pendingText)
        layout.addView(lastSyncText)
        layout.addView(unpairButton)
        layout.addView(scanButton)
        layout.addView(devicesTitle)
        layout.addView(scrollView)

        setContentView(layout)
        updateCloudStatus()
    }

    private fun updateCloudStatus() {
        val credentialStore = DeviceCredentialStore(this)
        val pending = HeartRateStorage(this).loadPending(500).size
        pendingText.text = "Pending uploads: ${if (pending == 500) "500+" else pending}"
        if (!credentialStore.isPaired()) {
            cloudSyncText.text = "Cloud sync: Not paired"
            pairingButton.isEnabled = true
            pairingCodeInput.isEnabled = true
            lastSyncText.text = "Last sync: Never"
            return
        }
        pairingButton.isEnabled = false
        pairingCodeInput.isEnabled = false
        val lastSync = credentialStore.lastSync()
        cloudSyncText.text = if (credentialStore.lastError().isNullOrBlank()) {
            "Cloud sync: Paired"
        } else {
            "Cloud sync: Paired · ${credentialStore.lastError()}"
        }
        lastSyncText.text = if (lastSync > 0) {
            "Last sync: " + java.text.SimpleDateFormat(
                "yyyy-MM-dd HH:mm:ss",
                java.util.Locale.getDefault()
            ).format(java.util.Date(lastSync))
        } else {
            "Last sync: Never"
        }
    }

    private fun redeemPairingCode() {
        val code = pairingCodeInput.text.toString().trim().uppercase()
        if (!Regex("^[A-HJ-NP-Z2-9]{20}$").matches(code)) {
            cloudSyncText.text = "Cloud sync: Invalid pairing code"
            return
        }
        pairingButton.isEnabled = false
        cloudSyncText.text = "Cloud sync: Redeeming pairing code..."
        val deviceId = DeviceCredentialStore(this).deviceId()

        networkExecutor.execute {
            try {
                val body = JSONObject()
                    .put("code", code)
                    .put("deviceId", deviceId)
                    .put("deviceName", "Utarudi GS77")
                    .toString()
                    .toRequestBody("application/json".toMediaType())
                val request = Request.Builder()
                    .url("https://api-v2.appdeploy.ai/app/rafiki-personal-health-safety-companion-85sh2w/api/pairing/redeem")
                    .post(body)
                    .build()
                val client = OkHttpClient()
                client.newCall(request).execute().use { response ->
                    val payload = JSONObject(response.body?.string().orEmpty())
                    if (response.isSuccessful) {
                        val credential = payload.optString("credential")
                        val pairedDeviceId = payload.optString("deviceId")
                        if (credential.length >= 32 && pairedDeviceId.isNotBlank()) {
                            DeviceCredentialStore(this).saveCredential(pairedDeviceId, credential)
                            runOnUiThread {
                                pairingCodeInput.setText("")
                                updateCloudStatus()
                                HeartRateSyncScheduler.enqueue(this)
                            }
                            return@execute
                        }
                    }
                    runOnUiThread {
                        pairingButton.isEnabled = true
                        cloudSyncText.text = "Cloud sync: Pairing failed"
                    }
                }
            } catch (_: Exception) {
                runOnUiThread {
                    pairingButton.isEnabled = true
                    cloudSyncText.text = "Cloud sync: Network error"
                }
            }
        }
    }

    private fun checkBluetoothPermissions() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            val permissions = arrayOf(
                Manifest.permission.BLUETOOTH_SCAN,
                Manifest.permission.BLUETOOTH_CONNECT
            )

            val missing = permissions.filter {
                checkSelfPermission(it) != PackageManager.PERMISSION_GRANTED
            }

            if (missing.isNotEmpty()) {
                requestPermissions(
                    missing.toTypedArray(),
                    PERMISSION_REQUEST_CODE
                )
                return
            }
        }

        startBleScan()
    }

    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray
    ) {
        super.onRequestPermissionsResult(
            requestCode,
            permissions,
            grantResults
        )

        if (requestCode == PERMISSION_REQUEST_CODE) {
            if (grantResults.isNotEmpty() &&
                grantResults.all {
                    it == PackageManager.PERMISSION_GRANTED
                }
            ) {
                startBleScan()
            } else {
                statusText.text = "Bluetooth permissions not granted."
            }
        }
    }

    @SuppressLint("MissingPermission")
    private fun startBleScan() {
        if (!bluetoothAdapter.isEnabled) {
            statusText.text = "Please switch on Bluetooth."
            return
        }

        bluetoothScanner = bluetoothAdapter.bluetoothLeScanner

        if (bluetoothScanner == null) {
            statusText.text = "Bluetooth scanner unavailable."
            return
        }

        discoveredDevices.clear()
        devicesContainer.removeAllViews()

        statusText.text = "Searching for nearby devices..."
        scanButton.isEnabled = false

        try {
            val settings = ScanSettings.Builder()
                .setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY)
                .build()

            bluetoothScanner?.startScan(
                null,
                settings,
                scanCallback
            )

            scanning = true

            handler.postDelayed({
                stopBleScan()
            }, SCAN_DURATION_MS)

        } catch (exception: SecurityException) {
            statusText.text = "Scan permission error."
            scanButton.isEnabled = true
        }
    }

    private val scanCallback = object : ScanCallback() {

        @SuppressLint("MissingPermission")
        override fun onScanResult(
            callbackType: Int,
            result: ScanResult
        ) {
            val device = result.device
            val address = device.address

            if (!discoveredDevices.containsKey(address)) {
                discoveredDevices[address] = device

                runOnUiThread {
                    val name = try {
                        device.name ?: "Unnamed device"
                    } catch (e: SecurityException) {
                        "Unnamed device"
                    }

                    val button = Button(this@MainActivity).apply {
    text = "$name\n$address\nSignal: ${result.rssi} dBm"

    setOnClickListener {
        statusText.text = "Selected device: $name"

        android.widget.Toast.makeText(
            this@MainActivity,
            "Device selected: $name",
            android.widget.Toast.LENGTH_SHORT
        ).show()

        connectToDevice(device)
    }
}

                    devicesContainer.addView(button)
                }
            }
        }

        override fun onScanFailed(errorCode: Int) {
            runOnUiThread {
                statusText.text = "Scan failed. Error: $errorCode"
                scanButton.isEnabled = true
                scanning = false
            }
        }
    }

    @SuppressLint("MissingPermission")
    private fun stopBleScan() {
        if (!scanning) return

        try {
            bluetoothScanner?.stopScan(scanCallback)
        } catch (e: SecurityException) {
            statusText.text = "Unable to stop scanning."
        }

        scanning = false
        scanButton.isEnabled = true

        if (discoveredDevices.isEmpty()) {
            statusText.text = "No devices found."
        } else {
            statusText.text =
                "Scan complete. Found ${discoveredDevices.size} device(s)."
        }
    }

    @SuppressLint("MissingPermission")
    private fun connectToDevice(device: BluetoothDevice) {
        if (scanning) {
            stopBleScan()
        }

        bluetoothGatt?.close()
        bluetoothGatt = null

        statusText.text = "Connecting to ${device.address}..."

        try {
            bluetoothGatt = device.connectGatt(
                this,
                false,
                gattCallback,
                BluetoothDevice.TRANSPORT_LE
            )
        } catch (exception: SecurityException) {
            statusText.text = "Bluetooth connection permission error."
        }
    }

    private val gattCallback = object : BluetoothGattCallback() {

        @SuppressLint("MissingPermission")
        override fun onConnectionStateChange(
            gatt: BluetoothGatt,
            status: Int,
            newState: Int
        ) {
            runOnUiThread {
                if (status != BluetoothGatt.GATT_SUCCESS) {
                    statusText.text =
                        "Connection failed. GATT status: $status"
                    try { gatt.close() } catch (_: SecurityException) { }
                    if (bluetoothGatt === gatt) bluetoothGatt = null
                    return@runOnUiThread
                }

                when (newState) {
                    BluetoothProfile.STATE_CONNECTED -> {
                        statusText.text =
                            "Connected. Discovering watch services..."
                        gatt.discoverServices()
                    }

                    BluetoothProfile.STATE_DISCONNECTED -> {
                        statusText.text = "Watch disconnected."
                        gatt.close()
                        if (bluetoothGatt === gatt) bluetoothGatt = null
                    }
                }
            }
        }

        @SuppressLint("MissingPermission")
        override fun onServicesDiscovered(
            gatt: BluetoothGatt,
            status: Int
        ) {
            if (status != BluetoothGatt.GATT_SUCCESS) {
                runOnUiThread {
                    statusText.text = "Could not discover watch services."
                }
                return
            }

            val heartRateService =
                gatt.getService(HEART_RATE_SERVICE_UUID)

            if (heartRateService == null) {
                runOnUiThread {
                    statusText.text =
                        "Connected, but standard Heart Rate service not found."
                }
                return
            }

            val measurement =
                heartRateService.getCharacteristic(
                    HEART_RATE_MEASUREMENT_UUID
                )

            if (measurement == null) {
                runOnUiThread {
                    statusText.text =
                        "Heart Rate Measurement characteristic not found."
                }
                return
            }

            val descriptor = measurement.getDescriptor(CCCD_UUID)

            if (descriptor == null) {
                runOnUiThread {
                    statusText.text =
                        "Heart Rate notification descriptor not found."
                }
                return
            }

            val notificationEnabled =
                gatt.setCharacteristicNotification(
                    measurement,
                    true
                )

            if (!notificationEnabled) {
                runOnUiThread {
                    statusText.text =
                        "Could not enable heart-rate notifications."
                }
                return
            }

            try {
                if (Build.VERSION.SDK_INT >= 33) {
                    val result = gatt.writeDescriptor(
                        descriptor,
                        BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE
                    )

                    if (result != BluetoothStatusCodes.SUCCESS) {
                        runOnUiThread {
                            statusText.text =
                                "Could not request heart-rate notifications. Code: $result"
                        }
                    }
                } else {
                    @Suppress("DEPRECATION")
                    descriptor.value =
                        BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE

                    @Suppress("DEPRECATION")
                    val started = gatt.writeDescriptor(descriptor)

                    if (!started) {
                        runOnUiThread {
                            statusText.text =
                                "Could not start notification setup."
                        }
                    }
                }
            } catch (exception: SecurityException) {
                runOnUiThread {
                    statusText.text = "Notification permission error."
                }
            }
        }

        override fun onDescriptorWrite(
            gatt: BluetoothGatt,
            descriptor: BluetoothGattDescriptor,
            status: Int
        ) {
            if (descriptor.uuid == CCCD_UUID) {
                runOnUiThread {
                    if (status == BluetoothGatt.GATT_SUCCESS) {
                        statusText.text =
                            "Connected to GS77.\nWaiting for heart-rate readings..."
                    } else {
                        statusText.text =
                            "Notification setup failed. Status: $status"
                    }
                }
            }
        }

        override fun onCharacteristicChanged(
            gatt: BluetoothGatt,
            characteristic: BluetoothGattCharacteristic,
            value: ByteArray
        ) {
            if (characteristic.uuid == HEART_RATE_MEASUREMENT_UUID) {
                processHeartRate(value)
            }
        }

        @Deprecated("Use the value callback on API 33 and above.")
        @Suppress("DEPRECATION", "OVERRIDE_DEPRECATION")
        override fun onCharacteristicChanged(
            gatt: BluetoothGatt,
            characteristic: BluetoothGattCharacteristic
        ) {
            if (characteristic.uuid == HEART_RATE_MEASUREMENT_UUID) {
                processHeartRate(characteristic.value ?: return)
            }
        }
    }

    
private fun processHeartRate(value: ByteArray) {
    if (value.size < 2) return

    val flags = value[0].toInt() and 0xFF

    val heartRate = if ((flags and 0x01) != 0) {
        if (value.size < 3) return

        (value[1].toInt() and 0xFF) or
            ((value[2].toInt() and 0xFF) shl 8)
    } else {
        value[1].toInt() and 0xFF
    }
    if (heartRate !in 25..240) return

    val reading = HeartRateReading(
        bpm = heartRate,
        timestamp = System.currentTimeMillis(),
        deviceName = "Utarudi GS77"
    )

    storageExecutor.execute {
        val savedSuccessfully = try {
            HeartRateStorage(this).save(reading)
            true
        } catch (_: android.database.sqlite.SQLiteException) {
            false
        }

        if (savedSuccessfully) {
            HeartRateSyncScheduler.enqueue(this)
        }

        runOnUiThread {
            if (savedSuccessfully) updateCloudStatus()
            localStorageText.text = if (savedSuccessfully) {
                "Local storage: Reading saved to app-private SQLite"
            } else {
                "Local storage: Could not save reading"
            }
            statusText.text =
                "Connected to GS77\n\n" +
                "Heart Rate: $heartRate BPM\n\n" +
                "Live Bluetooth reading received.\n\n" +
                if (savedSuccessfully) {
                    "Queued locally for cloud sync."
                } else {
                    "Warning: Could not save reading."
                }
        }
    }
}


    @SuppressLint("MissingPermission")
    override fun onDestroy() {
        handler.removeCallbacksAndMessages(null)
        storageExecutor.shutdown()
        networkExecutor.shutdown()

        if (scanning) {
            bluetoothScanner?.stopScan(scanCallback)
        }

        bluetoothGatt?.disconnect()
        bluetoothGatt?.close()
        bluetoothGatt = null

        super.onDestroy()
    }
}
