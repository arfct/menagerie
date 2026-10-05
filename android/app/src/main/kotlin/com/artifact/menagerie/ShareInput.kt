package com.artifact.menagerie

import android.content.Intent
import android.net.Uri
import android.os.Build

/** What the share intent carried, before anything is read from the content resolver. */
data class ShareInput(
    val text: String? = null,
    val title: String? = null,
    /** The intent's declared type, the fallback when the resolver has none for a stream. */
    val type: String? = null,
    val streams: List<Uri> = emptyList(),
) {
    val isEmpty: Boolean get() = text == null && streams.isEmpty()
}

fun Intent.shareInput(): ShareInput? {
    val streams = when (action) {
        Intent.ACTION_SEND -> listOfNotNull(streamUri())
        Intent.ACTION_SEND_MULTIPLE -> streamUris()
        else -> return null
    }
    val input = ShareInput(
        text = getStringExtra(Intent.EXTRA_TEXT)?.trim()?.takeIf { it.isNotEmpty() },
        title = (getStringExtra(Intent.EXTRA_TITLE) ?: getStringExtra(Intent.EXTRA_SUBJECT))?.trim()?.takeIf { it.isNotEmpty() },
        type = type,
        streams = streams,
    )
    return input.takeUnless { it.isEmpty }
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
