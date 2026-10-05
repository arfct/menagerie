package com.artifact.menagerie

import android.content.Intent
import android.net.Uri
import android.os.Build

/** What the share sheet was handed: text (often a URL) or one or more images. */
sealed interface ShareInput {
    data class Text(val text: String) : ShareInput
    data class Images(val uris: List<Uri>) : ShareInput
}

fun Intent.shareInput(): ShareInput? = when (action) {
    Intent.ACTION_SEND -> {
        val uri = streamUri()
        when {
            uri != null && type?.startsWith("image/") == true -> ShareInput.Images(listOf(uri))
            else -> getStringExtra(Intent.EXTRA_TEXT)?.trim()?.takeIf { it.isNotEmpty() }?.let { ShareInput.Text(it) }
        }
    }
    Intent.ACTION_SEND_MULTIPLE -> streamUris().takeIf { it.isNotEmpty() }?.let { ShareInput.Images(it) }
    else -> null
}

private fun Intent.streamUri(): Uri? = if (Build.VERSION.SDK_INT >= 33) {
    getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
} else {
    @Suppress("DEPRECATION")
    getParcelableExtra(Intent.EXTRA_STREAM) as? Uri
}

private fun Intent.streamUris(): List<Uri> = if (Build.VERSION.SDK_INT >= 33) {
    getParcelableArrayListExtra(Intent.EXTRA_STREAM, Uri::class.java)
} else {
    @Suppress("DEPRECATION")
    getParcelableArrayListExtra<Uri>(Intent.EXTRA_STREAM)
}.orEmpty()
