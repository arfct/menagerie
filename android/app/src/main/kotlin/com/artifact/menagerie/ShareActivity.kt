package com.artifact.menagerie

import android.annotation.SuppressLint
import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.net.Uri
import android.os.Bundle
import android.view.View
import android.view.WindowInsets
import android.webkit.CookieManager
import android.webkit.WebView
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.activity.enableEdgeToEdge
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * The share target: a sheet over the sharing app that hosts the product's own
 * Add flow at /share and hands it the shared payload over the bridge in
 * plans/16. Nothing here knows what saving means.
 */
class ShareActivity : ComponentActivity() {
    private lateinit var sheet: View
    private lateinit var webView: WebView
    private lateinit var progress: View
    private lateinit var error: View

    /** The payload as JSON, once the streams are read; null while they are. */
    private var payload: String? = null
    private var pageLoaded = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        val input = intent.shareInput()
        if (input == null) {
            finish()
            return
        }
        setContentView(R.layout.activity_share)
        sheet = findViewById(R.id.sheet)
        webView = findViewById(R.id.web)
        progress = findViewById(R.id.progress)
        error = findViewById(R.id.error)
        findViewById<View>(R.id.scrim).setOnClickListener { finish() }
        findViewById<View>(R.id.close).setOnClickListener { finish() }
        fitInsets()
        configure(webView)
        load(input)
    }

    /** A second share while the sheet is up replaces the first. */
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        intent.shareInput()?.let(::load) ?: finish()
    }

    override fun onDestroy() {
        if (::webView.isInitialized) webView.destroy()
        super.onDestroy()
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun configure(webView: WebView) {
        webView.settings.javaScriptEnabled = true
        webView.settings.domStorageEnabled = true
        // The page sets a session cookie from the token; keeping it skips the exchange next time.
        CookieManager.getInstance().apply {
            setAcceptCookie(true)
            setAcceptThirdPartyCookies(webView, true)
        }
        webView.setBackgroundColor(getColor(R.color.sheet_surface))
        webView.addJavascriptInterface(MenagerieHost { message -> runOnUiThread { handle(message) } }, "MenagerieHost")
        webView.webViewClient = ShareWebViewClient(
            origin = Menagerie.ORIGIN,
            onOutsideLink = ::view,
            onPageLoaded = { pageLoaded = true; send() },
            onPageFailed = { showError(getString(R.string.share_offline)) },
        )
        WebView.setWebContentsDebuggingEnabled(applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0)
    }

    private fun load(input: ShareInput) {
        payload = null
        pageLoaded = false
        error.visibility = View.GONE
        webView.visibility = View.VISIBLE
        progress.visibility = View.VISIBLE
        webView.loadUrl("${Menagerie.ORIGIN}/share")
        lifecycleScope.launch(Dispatchers.IO) {
            val built = runCatching {
                val token = AccessToken.current(Menagerie.tokens(this@ShareActivity), Menagerie.oauth)
                SharePayload(this@ShareActivity).build(input, token)
            }
            withContext(Dispatchers.Main) {
                built.onSuccess { json ->
                    payload = json
                    if (pageLoaded) send()
                }.onFailure { e -> showError(e.message ?: e.javaClass.simpleName) }
            }
        }
    }

    private fun handle(message: HostMessage) {
        when (message) {
            HostMessage.Ready -> {
                progress.visibility = View.GONE
                send()
            }
            HostMessage.SignIn -> {
                startActivity(Intent(this, MainActivity::class.java))
                finish()
            }
            HostMessage.Done, HostMessage.Cancel -> finish()
            is HostMessage.Open -> {
                view(Uri.parse(message.url))
                finish()
            }
            is HostMessage.Error -> showError(message.message)
        }
    }

    /** The page buffers a payload that arrives early and asks again on `ready`, so sending twice is fine. */
    private fun send() {
        val json = payload ?: return
        webView.evaluateJavascript("window.menagerie.receive($json)", null)
    }

    private fun view(url: Uri) {
        try {
            startActivity(Intent(Intent.ACTION_VIEW, url))
        } catch (e: ActivityNotFoundException) {
            // Nothing handles it; the sheet stays where it is.
        }
    }

    private fun showError(message: String) {
        progress.visibility = View.GONE
        webView.visibility = View.GONE
        error.visibility = View.VISIBLE
        findViewById<TextView>(R.id.error_text).text = message
    }

    /** Edge to edge: the sheet starts under the status bar and lifts above the keyboard. */
    private fun fitInsets() {
        val topGap = resources.getDimensionPixelSize(R.dimen.sheet_top_gap)
        sheet.setOnApplyWindowInsetsListener { v, insets ->
            val bars = insets.getInsets(WindowInsets.Type.systemBars())
            val ime = insets.getInsets(WindowInsets.Type.ime())
            (v.layoutParams as android.view.ViewGroup.MarginLayoutParams).topMargin = bars.top + topGap
            v.setPadding(0, 0, 0, maxOf(bars.bottom, ime.bottom))
            v.requestLayout()
            WindowInsets.CONSUMED
        }
    }
}
