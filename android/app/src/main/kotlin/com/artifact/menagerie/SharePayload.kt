package com.artifact.menagerie

import android.content.Context
import android.net.Uri
import android.provider.OpenableColumns
import android.util.Base64
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/**
 * The version-1 payload of plans/16 for `window.menagerie.receive`: the token,
 * the shared text as `url` or `text`, images as base64, and text streams as files.
 */
class SharePayload(private val context: Context) {
    private val resolver get() = context.contentResolver

    /** Reads every stream, so call it off the main thread. Throws with a message fit to show. */
    fun build(input: ShareInput, token: String?): String {
        val images = mutableListOf<JsonObject>()
        val files = mutableListOf<JsonObject>()
        for (uri in input.streams) {
            val type = resolver.getType(uri) ?: input.type ?: continue
            when {
                type.startsWith("image/") -> if (images.size < MAX_IMAGES) images += image(uri, type)
                type.startsWith("text/") -> files += file(uri, type)
            }
        }
        if (input.text == null && images.isEmpty() && files.isEmpty()) {
            throw IllegalStateException(context.getString(R.string.nothing_to_save))
        }
        return buildJsonObject {
            put("version", 1)
            token?.let { put("token", it) }
            input.text?.let { put(if (URL_PATTERN.matches(it)) "url" else "text", it) }
            input.title?.let { put("title", it) }
            if (images.isNotEmpty()) put("images", JsonArray(images))
            if (files.isNotEmpty()) put("files", JsonArray(files))
        }.toString()
    }

    private fun image(uri: Uri, type: String): JsonObject {
        val name = name(uri, "photo")
        val bytes = read(uri, name)
        if (bytes.size > MAX_IMAGE_BYTES) throw IllegalStateException(context.getString(R.string.image_too_large, name))
        return buildJsonObject {
            put("name", name)
            put("media_type", type)
            put("base64", Base64.encodeToString(bytes, Base64.NO_WRAP))
        }
    }

    private fun file(uri: Uri, type: String): JsonObject {
        val name = name(uri, "text.txt")
        return buildJsonObject {
            put("name", name)
            put("media_type", type)
            put("text", String(read(uri, name), Charsets.UTF_8))
        }
    }

    private fun read(uri: Uri, name: String): ByteArray =
        resolver.openInputStream(uri)?.use { it.readBytes() } ?: throw IllegalStateException("Could not read $name")

    private fun name(uri: Uri, fallback: String): String =
        resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
            if (c.moveToFirst()) c.getString(0) else null
        } ?: uri.lastPathSegment ?: fallback

    private companion object {
        val URL_PATTERN = Regex("^https?://\\S+$")
        const val MAX_IMAGES = 10
        const val MAX_IMAGE_BYTES = 20 * 1024 * 1024
    }
}
