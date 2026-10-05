package com.artifact.menagerie.core

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

class ModelsTest {
    @Test
    fun `resolve response decodes candidates with and without an entity id`() {
        val r = MenagerieJson.decodeFromString(ResolveResponse.serializer(), Fixtures.read("resolve.json"))
        assertEquals(2, r.candidates.size)
        val top = r.candidates[0]
        assertEquals("application/ld+json", top.mediaType)
        assertEquals(0.95, top.confidence)
        assertEquals("Roberta's", top.title)
        assertEquals("261 Moore St, Brooklyn", top.subtitle)
        assertNull(top.entityId)
        assertEquals("Restaurant", top.entityInput?.subtype)
        assertEquals(ItemInput(entity = top.entityInput), top.toItemInput())
        assertEquals(ItemInput(entityId = "01J8ZK5Y3V9N2R6QF1W4T7XABC"), r.candidates[1].toItemInput())
    }

    @Test
    fun `add-items request encodes only the field that is set`() {
        val json = MenagerieJson.encodeToString(
            AddItemsRequest.serializer(),
            AddItemsRequest(listOf(ItemInput(entity = EntityInput("text/uri-list", body = "https://x.test", title = "x.test")))),
        )
        assertEquals("""{"items":[{"entity":{"media_type":"text/uri-list","body":"https://x.test","title":"x.test"}}]}""", json)
    }

    @Test
    fun `add-items response decodes added and skipped`() {
        val r = MenagerieJson.decodeFromString(AddItemsResponse.serializer(), Fixtures.read("add-items.json"))
        assertEquals("01J8ZK9P2M4D7Q1S6V8X0YZDEF", r.added.single().entity.id)
        assertEquals("Roberta's", r.added.single().entity.title)
        assertEquals(listOf("01J8ZK5Y3V9N2R6QF1W4T7XABC"), r.skipped)
    }

    @Test
    fun `collections page keeps the role so the chooser can filter`() {
        val page = MenagerieJson.decodeFromString(CollectionPage.serializer(), Fixtures.read("collections.json"))
        assertEquals(listOf("Pizza", "Weekend"), page.items.filter { it.writable }.map { it.title })
    }

    @Test
    fun `saved and me decode from the full responses`() {
        val saved = MenagerieJson.decodeFromString(CollectionSummary.serializer(), Fixtures.read("saved.json"))
        assertEquals("01J8ZKSAVEDSAVEDSAVEDSAVED", saved.id)
        assertTrue(saved.writable)
        val me = MenagerieJson.decodeFromString(Person.serializer(), Fixtures.read("me.json"))
        assertEquals("nj", me.handle)
    }
}
