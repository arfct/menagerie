package com.artifact.menagerie.core

import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import java.text.NumberFormat
import java.util.Locale

// One view of a thing gathered from its sources (plans/55): the best
// description, every rating side by side on its own scale, and the facts its
// data holds, each part saying which source it came from. Sources disagree;
// the view never averages them, it picks by kind and names the pick. A port
// of worker/app/lib/sources.ts; the two must agree.

data class About(val text: String, val site: String, val url: String)

data class Rating(
    val site: String,
    val url: String,
    val rating: Double,
    val count: Long?,
    /** The source's own top score: IMDb rates out of 10, the rest out of 5. */
    val scale: Int,
)

data class Fact(
    val label: String,
    val value: String,
    val href: String? = null,
    /** The source the fact came from, when it isn't the thing's own data. */
    val site: String? = null,
)

data class Sources(val about: About?, val ratings: List<Rating>, val facts: List<Fact>) {
    /** Nothing past the sources' titles: the view draws nothing. */
    val isEmpty: Boolean get() = about == null && ratings.isEmpty() && facts.isEmpty()
}

/** Which source's words describe a thing best, first to last. Maps gives a category and an address, not a description. */
private val ABOUT_ORDER = listOf("wikipedia", "google-kg", "openlibrary", "web", "yelp", "imdb")

/** Where a link's description ranks for "About", lowest first, as its source says (plans/56), or by the older fixed order; null when it never describes the thing. */
private fun aboutRank(a: Anchor): Int? = a.aboutRank ?: ABOUT_ORDER.indexOf(a.kind).takeIf { it >= 0 }?.times(10)

/** The top of a link's rating scale, as its source says; for an older answer, 10 for IMDb and 5 for the rest. */
fun ratingScale(a: Anchor): Int = a.ratingScale ?: if (a.kind == "imdb") 10 else 5

/** The site as a card names it: its own name, unless that is just its domain. */
fun siteOf(a: Anchor): String {
    val name = a.siteName
    return if (!name.isNullOrEmpty() && name.lowercase() != a.domain) name else a.domain
}

private fun humanize(s: String): String {
    val t = s.replace('_', ' ').trim()
    return if (t.isEmpty()) t else t.substring(0, 1).uppercase() + t.substring(1)
}

private fun bodyOf(body: String?): JsonObject {
    if (body.isNullOrEmpty()) return JsonObject(emptyMap())
    return runCatching { MenagerieJson.parseToJsonElement(body) as? JsonObject }.getOrNull() ?: JsonObject(emptyMap())
}

/** A JSON string value, and only a string (a number or an object is not one). */
private fun JsonObject.string(key: String): String? = (this[key] as? JsonPrimitive)?.takeIf { it.isString }?.contentOrNull

private fun addressOf(body: JsonObject): String? {
    val a = body["address"]
    if (a is JsonPrimitive) return if (a.isString) a.content.trim().ifEmpty { null } else null
    if (a is JsonObject) {
        val parts = listOf("streetAddress", "addressLocality", "addressRegion", "postalCode", "addressCountry")
            .mapNotNull { a.string(it) }
            .filter { it.isNotBlank() }
        return if (parts.isEmpty()) null else parts.joinToString(", ")
    }
    return null
}

private fun hostOf(url: String): String = url.toHttpUrlOrNull()?.host?.removePrefix("www.") ?: url

private val HTTP = Regex("^https?://")
private val DIGIT = Regex("\\d")
private val NOT_DIAL = Regex("[^+\\d]")

fun aggregateSources(subtype: String?, body: String?, anchors: List<Anchor>): Sources {
    val data = bodyOf(body)
    // A description says something only past a line: IMDb's "2h 22m | R" and Maps' "Bakery · 210 Vermont Rte 100" don't.
    // A link no known source recognizes is shown, marked, but never speaks for the thing (plans/56).
    val anchors = anchors.filter { it.canonical }
    val pick = anchors
        .filter { (it.description?.length ?: 0) >= 40 && aboutRank(it) != null }
        .sortedBy { aboutRank(it)!! }
        .firstOrNull()
    val about = pick?.let { About(it.description!!, siteOf(it), it.url) }

    val ratings = anchors.filter { it.rating != null }.map {
        Rating(siteOf(it), it.url, it.rating!!, it.ratingCount, ratingScale(it))
    }

    val facts = mutableListOf<Fact>()
    val maps = anchors.firstOrNull { it.kind == "google-maps" }
    if (subtype == "Place" || maps != null) {
        // Google's category reads as people say it ("Coffee shop"); the thing's own type is the fallback.
        val head = maps?.description?.split(" · ")?.first()?.trim()
        val type = data.string("additionalType")
        when {
            !head.isNullOrEmpty() && !DIGIT.containsMatchIn(head) -> facts += Fact("Category", head, site = siteOf(maps))
            type != null -> facts += Fact("Category", humanize(type))
        }
        addressOf(data)?.let { facts += Fact("Address", it, href = maps?.url) }
    }
    data.string("telephone")?.takeIf { it.isNotBlank() }?.let { phone ->
        facts += Fact("Phone", phone.trim(), href = "tel:" + phone.replace(NOT_DIAL, ""))
    }
    data.string("url")?.takeIf { HTTP.containsMatchIn(it) && subtype != "WebPage" }?.let { url ->
        facts += Fact("Website", hostOf(url), href = url)
    }
    anchors.firstOrNull { it.kind == "imdb" && !it.description.isNullOrEmpty() && it.description.length < 40 }?.let { imdb ->
        facts += Fact("Runtime", imdb.description!!, site = siteOf(imdb))
    }
    return Sources(about, ratings, facts)
}

/** How a card draws its picture: at its own ratio held between portrait (4:5) and the link shape (1.91:1), cropped past either (a tall one from the top), a grid whole. */
enum class CardFit { Crop, CropTop, Whole }

data class CardShape(val ratio: Float, val fit: CardFit)

fun cardShape(a: Anchor): CardShape {
    val w = a.imageWidth
    val h = a.imageHeight
    val known = w != null && h != null && w > 0 && h > 0
    if (a.imageGrid != null) return CardShape(if (known) w!!.toFloat() / h!! else 1f, CardFit.Whole)
    val r = if (known) w!!.toFloat() / h!! else null
    if (r == null) return CardShape(1.91f, CardFit.Crop)
    val c = Math.round(r.coerceIn(0.8f, 1.91f) * 1000) / 1000f
    return CardShape(c, if (c < 1f) CardFit.CropTop else CardFit.Crop)
}

/** A rating on its own scale: "9.3/10" for IMDb, "4.7★" for the rest. */
fun stars(rating: Double, scale: Int): String =
    String.format(Locale.US, "%.1f", rating) + if (scale == 10) "/10" else "★"

/** A card's site line: the site, then its rating and count where it gives one. */
fun siteLine(a: Anchor, locale: Locale = Locale.getDefault()): String {
    val rating = a.rating?.let { r ->
        stars(r, ratingScale(a)) + (a.ratingCount?.takeIf { it > 0 }?.let { " (${NumberFormat.getIntegerInstance(locale).format(it)})" } ?: "")
    }
    return listOfNotNull(siteOf(a), rating).joinToString(" · ")
}
