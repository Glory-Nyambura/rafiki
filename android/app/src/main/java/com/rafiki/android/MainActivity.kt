
package com.rafiki.android

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.bluetooth.*
import android.bluetooth.le.*
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.res.ColorStateList
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.RippleDrawable
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.graphics.Typeface
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.ScrollView
import android.widget.TextView
import java.util.UUID
import androidx.work.WorkManager
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.util.concurrent.Executors
import com.rafiki.android.data.HeartRateReading
import com.rafiki.android.data.HeartRateMeasurementParser
import com.rafiki.android.data.HeartRateStorage
import com.rafiki.android.data.DeviceCredentialStore
import com.rafiki.android.data.HeartRateSyncScheduler

class MainActivity : Activity() {

    private lateinit var statusText: TextView
    private lateinit var deviceNameText: TextView
    private lateinit var bluetoothStatusText: TextView
    private lateinit var bluetoothStatusDot: View
    private lateinit var localStorageText: TextView
    private lateinit var cloudSyncText: TextView
    private lateinit var pairingCodeInput: EditText
    private lateinit var pairingButton: Button
    private lateinit var pendingText: TextView
    private lateinit var lastSyncText: TextView
    private lateinit var devicesCard: LinearLayout
    private lateinit var devicesContainer: LinearLayout
    private lateinit var devicesEmptyText: TextView
    private val deviceRowStates = mutableMapOf<String, TextView>()
    private lateinit var scanButton: Button
    private lateinit var scanProgress: ProgressBar
    private lateinit var scanStatusText: TextView
    private lateinit var pairingSectionContent: LinearLayout
    private lateinit var pairingToggleButton: Button

    private lateinit var bluetoothAdapter: BluetoothAdapter
    private var bluetoothAdapterAvailable = false
    private var bluetoothScanner: BluetoothLeScanner? = null
    private var bluetoothGatt: BluetoothGatt? = null
    private var selectedDeviceAddress: String? = null
    private var selectedDeviceName: String? = null
    private var selectedDeviceUiState = "Selected"
    private var bluetoothReceiverRegistered = false
    private var reconnectAttempts = 0
    private var reconnectRunnable: Runnable? = null
    private var connectionTimeoutRunnable: Runnable? = null

    private val handler = Handler(Looper.getMainLooper())
    private val scanStopRunnable = Runnable { stopBleScan() }
    private val networkExecutor = Executors.newSingleThreadExecutor()
    private val storageExecutor = Executors.newSingleThreadExecutor()
    private val statusRefresh = object : Runnable {
        override fun run() {
            if (isFinishing || isDestroyed) return
            updateCloudStatus()
            handler.postDelayed(this, 15_000)
        }
    }

    private var scanning = false

    private val discoveredDevices =
        linkedMapOf<String, BluetoothDevice>()
    private val discoveredDeviceNames = mutableMapOf<String, String>()

