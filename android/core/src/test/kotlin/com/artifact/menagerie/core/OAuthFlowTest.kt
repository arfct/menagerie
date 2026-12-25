package com.artifact.menagerie.core

import java.net.URI
import java.net.URLDecoder
import java.security.SecureRandom
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotEquals
import kotlin.test.assertTrue

class OAuthFlowTest {
    private fun flow(transport: Transport = FakeTransport { HttpResponse(500, "") }) =
        OAuthFlow(transport, random = SecureRandom(), clock = { 1_000_000L })

    @Test
    fun `S256 challenge matches the RFC 7636 vector`() {
        assertEquals(
            "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
            OAuthFlow.challenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"),
        )
    }

    @Test
    fun `verifier is 43 unreserved characters and fresh each time`() {
        val a = flow().begin()
        val b = flow().begin()
        assertEquals(43, a.verifier.length)
        assertTrue(a.verifier.all { it.isLetterOrDigit() || it == '-' || it == '_' })
        assertNotEquals(a.verifier, b.verifier)
        assertNotEquals(a.state, b.state)
    }

    @Test
    fun `authorize URL carries the client id, App Link redirect, scopes, resource, and challenge`() {
        val auth = flow().begin()
        val uri = URI(auth.url)
        assertEquals("https", uri.scheme)
        assertEquals("menagerie.fyi", uri.host)
        assertEquals("/oauth/authorize", uri.path)
        val q = uri.rawQuery.split("&").associate {
            val (k, v) = it.split("=", limit = 2)
            k to URLDecoder.decode(v, "UTF-8")
        }
        assertEquals("https://menagerie.fyi/clients/android.json", q["client_id"])
        assertEquals("https://menagerie.fyi/oauth/app", q["redirect_uri"])
        assertEquals("code", q["response_type"])
        assertEquals("read write:collections write:social share", q["scope"])
        assertEquals("https://menagerie.fyi/mcp", q["resource"])
        assertEquals("S256", q["code_challenge_method"])
        assertEquals(OAuthFlow.challenge(auth.verifier), q["code_challenge"])
        assertEquals(auth.state, q["state"])
    }

    @Test
    fun `exchange posts the form fields and reads the tokens`() {
        val transport = FakeTransport { HttpResponse(200, Fixtures.read("token.json")) }
        val tokens = flow(transport).exchange("the-code", "the-verifier")
        val form = transport.requests.single().form()
        assertEquals("/oauth/token", transport.requests.single().path())
        assertEquals("application/x-www-form-urlencoded", transport.requests.single().contentType)
        assertEquals("authorization_code", form["grant_type"])
        assertEquals("the-code", form["code"])
        assertEquals("the-verifier", form["code_verifier"])
        assertEquals("https://menagerie.fyi/clients/android.json", form["client_id"])
        assertEquals("https://menagerie.fyi/oauth/app", form["redirect_uri"])
        assertEquals(Tokens("at_fresh", "rt_fresh", 1_000_000L + 86_400_000L), tokens)
    }

    @Test
    fun `refresh sends the refresh grant and surfaces the server's error`() {
        val transport = FakeTransport { HttpResponse(400, """{"error":"invalid_grant","error_description":"Refresh token expired or revoked"}""") }
        val error = runCatching { flow(transport).refresh("rt_old") }.exceptionOrNull()
        assertTrue(error is OAuthException)
        assertEquals("Refresh token expired or revoked", error.message)
        assertEquals("refresh_token", transport.requests.single().form()["grant_type"])
        assertEquals("rt_old", transport.requests.single().form()["refresh_token"])
    }
}
