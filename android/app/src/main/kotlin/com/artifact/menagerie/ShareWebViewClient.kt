package com.artifact.menagerie

import android.net.Uri
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient

/**
 * Keeps the sheet on the product origin. The token and the host bridge are
 * exposed to whatever loads in the view, so an outside link goes to the browser
 * and an outside frame is dropped.
 */
class ShareWebViewClient(
    origin: String,
    private val onOutsideLink: (Uri) -> Unit,
    private val onPageLoaded: () -> Unit,
    private val onPageFailed: () -> Unit,
) : WebViewClient() {
    private val origin = Uri.parse(origin)

    override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
        if (sameOrigin(request.url)) return false
        if (request.isForMainFrame) onOutsideLink(request.url)
        return true
    }

    override fun onPageFinished(view: WebView, url: String?) = onPageLoaded()

    override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
        if (request.isForMainFrame) onPageFailed()
    }

    private fun sameOrigin(url: Uri) =
        url.scheme == origin.scheme && url.host == origin.host && url.port == origin.port
}
