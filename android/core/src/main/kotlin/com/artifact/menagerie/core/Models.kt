package com.artifact.menagerie.core

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

/** The JSON the app sends and reads; the field names are the API's. */
val MenagerieJson = Json {
    ignoreUnknownKeys = true
    explicitNulls = false
    encodeDefaults = false
}

@Serializable
data class ResolveRequest(val type: String, val hint: ResolveHint)

@Serializable
data class ResolveHint(val url: String? = null, val text: String? = null)

@Serializable
data class ResolveResponse(val candidates: List<Candidate>)

@Serializable
data class Candidate(
    @SerialName("media_type") val mediaType: String,
    val confidence: Double,
    val title: String? = null,
    val subtitle: String? = null,
    @SerialName("entity_id") val entityId: String? = null,
    @SerialName("entity_input") val entityInput: EntityInput? = null,
) {
    /** What add-items needs: the existing entity when there is one, else the input. */
    fun toItemInput(): ItemInput =
        if (entityId != null) ItemInput(entityId = entityId) else ItemInput(entity = entityInput)
}

@Serializable
data class EntityInput(
    @SerialName("media_type") val mediaType: String,
    val subtype: String? = null,
    val body: String? = null,
    @SerialName("bytes_base64") val bytesBase64: String? = null,
    val title: String? = null,
    val aliases: List<String>? = null,
)

@Serializable
data class ItemInput(
    @SerialName("entity_id") val entityId: String? = null,
    val entity: EntityInput? = null,
)

@Serializable
data class AddItemsRequest(val items: List<ItemInput>)

@Serializable
data class AddItemsResponse(
    val added: List<Item> = emptyList(),
    val skipped: List<String> = emptyList(),
)

@Serializable
data class Item(val id: String, val entity: Entity)

@Serializable
data class Entity(
    val id: String,
    @SerialName("media_type") val mediaType: String,
    val title: String? = null,
    val subtype: String? = null,
)

@Serializable
data class Person(
    val id: String,
    val handle: String,
    @SerialName("display_name") val displayName: String,
    val avatar: String? = null,
)

/** A collection as the list and Saved endpoints describe it; items are not read. */
@Serializable
data class CollectionSummary(
    val id: String,
    val title: String,
    val role: String,
    @SerialName("item_count") val itemCount: Int = 0,
) {
    val writable: Boolean get() = role == "admin" || role == "edit"
}

@Serializable
data class CollectionPage(val items: List<CollectionSummary>, val next: String? = null)

@Serializable
data class TokenResponse(
    @SerialName("access_token") val accessToken: String,
    @SerialName("refresh_token") val refreshToken: String,
    @SerialName("expires_in") val expiresIn: Long,
    val scope: String? = null,
)

@Serializable
data class ApiError(val error: String? = null, val message: String? = null, @SerialName("error_description") val description: String? = null) {
    val text: String get() = message ?: description ?: error ?: "Request failed"
}
