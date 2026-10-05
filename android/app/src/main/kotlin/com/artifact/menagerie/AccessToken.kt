package com.artifact.menagerie

import com.artifact.menagerie.core.OAuthException
import com.artifact.menagerie.core.OAuthFlow
import com.artifact.menagerie.core.TokenStore

/** The access token the share page exchanges for a session, refreshed first when it has expired. */
object AccessToken {
    // A token about to expire would be refused by the time the page sends it.
    private const val MARGIN_MILLIS = 60_000L

    fun current(store: TokenStore, oauth: OAuthFlow, now: Long = System.currentTimeMillis()): String? {
        val tokens = store.load() ?: return null
        if (tokens.expiresAtMillis - MARGIN_MILLIS > now) return tokens.access
        return try {
            oauth.refresh(tokens.refresh).also(store::save).access
        } catch (e: OAuthException) {
            // Refused: the sign-in is over, and the page will ask for a new one.
            store.clear()
            null
        } catch (e: Exception) {
            // Offline or the like: let the page's own request fail and say so.
            tokens.access
        }
    }
}
