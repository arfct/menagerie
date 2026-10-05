package com.artifact.menagerie

import android.content.Context
import com.artifact.menagerie.core.MenagerieApi
import com.artifact.menagerie.core.OAuthFlow
import com.artifact.menagerie.core.OkHttpTransport

/** The process-wide client, token store, and OAuth flow, built once per process. */
object Menagerie {
    const val ORIGIN = OAuthFlow.DEFAULT_ORIGIN

    private val transport by lazy { OkHttpTransport() }
    val oauth by lazy { OAuthFlow(transport, ORIGIN) }

    @Volatile private var store: SecureTokenStore? = null
    @Volatile private var client: MenagerieApi? = null

    fun tokens(context: Context): SecureTokenStore =
        store ?: synchronized(this) { store ?: SecureTokenStore(context.applicationContext).also { store = it } }

    fun api(context: Context): MenagerieApi =
        client ?: synchronized(this) { client ?: MenagerieApi(transport, tokens(context), oauth, ORIGIN).also { client = it } }

    fun entityUrl(id: String) = "$ORIGIN/e/$id"
}
