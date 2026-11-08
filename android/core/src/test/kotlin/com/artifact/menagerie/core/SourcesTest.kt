package com.artifact.menagerie.core

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue
import java.util.Locale

// The gathered view (plans/55), against the same cases as
// worker/tests/link-previews.test.ts, plus the edges sources.ts decides.
class SourcesTest {
    private val wiki = "https://en.wikipedia.org/wiki/Hardy_Coffee"
    private val site = "https://hardycoffee.example/"
    private val extract = "Hardy Coffee is a coffee roaster in Omaha, Nebraska."

    private fun placeBody(extra: String = "") =
        """{"@context":"https://schema.org","@type":"Place","name":"Hardy Coffee Co.","address":"1031 Jones St, Omaha, NE 68102, USA","additionalType":"coffee_shop"$extra}"""

    private fun a(
        kind: String = "web", url: String = "https://x.example/", domain: String = "x.example", siteName: String? = null,
        description: String? = null, rating: Double? = null, ratingCount: Long? = null,
        imageWidth: Int? = null, imageHeight: Int? = null, imageGrid: ImageGrid? = null,
    ) = Anchor(
        url = url, kind = kind, domain = domain, siteName = siteName, description = description, rating = rating, ratingCount = ratingCount,
        imageUrl = "https://x.example/i.jpg", imageWidth = imageWidth, imageHeight = imageHeight, imageGrid = imageGrid, readAt = "2026-11-02T00:00:00Z",
    )

    private val maps = a("google-maps", "https://maps.google.com/?cid=1", "maps.google.com", "Google Maps", "Coffee shop · 1031 Jones St", 4.7, 812)

