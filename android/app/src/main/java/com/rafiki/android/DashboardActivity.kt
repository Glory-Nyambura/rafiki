package com.rafiki.android

import android.app.Activity
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView
import android.window.OnBackInvokedCallback
import android.window.OnBackInvokedDispatcher
import androidx.webkit.WebViewAssetLoader
import java.io.ByteArrayInputStream

class DashboardActivity : Activity() {

    private lateinit var webView: WebView
    private lateinit var statusPanel: LinearLayout
    private lateinit var progressBar: ProgressBar
    private lateinit var statusText: TextView
    private lateinit var retryButton: Button
    private var dashboardLoadFailed = false

    private val backCallback = OnBackInvokedCallback { finish() }

    private val assetLoader by lazy {
        WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        createInterface()

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            onBackInvokedDispatcher.registerOnBackInvokedCallback(
                OnBackInvokedDispatcher.PRIORITY_DEFAULT,
                backCallback
            )
        }

        val restored = savedInstanceState?.let { webView.restoreState(it) != null } ?: false
        if (!restored) loadDashboard()
    }

    private fun createInterface() {
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.WHITE)
        }

        val toolbar = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(12, 4, 16, 4)
        }
        val backButton = Button(this).apply {
            text = "Device"
            contentDescription = "Return to device screen"
            setOnClickListener { finish() }
        }
        val title = TextView(this).apply {
            text = "Rafiki Dashboard"
            textSize = 18f
            setTextColor(Color.BLACK)
            setPadding(12, 0, 0, 0)
        }
        toolbar.addView(backButton)
        toolbar.addView(title)

        val content = FrameLayout(this)
        webView = WebView(this).apply {
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.allowFileAccess = false
            settings.allowContentAccess = false
            settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            settings.javaScriptCanOpenWindowsAutomatically = false
            settings.setSupportMultipleWindows(false)
            settings.safeBrowsingEnabled = true

            webViewClient = createWebViewClient()
        }
        content.addView(
            webView,
            FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        )

        statusPanel = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setPadding(24, 24, 24, 24)
            setBackgroundColor(Color.WHITE)
        }
        progressBar = ProgressBar(this)
        statusText = TextView(this).apply {
            textSize = 16f
            gravity = Gravity.CENTER
            setTextColor(Color.DKGRAY)
            setPadding(0, 16, 0, 16)
        }
        retryButton = Button(this).apply {
            text = "Retry"
            setOnClickListener { loadDashboard() }
        }
        val returnButton = Button(this).apply {
            text = "Return to device screen"
            setOnClickListener { finish() }
        }
        statusPanel.addView(progressBar)
        statusPanel.addView(statusText)
        statusPanel.addView(retryButton)
        statusPanel.addView(returnButton)
        content.addView(
            statusPanel,
            FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        )

        root.addView(
            toolbar,
            LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            )
        )
        root.addView(
            content,
            LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                0,
                1f
            )
        )
        setContentView(root)
        showLoading()
    }

    private fun createWebViewClient() = object : WebViewClient() {
        override fun shouldInterceptRequest(
            view: WebView,
            request: WebResourceRequest
        ): WebResourceResponse? {
            val uri = request.url
            if (!isBundledAssetUrl(uri)) return blockedResponse(403, "Blocked")
            return assetLoader.shouldInterceptRequest(uri)
                ?: blockedResponse(404, "Not Found")
        }

        override fun shouldOverrideUrlLoading(
            view: WebView,
            request: WebResourceRequest
        ): Boolean = !isDashboardNavigation(request.url)

        override fun onPageStarted(view: WebView, url: String, favicon: android.graphics.Bitmap?) {
            dashboardLoadFailed = false
            showLoading()
        }

        override fun onPageFinished(view: WebView, url: String) {
            if (!dashboardLoadFailed) statusPanel.visibility = View.GONE
        }

        override fun onReceivedError(
            view: WebView,
            request: WebResourceRequest,
            error: WebResourceError
        ) {
            if (request.isForMainFrame) {
                showError("The dashboard page failed to load. Check the app assets and retry.")
            } else {
                requiredBundleFailureMessage(request.url)?.let(::showError)
            }
        }

        override fun onReceivedHttpError(
            view: WebView,
            request: WebResourceRequest,
            errorResponse: WebResourceResponse
        ) {
            if (errorResponse.statusCode < 400) return
            if (request.isForMainFrame) {
                showError("The dashboard page returned HTTP ${errorResponse.statusCode}. Check the app assets and retry.")
            } else {
                requiredBundleFailureMessage(request.url, errorResponse.statusCode)?.let(::showError)
            }
        }
    }

    private fun isDashboardNavigation(uri: Uri): Boolean =
        isBundledAssetUrl(uri) && uri.path.orEmpty().startsWith(DASHBOARD_ASSET_PATH)

    private fun isBundledAssetUrl(uri: Uri): Boolean =
        uri.scheme == ASSET_SCHEME &&
            uri.host == ASSET_HOST &&
            uri.port == -1 &&
            uri.userInfo == null

    private fun requiredBundleFailureMessage(uri: Uri, statusCode: Int? = null): String? {
        if (!isBundledAssetUrl(uri) || !uri.path.orEmpty().startsWith(REQUIRED_BUNDLE_PATH)) {
            return null
        }

        val type = when {
            uri.path.orEmpty().endsWith(".js", ignoreCase = true) -> "JavaScript"
            uri.path.orEmpty().endsWith(".css", ignoreCase = true) -> "CSS"
            else -> return null
        }
        val status = statusCode?.let { " (HTTP $it)" }.orEmpty()
        return "A required dashboard $type bundle failed to load$status. Check the app assets and retry."
    }

    private fun blockedResponse(statusCode: Int, reason: String) = WebResourceResponse(
        "text/plain",
        "UTF-8",
        statusCode,
        reason,
        emptyMap(),
        ByteArrayInputStream(ByteArray(0))
    )

    private fun loadDashboard() {
        webView.stopLoading()
        dashboardLoadFailed = false
        showLoading()
        webView.loadUrl(DASHBOARD_URL)
    }

    private fun showLoading() {
        statusPanel.visibility = View.VISIBLE
        progressBar.visibility = View.VISIBLE
        statusText.text = "Loading dashboard..."
        retryButton.visibility = View.GONE
    }

    private fun showError(message: String) {
        dashboardLoadFailed = true
        statusPanel.visibility = View.VISIBLE
        progressBar.visibility = View.GONE
        statusText.text = message
        retryButton.visibility = View.VISIBLE
    }

    override fun onResume() {
        super.onResume()
        if (::webView.isInitialized) webView.onResume()
    }

    override fun onPause() {
        if (::webView.isInitialized) webView.onPause()
        super.onPause()
    }

    override fun onSaveInstanceState(outState: Bundle) {
        if (::webView.isInitialized) webView.saveState(outState)
        super.onSaveInstanceState(outState)
    }

    @Deprecated("Use the registered OnBackInvokedCallback on Android 13 and later")
    override fun onBackPressed() {
        finish()
    }

    override fun onDestroy() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            onBackInvokedDispatcher.unregisterOnBackInvokedCallback(backCallback)
        }
        if (::webView.isInitialized) {
            webView.stopLoading()
            webView.loadUrl("about:blank")
            webView.removeAllViews()
            webView.destroy()
        }
        super.onDestroy()
    }

    companion object {
        private const val ASSET_SCHEME = "https"
        private const val ASSET_HOST = "appassets.androidplatform.net"
        private const val DASHBOARD_ASSET_PATH = "/assets/dashboard/"
        private const val REQUIRED_BUNDLE_PATH = "/assets/dashboard/assets/"
        private const val DASHBOARD_URL =
            "https://appassets.androidplatform.net/assets/dashboard/index.html"
    }
}
