package com.artifact.menagerie.core

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertNull

class MenagerieApiTest {
    private val stale = Tokens("at_stale", "rt_stale", 0L)

    private fun api(store: TokenStore, transport: Transport): MenagerieApi =
        MenagerieApi(transport, store, OAuthFlow(transport, clock = { 0L }))

    @Test
    fun `a 401 refreshes once, saves the rotated tokens, and retries with the new bearer`() {
        val store = MemoryTokenStore(stale)
        val transport = FakeTransport { req ->
            when {
                req.path() == "/oauth/token" -> HttpResponse(200, Fixtures.read("token.json"))
                req.bearer() == "at_stale" -> HttpResponse(401, """{"error":"unauthorized"}""")
                req.bearer() == "at_fresh" -> HttpResponse(200, Fixtures.read("me.json"))
                else -> HttpResponse(500, "")
            }
        }
        val me = api(store, transport).me()
        assertEquals("nj", me.handle)
        assertEquals(listOf("/api/me", "/oauth/token", "/api/me"), transport.requests.map { it.path() })
        assertEquals("rt_stale", transport.requests[1].form()["refresh_token"])
        assertEquals(Tokens("at_fresh", "rt_fresh", 86_400_000L), store.load())
    }

    @Test
    fun `a refused refresh clears the store and reports not signed in`() {
        val store = MemoryTokenStore(stale)
        val transport = FakeTransport { req ->
            if (req.path() == "/oauth/token") HttpResponse(400, """{"error":"invalid_grant"}""") else HttpResponse(401, "")
        }
        assertFailsWith<NotSignedInException> { api(store, transport).saved() }
        assertNull(store.load())
        assertEquals(listOf("/api/me/saved?limit=0", "/oauth/token"), transport.requests.map { it.path() })
    }

    @Test
    fun `no token means no request`() {
        val transport = FakeTransport { HttpResponse(200, "{}") }
        assertFailsWith<NotSignedInException> { api(MemoryTokenStore(), transport).collections() }
        assertEquals(0, transport.requests.size)
    }

    @Test
    fun `resolve and add-items post the documented bodies`() {
        val transport = FakeTransport { req ->
            when (req.path()) {
                "/api/entities/resolve" -> HttpResponse(200, Fixtures.read("resolve.json"))
                "/api/collections/01J8ZKSAVEDSAVEDSAVEDSAVED/items" -> HttpResponse(200, Fixtures.read("add-items.json"))
                else -> HttpResponse(404, "")
            }
        }
        val api = api(MemoryTokenStore(Tokens("at", "rt", Long.MAX_VALUE)), transport)
        val candidates = api.resolve(ResolveHint(url = "https://www.robertaspizza.com/"))
        assertEquals(
            """{"type":"application/ld+json","hint":{"url":"https://www.robertaspizza.com/"}}""",
            transport.requests[0].body!!.decodeToString(),
        )
        val added = api.addItems("01J8ZKSAVEDSAVEDSAVEDSAVED", listOf(candidates[0].toItemInput()))
        assertEquals("application/json", transport.requests[1].contentType)
        assertEquals("Bearer at", transport.requests[1].headers["Authorization"])
        assertEquals("01J8ZK9P2M4D7Q1S6V8X0YZDEF", added.added.single().entity.id)
    }

    @Test
    fun `the Links tab reads anchors and takes one off by its url`() {
        val transport = FakeTransport { req ->
            when (req.method to req.path()) {
                "GET" to "/api/entities/01J8ZK9P2M4D7Q1S6V8X0YZDEF/anchors" -> HttpResponse(200, Fixtures.read("anchors.json"))
                "DELETE" to "/api/entities/01J8ZK9P2M4D7Q1S6V8X0YZDEF/anchors?url=https%3A%2F%2Fhardycoffee.example%2F" -> HttpResponse(200, """{"ok":true}""")
                else -> HttpResponse(404, "")
            }
        }
        val api = api(MemoryTokenStore(Tokens("at", "rt", Long.MAX_VALUE)), transport)
        assertEquals(3, api.anchors("01J8ZK9P2M4D7Q1S6V8X0YZDEF").anchors.size)
        api.removeAnchor("01J8ZK9P2M4D7Q1S6V8X0YZDEF", "https://hardycoffee.example/")
        assertEquals(listOf("GET", "DELETE"), transport.requests.map { it.method })
    }

    @Test
    fun `a non-401 failure carries the server's message`() {
        val transport = FakeTransport { HttpResponse(403, """{"error":"forbidden","message":"You cannot add to this collection"}""") }
        val error = assertFailsWith<ApiException> {
            api(MemoryTokenStore(Tokens("at", "rt", Long.MAX_VALUE)), transport).addItems("x", listOf(ItemInput(entityId = "y")))
        }
        assertEquals(403, error.status)
        assertEquals("You cannot add to this collection", error.message)
    }
}