    private val bluetoothStateReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            if (intent?.action == BluetoothAdapter.ACTION_STATE_CHANGED) {
                runOnUiThreadIfActive {
                    updateBluetoothReadiness()
                    if (bluetoothIsEnabled()) {
                        reconnectAttempts = 0
                        scheduleReconnect(immediate = true)
                    } else {
                        cancelReconnect()
                        if (scanning) stopBleScan()
                        closeGatt()
                        if (::statusText.isInitialized &&
                            intent?.getIntExtra(BluetoothAdapter.EXTRA_STATE, -1) == BluetoothAdapter.STATE_OFF
                        ) {
                            statusText.text = "Bluetooth off. The saved watch will reconnect when Bluetooth is on."
                            showScanAgainState("Turn on Bluetooth to reconnect to the saved watch.")
                        }
                    }
                }
            }
        }
    }

    companion object {
        private const val PERMISSION_REQUEST_CODE = 100
        private const val SCAN_DURATION_MS = 15000L
        private const val CONNECTION_TIMEOUT_MS = 15000L
        private const val COLOR_BACKGROUND = 0xFFF4F6F8.toInt()
        private const val COLOR_SURFACE = 0xFFFFFFFF.toInt()
        private const val COLOR_BORDER = 0xFFE8EDF0.toInt()
        private const val COLOR_TEXT = 0xFF202B36.toInt()
        private const val COLOR_MUTED = 0xFF7B8792.toInt()
        private const val COLOR_TEAL = 0xFF167C68.toInt()
        private const val COLOR_TEAL_DARK = 0xFF0D5F50.toInt()
        private const val COLOR_TEAL_LIGHT = 0xFFE9F5F1.toInt()
        private const val COLOR_GREEN = 0xFF167C68.toInt()
        private const val COLOR_AMBER = 0xFF946514.toInt()
        private const val COLOR_RED = 0xFFB54747.toInt()
        private const val KEY_DEVICE_ADDRESS = "selected_ble_device_address"
        private const val KEY_DEVICE_NAME = "selected_ble_device_name"
        private val RECONNECT_DELAYS_MS = longArrayOf(2_000, 4_000, 8_000, 16_000, 30_000)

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

        bluetoothManager.adapter?.let { adapter ->
            bluetoothAdapter = adapter
            bluetoothAdapterAvailable = true
        }
        selectedDeviceAddress = getPreferences(MODE_PRIVATE).getString(KEY_DEVICE_ADDRESS, null)
        selectedDeviceName = getPreferences(MODE_PRIVATE).getString(KEY_DEVICE_NAME, null)

        createInterface()
    }

    override fun onResume() {
        super.onResume()
        handler.removeCallbacks(statusRefresh)
        handler.post(statusRefresh)
        updateBluetoothReadiness()
        registerBluetoothStateReceiver()
        reconnectSavedDeviceIfNeeded()
    }

    override fun onPause() {
        handler.removeCallbacks(statusRefresh)
        if (scanning) stopBleScan()
        unregisterBluetoothStateReceiver()
        super.onPause()
    }

    private fun createInterface() {
        val scrollView = ScrollView(this).apply {
            isFillViewport = true
            isVerticalScrollBarEnabled = false
            setBackgroundColor(COLOR_BACKGROUND)
        }
        val layout = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(18), dp(20), dp(28))
        }

        val header = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        val brand = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            layoutParams = LinearLayout.LayoutParams(0, dp(58), 1f)
        }
        brand.addView(makeText("rafiki", 27f, COLOR_TEXT, bold = true))
        brand.addView(makeText("PERSONAL HEALTH COMPANION", 10f, COLOR_MUTED, bold = true))
        val bluetoothPill = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            background = roundedBackground(COLOR_SURFACE, COLOR_BORDER, 22)
            setPadding(dp(10), dp(8), dp(11), dp(8))
        }
        bluetoothStatusDot = View(this).apply {
            background = roundedBackground(COLOR_AMBER, COLOR_AMBER, 8)
            layoutParams = LinearLayout.LayoutParams(dp(8), dp(8)).apply {
                marginEnd = dp(7)
            }
        }
        bluetoothStatusText = makeText("Checking Bluetooth", 12f, COLOR_MUTED, bold = true)
        bluetoothPill.addView(bluetoothStatusDot)
        bluetoothPill.addView(bluetoothStatusText)
        header.addView(brand)
        header.addView(bluetoothPill)
        layout.addView(header)
        addSpace(layout, 14)

        val dashboardButton = makeButton("Open Health Dashboard", primary = false).apply {
            setOnClickListener {
                startActivity(Intent(this@MainActivity, DashboardActivity::class.java))
            }
        }
        layout.addView(dashboardButton, matchWidth())
        addSpace(layout, 18)

        val watchCard = makeCard()
        watchCard.addView(makeText("SMARTWATCH", 10f, COLOR_TEAL, bold = true))
        addSpace(watchCard, 6)
        deviceNameText = makeText("No device connected", 22f, COLOR_TEXT, bold = true)
        watchCard.addView(deviceNameText)
        statusText = makeText("Scan to discover nearby Bluetooth devices.", 14f, COLOR_MUTED)
        watchCard.addView(statusText)
        layout.addView(watchCard, matchWidth())
        addSpace(layout, 14)

        val scanCard = makeCard()
        scanCard.addView(makeText("FIND A DEVICE", 10f, COLOR_TEAL, bold = true))
        addSpace(scanCard, 5)
        scanStatusText = makeText("Scan for nearby Bluetooth devices.", 14f, COLOR_MUTED)
        scanCard.addView(scanStatusText)
        addSpace(scanCard, 12)
        scanButton = makeButton("Scan for Smartwatch", primary = true).apply {
            setOnClickListener { checkBluetoothPermissions() }
        }
        scanCard.addView(scanButton, matchWidth())
        scanProgress = ProgressBar(this).apply {
            isIndeterminate = true
            indeterminateTintList = ColorStateList.valueOf(COLOR_TEAL)
            visibility = View.GONE
        }
        scanCard.addView(
            scanProgress,
            LinearLayout.LayoutParams(matchWidth().width, dp(4)).apply {
                topMargin = dp(10)
            }
        )
        layout.addView(scanCard, matchWidth())
        addSpace(layout, 14)

        devicesCard = makeCard()
        devicesCard.addView(makeText("NEARBY DEVICES", 10f, COLOR_TEAL, bold = true))
        addSpace(devicesCard, 10)
        devicesEmptyText = makeText("No devices discovered yet.", 14f, COLOR_MUTED)
        devicesCard.addView(devicesEmptyText)
        layout.addView(devicesCard, matchWidth())
        addSpace(layout, 14)

        val accountCard = makeCard()
        pairingToggleButton = makeButton("Account pairing  ·  Show", primary = false).apply {
            gravity = Gravity.START or Gravity.CENTER_VERTICAL
            setOnClickListener {
                val expand = pairingSectionContent.visibility != View.VISIBLE
                pairingSectionContent.visibility = if (expand) View.VISIBLE else View.GONE
                text = if (expand) "Account pairing  ·  Hide" else "Account pairing  ·  Show"
            }
        }
        accountCard.addView(pairingToggleButton, matchWidth())
        pairingSectionContent = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            visibility = View.GONE
        }
        pairingSectionContent.addView(makeText(
            "Temporary account pairing is unavailable until the independent Rafiki backend is deployed.",
            13f,
            COLOR_MUTED
        ))
        addSpace(pairingSectionContent, 8)
        pairingCodeInput = EditText(this).apply {
            hint = "20-character pairing code"
            isAllCaps = true
            minLines = 1
            textSize = 15f
            setSingleLine(true)
            setTextColor(COLOR_TEXT)
            setHintTextColor(COLOR_MUTED)
            background = roundedBackground(COLOR_SURFACE, COLOR_BORDER, 12)
            setPadding(dp(13), dp(10), dp(13), dp(10))
        }
        addSpace(pairingSectionContent, 10)
        pairingSectionContent.addView(makeText("Pair this phone with your Rafiki account using a one-time code.", 13f, COLOR_MUTED))
        addSpace(pairingSectionContent, 8)
        pairingSectionContent.addView(pairingCodeInput, matchWidth())
        addSpace(pairingSectionContent, 8)
        pairingButton = makeButton("Pair with Rafiki account", primary = true).apply {
            isEnabled = false
            setOnClickListener { redeemPairingCode() }
        }
        pairingSectionContent.addView(pairingButton, matchWidth())
        val unpairButton = Button(this).apply {
            text = "Unpair locally"
            isAllCaps = false
            setTextColor(COLOR_RED)
            background = rippleBackground(COLOR_SURFACE, COLOR_BORDER, 12)
            minHeight = dp(48)
            setPadding(dp(12), 0, dp(12), 0)
            setOnClickListener {
                DeviceCredentialStore(this@MainActivity).clearCredential()
                WorkManager.getInstance(this@MainActivity).cancelAllWorkByTag("heart-rate-sync")
                updateCloudStatus()
            }
        }
        addSpace(pairingSectionContent, 4)
        pairingSectionContent.addView(unpairButton, matchWidth())
        accountCard.addView(pairingSectionContent, matchWidth())
        layout.addView(accountCard, matchWidth())
        addSpace(layout, 14)

        val syncCard = makeCard()
        syncCard.addView(makeText("CLOUD SYNC", 10f, COLOR_TEAL, bold = true))
        addSpace(syncCard, 9)
        cloudSyncText = makeText("Cloud sync: Not paired", 14f, COLOR_TEXT, bold = true)
        pendingText = makeText("Pending uploads: 0", 13f, COLOR_MUTED)
        lastSyncText = makeText("Last sync: Never", 13f, COLOR_MUTED)
        localStorageText = makeText("Local storage: Ready", 12f, COLOR_MUTED)
        syncCard.addView(cloudSyncText)
        addSpace(syncCard, 5)
        syncCard.addView(pendingText)
        addSpace(syncCard, 3)
        syncCard.addView(lastSyncText)
        addSpace(syncCard, 8)
        syncCard.addView(makeDivider())
        addSpace(syncCard, 7)
        syncCard.addView(localStorageText)
        layout.addView(syncCard, matchWidth())

        devicesContainer = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
        }
        devicesCard.addView(devicesContainer, matchWidth())

        scrollView.addView(
            layout,
            ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            )
        )
        setContentView(scrollView)
        updateCloudStatus()
        updateBluetoothReadiness()
    }

    private fun makeCard(): LinearLayout = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        background = roundedBackground(COLOR_SURFACE, COLOR_BORDER, 18)
        setPadding(dp(16), dp(16), dp(16), dp(16))
    }

    private fun makeText(
        value: String,
        sizeSp: Float,
        color: Int,
        bold: Boolean = false
    ): TextView = TextView(this).apply {
        text = value
        textSize = sizeSp
        setTextColor(color)
        if (bold) setTypeface(null, Typeface.BOLD)
    }

    private fun makeButton(value: String, primary: Boolean): Button = Button(this).apply {
        text = value
        isAllCaps = false
        textSize = 15f
        setTypeface(null, Typeface.BOLD)
        setTextColor(if (primary) Color.WHITE else COLOR_TEAL_DARK)
        background = rippleBackground(
            if (primary) COLOR_TEAL else COLOR_TEAL_LIGHT,
            if (primary) COLOR_TEAL else COLOR_TEAL_LIGHT,
            13
        )
        minHeight = dp(50)
        setPadding(dp(14), dp(4), dp(14), dp(4))
    }

    private fun roundedBackground(fill: Int, stroke: Int, radiusDp: Int): GradientDrawable =
        GradientDrawable().apply {
            setColor(fill)
            cornerRadius = dp(radiusDp).toFloat()
            setStroke(dp(1), stroke)
        }

    private fun rippleBackground(fill: Int, stroke: Int, radiusDp: Int): RippleDrawable =
        RippleDrawable(
            ColorStateList.valueOf(0x22087F8C),
            roundedBackground(fill, stroke, radiusDp),
            null
        )

    private fun makeDivider(): View = View(this).apply {
        setBackgroundColor(COLOR_BORDER)
        layoutParams = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            dp(1)
        )
    }

    private fun addSpace(parent: LinearLayout, heightDp: Int) {
        parent.addView(
            View(this),
            LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                dp(heightDp)
            )
        )
    }

    private fun matchWidth() = LinearLayout.LayoutParams(
        LinearLayout.LayoutParams.MATCH_PARENT,
        LinearLayout.LayoutParams.WRAP_CONTENT
    )

    private fun dp(value: Int): Int =
        (value * resources.displayMetrics.density).toInt()

    private fun updateBluetoothReadiness() {
        if (!bluetoothAdapterAvailable) {
            setBluetoothStatus("Bluetooth adapter unavailable", COLOR_AMBER)
            return
        }

        val scanPermissionGranted =
            Build.VERSION.SDK_INT < Build.VERSION_CODES.S ||
                checkSelfPermission(Manifest.permission.BLUETOOTH_SCAN) == PackageManager.PERMISSION_GRANTED
        val connectPermissionGranted =
            Build.VERSION.SDK_INT < Build.VERSION_CODES.S ||
                checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) == PackageManager.PERMISSION_GRANTED

        if (!connectPermissionGranted) {
            val missingScan = if (!scanPermissionGranted) " and scan" else ""
            setBluetoothStatus(
                "Bluetooth state unavailable · connect$missingScan permission needed",
                COLOR_AMBER
            )
            return
        }

        val state = try {
            bluetoothAdapter.state
        } catch (_: SecurityException) {
            null
        }
        when (state) {
            BluetoothAdapter.STATE_ON -> {
                setBluetoothStatus(
                    if (scanPermissionGranted) "Bluetooth on" else "Bluetooth on · scan permission needed",
                    if (scanPermissionGranted) COLOR_GREEN else COLOR_AMBER
                )
            }
            BluetoothAdapter.STATE_OFF -> {
                setBluetoothStatus(
                    if (scanPermissionGranted) "Bluetooth off" else "Bluetooth off · scan permission needed",
                    if (scanPermissionGranted) COLOR_MUTED else COLOR_AMBER
                )
            }
            BluetoothAdapter.STATE_TURNING_OFF -> {
                setBluetoothStatus(
                    if (scanPermissionGranted) "Bluetooth turning off" else "Bluetooth turning off · scan permission needed",
                    COLOR_AMBER
                )
            }
            BluetoothAdapter.STATE_TURNING_ON -> {
                setBluetoothStatus(
                    if (scanPermissionGranted) "Bluetooth starting" else "Bluetooth starting · scan permission needed",
                    COLOR_AMBER
                )
            }
            else -> setBluetoothStatus("Bluetooth adapter state unavailable", COLOR_AMBER)
        }
    }

    @SuppressLint("MissingPermission")
    private fun bluetoothIsEnabled(): Boolean {
        if (!bluetoothAdapterAvailable) return false
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
            checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) != PackageManager.PERMISSION_GRANTED
        ) return false
        return try {
            bluetoothAdapter.isEnabled
        } catch (_: SecurityException) {
            false
        }
    }

    @SuppressLint("MissingPermission")
    private fun reconnectSavedDeviceIfNeeded() {
        if (bluetoothGatt != null || selectedDeviceAddress.isNullOrBlank()) return
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
            checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) != PackageManager.PERMISSION_GRANTED
        ) return
        if (!bluetoothIsEnabled()) return

        try {
            val device = bluetoothAdapter.getRemoteDevice(selectedDeviceAddress)
            selectedDeviceName = getPreferences(MODE_PRIVATE)
                .getString(KEY_DEVICE_NAME, null)
                ?: selectedDeviceName
            deviceNameText.text = selectedDeviceName ?: "Saved smartwatch"
            selectedDeviceUiState = "Reconnecting"
            statusText.text = "Reconnecting to ${selectedDeviceName ?: "saved smartwatch"}..."
            connectToDevice(device, reconnecting = true)
        } catch (_: IllegalArgumentException) {
            statusText.text = "Saved smartwatch is unavailable. Scan to select it again."
        } catch (_: SecurityException) {
            updateBluetoothReadiness()
        }
    }

    private fun scheduleReconnect(immediate: Boolean = false) {
        if (selectedDeviceAddress.isNullOrBlank() || isFinishing || isDestroyed) return
        if (!bluetoothIsEnabled()) return
        cancelReconnect()

        if (!immediate && reconnectAttempts >= RECONNECT_DELAYS_MS.size) {
            statusText.text = "Automatic reconnect paused. Scan to reconnect to the watch."
            return
        }

        val delay = if (immediate) 0L else RECONNECT_DELAYS_MS[reconnectAttempts]
        if (!immediate) reconnectAttempts++
        reconnectRunnable = Runnable {
            reconnectRunnable = null
            reconnectSavedDeviceIfNeeded()
        }.also { handler.postDelayed(it, delay) }
    }

    private fun cancelReconnect() {
        reconnectRunnable?.let(handler::removeCallbacks)
        reconnectRunnable = null
    }

    private fun cancelConnectionTimeout() {
        connectionTimeoutRunnable?.let(handler::removeCallbacks)
        connectionTimeoutRunnable = null
    }

    @SuppressLint("MissingPermission")
    private fun closeGatt() {
        cancelConnectionTimeout()
        val current = bluetoothGatt
        bluetoothGatt = null
        if (current == null) return
        try {
            current.disconnect()
        } catch (_: SecurityException) {
        }
        try {
            current.close()
        } catch (_: SecurityException) {
        }
    }

    private fun setBluetoothStatus(message: String, color: Int) {
        bluetoothStatusText.text = message
        bluetoothStatusText.setTextColor(color)
        bluetoothStatusDot.background = roundedBackground(color, color, 8)
    }

    private fun runOnUiThreadIfActive(action: () -> Unit) {
        runOnUiThread {
            if (!isFinishing && !isDestroyed) action()
        }
    }

    private fun registerBluetoothStateReceiver() {
        if (bluetoothReceiverRegistered) return
        val filter = IntentFilter(BluetoothAdapter.ACTION_STATE_CHANGED)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            registerReceiver(bluetoothStateReceiver, filter, Context.RECEIVER_EXPORTED)
        } else {
            @Suppress("DEPRECATION")
            registerReceiver(bluetoothStateReceiver, filter)
        }
        bluetoothReceiverRegistered = true
    }

    private fun unregisterBluetoothStateReceiver() {
        if (!bluetoothReceiverRegistered) return
        unregisterReceiver(bluetoothStateReceiver)
        bluetoothReceiverRegistered = false
    }

    private fun createDeviceRow(name: String, device: BluetoothDevice, rssi: Int): View {
        val row = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            background = rippleBackground(COLOR_SURFACE, COLOR_BORDER, 14)
            isClickable = true
            isFocusable = true
            setPadding(dp(13), dp(12), dp(13), dp(12))
            setOnClickListener {
                selectDeviceForConnection(device, name)
                android.widget.Toast.makeText(
                    this@MainActivity,
                    "Device selected: $name",
                    android.widget.Toast.LENGTH_SHORT
                ).show()
                connectToDevice(device)
            }
        }
        val nameAndAddress = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
        }
        nameAndAddress.addView(makeText(name, 15f, COLOR_TEXT, bold = true))
        addSpace(nameAndAddress, 3)
        nameAndAddress.addView(makeText(device.address, 11f, COLOR_MUTED))
        val signal = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.END
        }
        signal.addView(makeText("$rssi dBm", 13f, COLOR_TEAL_DARK, bold = true))
        val initialState = if (device.address == selectedDeviceAddress) selectedDeviceUiState else "Nearby"
        val stateText = makeText(initialState, 11f, COLOR_MUTED)
        if (initialState == "Connected") stateText.setTextColor(COLOR_GREEN)
        deviceRowStates[device.address] = stateText
        signal.addView(stateText)
        row.addView(nameAndAddress)
        row.addView(signal)
        return row
    }

    private fun setDeviceRowState(address: String?, state: String) {
        if (address == null) return
        if (address == selectedDeviceAddress) selectedDeviceUiState = state
        deviceRowStates[address]?.apply {
            text = state
            setTextColor(if (state == "Connected") COLOR_GREEN else COLOR_MUTED)
        }
    }

    private fun selectDeviceForConnection(device: BluetoothDevice, name: String) {
        if (selectedDeviceAddress != device.address) {
            setDeviceRowState(selectedDeviceAddress, "Nearby")
        }
        selectedDeviceAddress = device.address
        selectedDeviceName = name
        getPreferences(MODE_PRIVATE).edit()
            .putString(KEY_DEVICE_ADDRESS, device.address)
            .putString(KEY_DEVICE_NAME, name)
            .apply()
        deviceNameText.text = name
        setDeviceRowState(device.address, "Selected")
    }

    private fun updateCloudStatus() {
        val credentialStore = DeviceCredentialStore(this)
        val pending = HeartRateStorage(this).loadPending(500).size
        pendingText.text = "Pending uploads: ${if (pending == 500) "500+" else pending}"
        if (!credentialStore.isPaired()) {
            cloudSyncText.text = "Cloud sync: Unavailable · independent backend pending"
            pairingButton.isEnabled = false
            pairingCodeInput.isEnabled = false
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
            ).apply {
                timeZone = java.util.TimeZone.getTimeZone("Africa/Nairobi")
            }.format(java.util.Date(lastSync))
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
            var pairingSaved = false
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
                            pairingSaved = true
                        }
                    }
                    if (!pairingSaved) {
                        runOnUiThreadIfActive {
                            pairingButton.isEnabled = true
                            cloudSyncText.text = "Cloud sync: Pairing failed"
                        }
                    }
                }
            } catch (_: Exception) {
                runOnUiThreadIfActive {
                    pairingButton.isEnabled = true
                    cloudSyncText.text = "Cloud sync: Network error"
                }
                return@execute
            }

            if (pairingSaved) {
                HeartRateSyncScheduler.enqueue(applicationContext)
                runOnUiThreadIfActive {
                    pairingCodeInput.setText("")
                    updateCloudStatus()
                }
            }
        }
    }

    private fun checkBluetoothPermissions() {
        devicesCard.visibility = View.VISIBLE
        updateBluetoothReadiness()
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
                updateBluetoothReadiness()
                scanStatusText.text = "Bluetooth permissions not granted."
            }
        }
    }

    @SuppressLint("MissingPermission")
    private fun startBleScan() {
        devicesCard.visibility = View.VISIBLE
        updateBluetoothReadiness()
        if (!bluetoothAdapterAvailable) {
            scanStatusText.text = "Bluetooth adapter is unavailable."
            return
        }
        if (!bluetoothAdapter.isEnabled) {
            scanStatusText.text = "Turn on Bluetooth to scan for devices."
            return
        }

        bluetoothScanner = bluetoothAdapter.bluetoothLeScanner

        if (bluetoothScanner == null) {
            scanStatusText.text = "Bluetooth scanner is unavailable."
            return
        }

        discoveredDevices.clear()
        discoveredDeviceNames.clear()
        deviceRowStates.clear()
        devicesContainer.removeAllViews()
        devicesEmptyText.text = "Scanning for nearby devices..."
        devicesEmptyText.visibility = View.VISIBLE

        scanStatusText.text = "Scanning for 15 seconds..."
        scanButton.isEnabled = false
        scanButton.text = "Scanning..."
        scanProgress.visibility = View.VISIBLE

        try {
            val settings = ScanSettings.Builder()
                .setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY)
                .build()

            handler.removeCallbacks(scanStopRunnable)
            bluetoothScanner?.startScan(
                null,
                settings,
                scanCallback
            )

            scanning = true
            handler.postDelayed(scanStopRunnable, SCAN_DURATION_MS)

        } catch (exception: SecurityException) {
            scanStatusText.text = "Bluetooth scan permission error."
            scanButton.isEnabled = true
            scanButton.text = "Scan for Smartwatch"
            scanProgress.visibility = View.GONE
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

                runOnUiThreadIfActive {
                    val name = try {
                        device.name ?: "Unnamed device"
                    } catch (e: SecurityException) {
                        "Unnamed device"
                    }

                    discoveredDeviceNames[address] = name
                    devicesEmptyText.visibility = View.GONE
                    val row = createDeviceRow(name, device, result.rssi)
                    devicesContainer.addView(row)
                }
            }
        }

        override fun onScanFailed(errorCode: Int) {
            handler.removeCallbacks(scanStopRunnable)
            scanning = false
            runOnUiThreadIfActive {
                scanStatusText.text = "Scan failed. Error: $errorCode"
                scanButton.isEnabled = true
                scanButton.text = "Scan again"
                scanProgress.visibility = View.GONE
                if (discoveredDevices.isEmpty()) {
                    devicesEmptyText.text = "No devices discovered. Try scanning again."
                    devicesEmptyText.visibility = View.VISIBLE
                }
            }
        }
    }

    @SuppressLint("MissingPermission")
    private fun stopBleScan() {
        handler.removeCallbacks(scanStopRunnable)
        if (!scanning) return

        try {
            bluetoothScanner?.stopScan(scanCallback)
        } catch (e: SecurityException) {
            runOnUiThreadIfActive {
                scanStatusText.text = "Unable to stop Bluetooth scan."
            }
        }

        scanning = false
        if (isFinishing || isDestroyed) return
        scanButton.isEnabled = true
        scanButton.text = "Scan again"
        scanProgress.visibility = View.GONE

        if (discoveredDevices.isEmpty()) {
            scanStatusText.text = "No devices found. Try scanning again."
            devicesEmptyText.text = "No devices discovered. Try scanning again."
            devicesEmptyText.visibility = View.VISIBLE
        } else {
            scanStatusText.text = "Scan complete. Found ${discoveredDevices.size} device(s)."
        }
    }

    @SuppressLint("MissingPermission")
    private fun connectToDevice(device: BluetoothDevice, reconnecting: Boolean = false) {
        if (scanning) {
            stopBleScan()
        }
        cancelReconnect()
        if (!reconnecting) reconnectAttempts = 0

        selectedDeviceAddress = device.address
        selectedDeviceName = discoveredDeviceNames[device.address] ?: selectedDeviceName
        selectedDeviceUiState = "Connecting"
        deviceNameText.text = selectedDeviceName ?: "Selected device"
        setDeviceRowState(device.address, "Connecting")
        closeGatt()

        statusText.text = "Connecting to ${device.address}..."

        try {
            bluetoothGatt = device.connectGatt(
                this,
                false,
                gattCallback,
                BluetoothDevice.TRANSPORT_LE
            )
            if (bluetoothGatt == null) {
                statusText.text = "Could not start the Bluetooth connection."
                scheduleReconnect()
                return
            }
            val connectingGatt = bluetoothGatt
            connectionTimeoutRunnable = Runnable {
                connectionTimeoutRunnable = null
                if (bluetoothGatt === connectingGatt) {
                    statusText.text = "Connection timed out. Reconnecting to the watch..."
                    closeGatt()
                    scheduleReconnect()
                }
            }.also { handler.postDelayed(it, CONNECTION_TIMEOUT_MS) }
        } catch (exception: SecurityException) {
            cancelConnectionTimeout()
            statusText.text = "Bluetooth connection permission error."
            setDeviceRowState(selectedDeviceAddress, "Connection failed")
            showScanAgainState("Connection failed. Scan again to reconnect.")
        }
    }

    private fun hideNearbyDevicesAfterConnection() {
        devicesCard.visibility = View.GONE
        devicesContainer.removeAllViews()
        deviceRowStates.clear()
        scanButton.isEnabled = true
        scanButton.text = "Scan again or change device"
        scanProgress.visibility = View.GONE
        scanStatusText.text = "Connected. Scan again to change devices."
    }

    private fun showScanAgainState(message: String) {
        scanButton.isEnabled = true
        scanButton.text = "Scan again or change device"
        scanProgress.visibility = View.GONE
        scanStatusText.text = message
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
                    val isCurrentGatt = bluetoothGatt === gatt
                    if (isCurrentGatt) cancelConnectionTimeout()
                    if (isCurrentGatt && !isFinishing && !isDestroyed) {
                        statusText.text =
                            "Connection failed. GATT status: $status"
                        setDeviceRowState(selectedDeviceAddress, "Connection failed")
                        showScanAgainState("Connection failed. Reconnecting to the watch...")
                    }
                    try { gatt.close() } catch (_: SecurityException) { }
                    if (isCurrentGatt) {
                        bluetoothGatt = null
                        scheduleReconnect()
                    }
                    return@runOnUiThread
                }

                when (newState) {
                    BluetoothProfile.STATE_CONNECTED -> {
                        if (bluetoothGatt !== gatt) {
                            gatt.close()
                            return@runOnUiThread
                        }
                        cancelConnectionTimeout()
                        reconnectAttempts = 0
                        cancelReconnect()
                        if (!isFinishing && !isDestroyed) {
                            setDeviceRowState(selectedDeviceAddress, "Connected")
                            deviceNameText.text =
                                selectedDeviceName ?: "Connected smartwatch"
                            hideNearbyDevicesAfterConnection()
                            statusText.text =
                                "Connected. Discovering watch services..."
                        }
                        gatt.discoverServices()
                    }

                    BluetoothProfile.STATE_DISCONNECTED -> {
                        val isCurrentGatt = bluetoothGatt === gatt
                        if (isCurrentGatt) cancelConnectionTimeout()
                        if (!isFinishing && !isDestroyed) {
                            if (isCurrentGatt) {
                                setDeviceRowState(selectedDeviceAddress, "Disconnected")
                                showScanAgainState("Watch disconnected. Reconnecting...")
                                statusText.text = "Watch disconnected."
                            }
                        }
                        gatt.close()
                        if (isCurrentGatt) {
                            bluetoothGatt = null
                            scheduleReconnect()
                        }
                    }
                }
            }
        }

        @SuppressLint("MissingPermission")
        override fun onServicesDiscovered(
            gatt: BluetoothGatt,
            status: Int
        ) {
            if (gatt !== bluetoothGatt) return
            if (status != BluetoothGatt.GATT_SUCCESS) {
                runOnUiThreadIfActive {
                    statusText.text = "Could not discover watch services."
                }
                return
            }

            val heartRateService =
                gatt.getService(HEART_RATE_SERVICE_UUID)

            if (heartRateService == null) {
                runOnUiThreadIfActive {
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
                runOnUiThreadIfActive {
                    statusText.text =
                        "Heart Rate Measurement characteristic not found."
                }
                return
            }

            val descriptor = measurement.getDescriptor(CCCD_UUID)

            if (descriptor == null) {
                runOnUiThreadIfActive {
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
                runOnUiThreadIfActive {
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
                        runOnUiThreadIfActive {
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
                        runOnUiThreadIfActive {
                            statusText.text =
                                "Could not start notification setup."
                        }
                    }
                }
            } catch (exception: SecurityException) {
                runOnUiThreadIfActive {
                    statusText.text = "Notification permission error."
                }
            }
        }

        override fun onDescriptorWrite(
            gatt: BluetoothGatt,
            descriptor: BluetoothGattDescriptor,
            status: Int
        ) {
            if (gatt === bluetoothGatt && descriptor.uuid == CCCD_UUID) {
                runOnUiThreadIfActive {
                    if (status == BluetoothGatt.GATT_SUCCESS) {
                        statusText.text =
                            "Connected. Waiting for heart-rate readings..."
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
            if (gatt === bluetoothGatt && characteristic.uuid == HEART_RATE_MEASUREMENT_UUID) {
                processHeartRate(value)
            }
        }

        @Deprecated("Use the value callback on API 33 and above.")
        @Suppress("DEPRECATION", "OVERRIDE_DEPRECATION")
        override fun onCharacteristicChanged(
            gatt: BluetoothGatt,
            characteristic: BluetoothGattCharacteristic
        ) {
            if (gatt === bluetoothGatt && characteristic.uuid == HEART_RATE_MEASUREMENT_UUID) {
                processHeartRate(characteristic.value ?: return)
            }
        }
    }

    
private fun processHeartRate(value: ByteArray) {
    val heartRate = HeartRateMeasurementParser.parse(value) ?: return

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

        runOnUiThreadIfActive {
            if (savedSuccessfully) updateCloudStatus()
            localStorageText.text = if (savedSuccessfully) {
                "Local storage: Reading saved to app-private SQLite"
            } else {
                "Local storage: Could not save reading"
            }
            statusText.text =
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
        reconnectRunnable = null
        connectionTimeoutRunnable = null
        if (scanning) {
            try { bluetoothScanner?.stopScan(scanCallback) } catch (_: SecurityException) { }
            scanning = false
        }
        closeGatt()
        storageExecutor.shutdown()
        networkExecutor.shutdown()

        super.onDestroy()
    }

}
