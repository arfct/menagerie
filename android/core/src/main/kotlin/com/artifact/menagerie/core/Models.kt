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

/** A thing as `GET /entities/{id}` answers it: what the item view shows, and the body the gathered view reads facts from. */
@Serializable
data class EntityDetail(
    val id: String,
    @SerialName("media_type") val mediaType: String,
    val subtype: String? = null,
    val title: String? = null,
    val body: String? = null,
    @SerialName("preview_url") val previewUrl: String? = null,
    @SerialName("preview_width") val previewWidth: Int? = null,
    @SerialName("preview_height") val previewHeight: Int? = null,
    val anchors: List<Anchor> = emptyList(),
)

/** A link that defines a thing and supplies its data (plans/50), with what its link preview said when last read. */
@Serializable
data class Anchor(
    val url: String,
    val kind: String,
    val domain: String,
    @SerialName("site_name") val siteName: String? = null,
    val title: String? = null,
    val description: String? = null,
    @SerialName("image_url") val imageUrl: String? = null,
    @SerialName("image_width") val imageWidth: Int? = null,
    @SerialName("image_height") val imageHeight: Int? = null,
    @SerialName("image_grid") val imageGrid: ImageGrid? = null,
    val rating: Double? = null,
    @SerialName("rating_count") val ratingCount: Long? = null,
    @SerialName("read_at") val readAt: String? = null,
    val removable: Boolean = false,
    /** The site's icon at 64 px (Google's favicon service). */
    @SerialName("favicon_url") val faviconUrl: String? = null,
    /** False for a link no known source recognizes yet (plans/56): shown marked, never read for the thing's facts. */
    val canonical: Boolean = true,
    /** The top of the source's rating scale; null from an older answer. */
    @SerialName("rating_scale") val ratingScale: Int? = null,
    /** Where the source's description ranks for "About", lowest first; null when it never does, or from an older answer. */
    @SerialName("about_rank") val aboutRank: Int? = null,
)

/** A picture that is a matrix of other pictures (Google's 2x2 composite). */
@Serializable
data class ImageGrid(val rows: Int, val cols: Int)

/** `GET /entities/{id}/anchors`: `syncing` while some links are still being read for the first time (plans/55). */
@Serializable
data class AnchorsRead(val anchors: List<Anchor> = emptyList(), val syncing: Boolean = false)

@Serializable
data class AnchorRequest(val url: String)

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
