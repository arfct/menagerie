package com.artifact.menagerie.core

object Fixtures {
    fun read(name: String): String =
        checkNotNull(Fixtures::class.java.getResourceAsStream("/fixtures/$name")) { "missing fixture $name" }
            .readBytes().decodeToString()
}

/** Answers each request from a script keyed on method and path; records what it saw. */
class FakeTransport(private val handler: (HttpRequest) -> HttpResponse) : Transport {
    val requests = mutableListOf<HttpRequest>()
    override fun send(request: HttpRequest): HttpResponse {
        requests += request
        return handler(request)
    }
}

fun HttpRequest.path(): String = url.removePrefix("https://menagerie.fyi")
fun HttpRequest.bearer(): String? = headers["Authorization"]?.removePrefix("Bearer ")
fun HttpRequest.form(): Map<String, String> = body!!.decodeToString().split("&").associate {
    val (k, v) = it.split("=", limit = 2)
    java.net.URLDecoder.decode(k, "UTF-8") to java.net.URLDecoder.decode(v, "UTF-8")
}
