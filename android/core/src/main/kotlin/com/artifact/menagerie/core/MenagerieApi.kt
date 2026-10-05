package com.artifact.menagerie.core

import kotlinx.serialization.KSerializer

/** Thrown when there is no token, or the refresh was refused; the UI sends the person to sign in. */
class NotSignedInException : Exception("Not signed in")

class ApiException(val status: Int, message: String) : Exception(message)

/**
 * The calls the share sheet and the home screen make, with a bearer token
 * from the store. A 401 refreshes once and retries; a second 401, or a
 * refused refresh, clears the store and surfaces as [NotSignedInException].
 */
class MenagerieApi(
    private val transport: Transport,
    private val tokens: TokenStore,
    private val oauth: OAuthFlow,
    private val origin: String = OAuthFlow.DEFAULT_ORIGIN,
) {
    fun me(): Person = get("/api/me", Person.serializer())

    fun saved(): CollectionSummary = get("/api/me/saved?limit=0", CollectionSummary.serializer())

    fun collections(): List<CollectionSummary> = get("/api/collections", CollectionPage.serializer()).items

    fun resolve(hint: ResolveHint, type: String = "application/ld+json"): List<Candidate> =
        post("/api/entities/resolve", ResolveRequest(type, hint), ResolveRequest.serializer(), ResolveResponse.serializer()).candidates

    fun addItems(collectionId: String, items: List<ItemInput>): AddItemsResponse =
        post("/api/collections/$collectionId/items", AddItemsRequest(items), AddItemsRequest.serializer(), AddItemsResponse.serializer())

    fun signOut() {
        tokens.load()?.let { runCatching { oauth.revoke(it.refresh) } }
        tokens.clear()
    }

    private fun <T> get(path: String, out: KSerializer<T>): T =
        send(HttpRequest("GET", origin + path, mapOf("Accept" to "application/json")), out)

    private fun <I, O> post(path: String, body: I, inSer: KSerializer<I>, out: KSerializer<O>): O = send(
        HttpRequest(
            "POST", origin + path, mapOf("Accept" to "application/json"),
            MenagerieJson.encodeToString(inSer, body).toByteArray(Charsets.UTF_8), "application/json",
        ),
        out,
    )

    private fun <T> send(request: HttpRequest, out: KSerializer<T>): T {
        val current = tokens.load() ?: throw NotSignedInException()
        var response = transport.send(request.withBearer(current.access))
        if (response.status == 401) {
            val fresh = refreshOrSignOut(current)
            response = transport.send(request.withBearer(fresh.access))
            if (response.status == 401) {
                tokens.clear()
                throw NotSignedInException()
            }
        }
        if (!response.ok) throw ApiException(response.status, errorText(response))
        return MenagerieJson.decodeFromString(out, response.body)
    }

    private fun refreshOrSignOut(current: Tokens): Tokens {
        val fresh = try {
            oauth.refresh(current.refresh)
        } catch (e: OAuthException) {
            tokens.clear()
            throw NotSignedInException()
        }
        tokens.save(fresh)
        return fresh
    }

    private fun HttpRequest.withBearer(token: String) = copy(headers = headers + ("Authorization" to "Bearer $token"))

    private fun errorText(response: HttpResponse): String = runCatching {
        MenagerieJson.decodeFromString(ApiError.serializer(), response.body).text
    }.getOrDefault("Request failed (${response.status})")
}
