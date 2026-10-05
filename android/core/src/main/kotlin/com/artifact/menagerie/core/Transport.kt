package com.artifact.menagerie.core

import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.util.concurrent.TimeUnit

data class HttpRequest(
    val method: String,
    val url: String,
    val headers: Map<String, String> = emptyMap(),
    val body: ByteArray? = null,
    val contentType: String? = null,
)

data class HttpResponse(val status: Int, val body: String) {
    val ok: Boolean get() = status in 200..299
}

/** One blocking round trip. Tests supply a fake; the app supplies OkHttp. */
fun interface Transport {
    fun send(request: HttpRequest): HttpResponse
}

class OkHttpTransport(
    private val client: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(60, TimeUnit.SECONDS)
        .build(),
) : Transport {
    override fun send(request: HttpRequest): HttpResponse {
        val body = request.body?.toRequestBody((request.contentType ?: "application/octet-stream").toMediaType())
        val built = Request.Builder().url(request.url).method(request.method, body)
        request.headers.forEach { (k, v) -> built.header(k, v) }
        client.newCall(built.build()).execute().use { response ->
            return HttpResponse(response.code, response.body?.string().orEmpty())
        }
    }
}