    @Test
    fun `gathers the sources into one view that says where each part came from`() {
        val got = aggregateSources(
            "Place",
            placeBody(""","telephone":"+1 402-934-7450","url":"$site""""),
            listOf(
                maps,
                a("yelp", "https://www.yelp.com/biz/hardy", "yelp.com", "Yelp", "Specialties: espresso.", 4.5, 120),
                a("wikipedia", wiki, "en.wikipedia.org", "Wikipedia", extract),
                a("web", site, "hardycoffee.example", "Hardy Coffee", "A small batch roaster and bakery."),
            ),
        )
        assertEquals(About(extract, "Wikipedia", wiki), got.about)
        assertEquals(
            listOf(listOf("Google Maps", 4.7, 812L, 5), listOf("Yelp", 4.5, 120L, 5)),
            got.ratings.map { listOf(it.site, it.rating, it.count, it.scale) },
        )
        assertEquals(
            listOf(
                Fact("Category", "Coffee shop", site = "Google Maps"),
                Fact("Address", "1031 Jones St, Omaha, NE 68102, USA", href = "https://maps.google.com/?cid=1"),
                Fact("Phone", "+1 402-934-7450", href = "tel:+14029347450"),
                Fact("Website", "hardycoffee.example", href = site),
            ),
            got.facts,
        )
    }

    @Test
    fun `about takes the first long description in source order, not anchor order`() {
        val long = "x".repeat(40)
        val got = aggregateSources(null, null, listOf(
            a("imdb", description = "IMDb $long"),
            a("yelp", siteName = "Yelp", description = "Yelp $long"),
            a("google-kg", url = "https://www.google.com/search?kgmid=/m/1", domain = "google.com", siteName = "Google", description = "KG $long"),
            a("wikipedia", siteName = "Wikipedia", description = "too short"),
        ))
        assertEquals("Google", got.about?.site)
        // Maps never describes, however long its line.
        assertNull(aggregateSources(null, null, listOf(maps.copy(description = "Coffee shop · " + long))).about)
        // Exactly 40 counts; 39 doesn't.
        assertEquals("y".repeat(40), aggregateSources(null, null, listOf(a(description = "y".repeat(40)))).about?.text)
        assertNull(aggregateSources(null, null, listOf(a(description = "y".repeat(39)))).about)
    }

    @Test
    fun `ratings keep each source's scale and are never averaged`() {
        val got = aggregateSources(null, null, listOf(
            a("imdb", "https://www.imdb.com/title/tt0111161/", "imdb.com", "IMDb", "2h 22m | R", 9.3, null),
            a("google-kg", siteName = "Google", rating = 4.8, ratingCount = 0),
            a("web"),
        ))
        assertEquals(listOf(10, 5), got.ratings.map { it.scale })
        assertEquals(listOf(9.3, 4.8), got.ratings.map { it.rating })
        assertEquals(listOf(null, 0L), got.ratings.map { it.count })
        // IMDb's short line is the runtime, credited.
        assertEquals(listOf(Fact("Runtime", "2h 22m | R", site = "IMDb")), got.facts)
    }

    @Test
    fun `a place without Maps falls back to its own type, and an address object joins its parts`() {
        val body = """{"@type":"Place","additionalType":"ice_cream_shop","address":{"streetAddress":"210 Vermont Rte 100","addressLocality":"Weston","addressRegion":" ","postalCode":5161,"addressCountry":"US"}}"""
        assertEquals(
            listOf(Fact("Category", "Ice cream shop"), Fact("Address", "210 Vermont Rte 100, Weston, US")),
            aggregateSources("Place", body, emptyList()).facts,
        )
        // A Maps line that starts with an address names no category.
        val got = aggregateSources(null, null, listOf(maps.copy(description = "210 Vermont Rte 100")))
        assertTrue(got.facts.none { it.label == "Category" })
    }

    @Test
    fun `a web page's url is itself, not its website, and bad bodies say nothing`() {
        assertTrue(aggregateSources("WebPage", """{"url":"https://www.example.com/a"}""", emptyList()).isEmpty)
        assertEquals(
            listOf(Fact("Website", "example.com", href = "https://www.example.com/a")),
            aggregateSources("Recipe", """{"url":"https://www.example.com/a"}""", emptyList()).facts,
        )
        assertTrue(aggregateSources("Recipe", """{"url":"ftp://example.com"}""", emptyList()).isEmpty)
        assertTrue(aggregateSources("Recipe", "not json", emptyList()).isEmpty)
        assertTrue(aggregateSources("Recipe", "[1,2]", emptyList()).isEmpty)
        assertTrue(aggregateSources("Recipe", """{"telephone":"  "}""", emptyList()).isEmpty)
    }

    @Test
    fun `a site is named by its own name unless that is its domain`() {
        assertEquals("Yelp", siteOf(a(siteName = "Yelp", domain = "yelp.com")))
        assertEquals("yelp.com", siteOf(a(siteName = "Yelp.com", domain = "yelp.com")))
        assertEquals("x.example", siteOf(a(siteName = "")))
    }

    @Test
    fun `cards take their picture's ratio within bounds`() {
        assertEquals(CardShape(1.91f, CardFit.Crop), cardShape(a()))
        assertEquals(CardShape(1.91f, CardFit.Crop), cardShape(a(imageWidth = 2000, imageHeight = 500)))
        assertEquals(CardShape(1.2f, CardFit.Crop), cardShape(a(imageWidth = 1200, imageHeight = 1000)))
        assertEquals(CardShape(1f, CardFit.Crop), cardShape(a(imageWidth = 1000, imageHeight = 1000)))
        assertEquals(CardShape(0.95f, CardFit.CropTop), cardShape(a(imageWidth = 950, imageHeight = 1000)))
        assertEquals(CardShape(0.8f, CardFit.CropTop), cardShape(a(imageWidth = 600, imageHeight = 900)))
        assertEquals(CardShape(1f, CardFit.Whole), cardShape(a(imageGrid = ImageGrid(2, 2))))
        assertEquals(CardShape(2f, CardFit.Whole), cardShape(a(imageWidth = 800, imageHeight = 400, imageGrid = ImageGrid(2, 2))))
    }

    @Test
    fun `a card's site line carries its rating on its own scale`() {
        assertEquals("Google Maps · 4.7★ (812)", siteLine(maps, Locale.US))
        assertEquals("IMDb · 9.3/10 (2,950,000)", siteLine(a("imdb", siteName = "IMDb", rating = 9.3, ratingCount = 2_950_000), Locale.US))
        assertEquals("x.example", siteLine(a()))
    }

    @Test
    fun `the anchors read decodes, syncing and all`() {
        val read = MenagerieJson.decodeFromString(AnchorsRead.serializer(), Fixtures.read("anchors.json"))
        assertTrue(read.syncing)
        assertEquals(listOf("google-maps", "wikipedia", "web"), read.anchors.map { it.kind })
        assertEquals(ImageGrid(2, 2), read.anchors[0].imageGrid)
        assertEquals(812L, read.anchors[0].ratingCount)
        assertTrue(read.anchors[2].removable)
    }
}
