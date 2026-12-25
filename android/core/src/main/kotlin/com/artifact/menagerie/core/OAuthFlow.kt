package com.artifact.menagerie.core

import java.net.URLEncoder
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.Base64

class OAuthException(message: String) : Exception(message)

/**
 * The Android client's half of OAuth 2.1 against the Worker: PKCE S256, the
 * App Link redirect, code exchange, and refresh with rotation. The client
 * id is the metadata document the Worker serves (worker/src/oauth/firstparty.ts).
 */
class OAuthFlow(
    private val transport: Transport,
    private val origin: String = DEFAULT_ORIGIN,
    private val random: SecureRandom = SecureRandom(),
    private val clock: () -> Long = System::currentTimeMillis,
) {
    val clientId = "$origin/clients/android.json"
    val redirectUri = "$origin/oauth/app"
    val resource = "$origin/mcp"
    val scope = "read write:collections write:social share"

    /** What the app must hold until the App Link brings the code back. */
    data class Authorization(val url: String, val verifier: String, val state: String)

    fun begin(): Authorization {
        val verifier = randomToken()
        val state = randomToken()
        val params = linkedMapOf(
            "client_id" to clientId,
            "redirect_uri" to redirectUri,
            "response_type" to "code",
            "scope" to scope,
            "resource" to resource,
            "code_challenge" to challenge(verifier),
            "code_challenge_method" to "S256",
            "state" to state,
        )
        return Authorization("$origin/oauth/authorize?${formEncode(params)}", verifier, state)
    }

    fun exchange(code: String, verifier: String): Tokens = token(
        mapOf(
            "grant_type" to "authorization_code",
            "client_id" to clientId,
            "code" to code,
            "code_verifier" to verifier,
            "redirect_uri" to redirectUri,
            "resource" to resource,
        ),
    )

    fun refresh(refreshToken: String): Tokens = token(
        mapOf(
            "grant_type" to "refresh_token",
            "client_id" to clientId,
            "refresh_token" to refreshToken,
        ),
    )

    /** RFC 7009: the refresh token and the access token issued with it. */
    fun revoke(refreshToken: String) {
        transport.send(form("$origin/oauth/revoke", mapOf("token" to refreshToken, "client_id" to clientId)))
    }

    private fun token(fields: Map<String, String>): Tokens {
        val response = transport.send(form("$origin/oauth/token", fields))
        if (!response.ok) throw OAuthException(errorText(response.body))
        val issued = MenagerieJson.decodeFromString(TokenResponse.serializer(), response.body)
        return Tokens(issued.accessToken, issued.refreshToken, clock() + issued.expiresIn * 1000)
    }

    private fun form(url: String, fields: Map<String, String>) = HttpRequest(
        method = "POST",
        url = url,
        headers = mapOf("Accept" to "application/json"),
        body = formEncode(fields).toByteArray(Charsets.UTF_8),
        contentType = "application/x-www-form-urlencoded",
    )

    private fun randomToken(): String {
        val bytes = ByteArray(32)
        random.nextBytes(bytes)
        return base64Url(bytes)
    }

    companion object {
        const val DEFAULT_ORIGIN = "https://menagerie.fyi"

        /** RFC 7636 S256: base64url(sha256(verifier)) without padding. */
        fun challenge(verifier: String): String =
            base64Url(MessageDigest.getInstance("SHA-256").digest(verifier.toByteArray(Charsets.US_ASCII)))

        private fun base64Url(bytes: ByteArray): String = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes)

        fun formEncode(fields: Map<String, String>): String =
            fields.entries.joinToString("&") { (k, v) -> "${URLEncoder.encode(k, "UTF-8")}=${URLEncoder.encode(v, "UTF-8")}" }

        private fun errorText(body: String): String = runCatching {
            MenagerieJson.decodeFromString(ApiError.serializer(), body).text
        }.getOrDefault("Sign-in failed")
    }
}
