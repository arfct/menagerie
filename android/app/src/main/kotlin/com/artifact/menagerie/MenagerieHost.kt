package com.artifact.menagerie

import android.webkit.JavascriptInterface
import com.artifact.menagerie.core.MenagerieJson
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

/** What the page sends through `window.MenagerieHost.post` (plans/16). */
sealed interface HostMessage {
    data object Ready : HostMessage
    data object SignIn : HostMessage
    data object Done : HostMessage
    data class Open(val url: String) : HostMessage
    data object Cancel : HostMessage
    data class Error(val message: String) : HostMessage

    companion object {
        fun parse(json: String): HostMessage? = runCatching {
            val message = MenagerieJson.parseToJsonElement(json).jsonObject
            fun field(name: String) = message[name]?.jsonPrimitive?.contentOrNull
            when (field("type")) {
                "ready" -> Ready
                "signin" -> SignIn
                "done" -> Done
                "open" -> field("url")?.let(::Open)
                "cancel" -> Cancel
                "error" -> Error(field("message") ?: "Something went wrong")
                else -> null
            }
        }.getOrNull()
    }
}

/** The page's channel to the host. WebView calls [post] on its own thread, not the main one. */
class MenagerieHost(private val onMessage: (HostMessage) -> Unit) {
    @JavascriptInterface
    fun post(json: String) {
        HostMessage.parse(json)?.let(onMessage)
    }
}
