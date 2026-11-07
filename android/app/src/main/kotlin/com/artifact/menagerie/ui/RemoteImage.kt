package com.artifact.menagerie.ui

import android.graphics.BitmapFactory
import android.util.LruCache
import androidx.compose.foundation.Image
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.produceState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request
import java.util.concurrent.TimeUnit

/**
 * Pictures at their source (plans/29): fetched once, scaled to at most
 * [MAX_SIDE] on the long side, and kept in a small memory cache. No referrer
 * is sent, as on the web. The request names the app: Wikimedia answers 403 to
 * OkHttp's own user agent.
 */
private object RemoteImages {
    const val MAX_SIDE = 1200
    const val USER_AGENT = "Menagerie/0.1 (Android; https://menagerie.fyi)"
    val client: OkHttpClient = OkHttpClient.Builder().connectTimeout(15, TimeUnit.SECONDS).readTimeout(30, TimeUnit.SECONDS).build()
    val cache = object : LruCache<String, ImageBitmap>(48 * 1024 * 1024) {
        override fun sizeOf(key: String, value: ImageBitmap) = value.width * value.height * 4
    }

    fun load(url: String): ImageBitmap? {
        cache.get(url)?.let { return it }
        val bytes = client.newCall(Request.Builder().url(url).header("User-Agent", USER_AGENT).build()).execute().use { r -> if (r.isSuccessful) r.body?.bytes() else null } ?: return null
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
        var sample = 1
        while (maxOf(bounds.outWidth, bounds.outHeight) / (sample * 2) >= MAX_SIDE) sample *= 2
        val bitmap = BitmapFactory.decodeByteArray(bytes, 0, bytes.size, BitmapFactory.Options().apply { inSampleSize = sample }) ?: return null
        return bitmap.asImageBitmap().also { cache.put(url, it) }
    }
}

private sealed interface Loaded {
    data object Waiting : Loaded
    data object Failed : Loaded
    data class Done(val image: ImageBitmap) : Loaded
}

/** A picture from a URL. Draws nothing while loading; [onError] fires once when it can't be had. */
@Composable
fun RemoteImage(
    url: String,
    modifier: Modifier = Modifier,
    contentScale: ContentScale = ContentScale.Crop,
    alignment: Alignment = Alignment.Center,
    onError: () -> Unit = {},
) {
    val state by produceState<Loaded>(Loaded.Waiting, url) {
        value = withContext(Dispatchers.IO) { runCatching { RemoteImages.load(url) }.getOrNull() }?.let { Loaded.Done(it) } ?: Loaded.Failed
    }
    when (val s = state) {
        is Loaded.Done -> Image(s.image, contentDescription = null, modifier = modifier, contentScale = contentScale, alignment = alignment)
        Loaded.Failed -> LaunchedEffect(url) { onError() }
        Loaded.Waiting -> Unit
    }
}
