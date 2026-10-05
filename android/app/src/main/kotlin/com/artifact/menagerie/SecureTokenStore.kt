package com.artifact.menagerie

import android.content.Context
import android.content.SharedPreferences
import androidx.core.content.edit
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import com.artifact.menagerie.core.OAuthFlow
import com.artifact.menagerie.core.TokenStore
import com.artifact.menagerie.core.Tokens

/**
 * Tokens, and the PKCE verifier that waits for the App Link return, in
 * EncryptedSharedPreferences (plans/14). The share activity reads the same
 * file, so one sign-in serves both entry points.
 */
class SecureTokenStore(context: Context) : TokenStore {
    @Suppress("DEPRECATION")
    private val prefs: SharedPreferences = EncryptedSharedPreferences.create(
        context,
        "menagerie.tokens",
        MasterKey.Builder(context).setKeyScheme(MasterKey.KeyScheme.AES256_GCM).build(),
        EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
        EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM,
    )

    override fun load(): Tokens? {
        val access = prefs.getString(ACCESS, null) ?: return null
        val refresh = prefs.getString(REFRESH, null) ?: return null
        return Tokens(access, refresh, prefs.getLong(EXPIRES, 0L))
    }

    override fun save(tokens: Tokens) = prefs.edit {
        putString(ACCESS, tokens.access)
        putString(REFRESH, tokens.refresh)
        putLong(EXPIRES, tokens.expiresAtMillis)
    }

    override fun clear() = prefs.edit { remove(ACCESS); remove(REFRESH); remove(EXPIRES) }

    fun savePending(auth: OAuthFlow.Authorization) = prefs.edit {
        putString(VERIFIER, auth.verifier)
        putString(STATE, auth.state)
    }

    /** The verifier for the given state, consumed on read; null when it is not the one we started. */
    fun takePending(state: String?): String? {
        val verifier = prefs.getString(VERIFIER, null)
        val expected = prefs.getString(STATE, null)
        prefs.edit { remove(VERIFIER); remove(STATE) }
        return verifier?.takeIf { expected != null && expected == state }
    }

    private companion object {
        const val ACCESS = "access"
        const val REFRESH = "refresh"
        const val EXPIRES = "expires_at"
        const val VERIFIER = "pending_verifier"
        const val STATE = "pending_state"
    }
}
