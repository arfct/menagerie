package com.artifact.menagerie

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.artifact.menagerie.core.Anchor
import com.artifact.menagerie.core.EntityDetail
import com.artifact.menagerie.core.MenagerieApi
import com.artifact.menagerie.core.NotSignedInException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

data class ItemState(
    val entity: EntityDetail? = null,
    /** The thing's links: the ones `GET /entities/{id}` kept until the Links read answers. */
    val anchors: List<Anchor> = emptyList(),
    /** Links still being read for the first time; the list reads again every few seconds. */
    val syncing: Boolean = false,
    val loading: Boolean = true,
    val error: String? = null,
    val signedOut: Boolean = false,
    val busy: Boolean = false,
    val linkError: String? = null,
    /** Bumped when a link is added, so the field closes. */
    val added: Int = 0,
)

/**
 * The item view (plans/55): the thing, and its links read on their own, the
 * way the web's Links tab reads them. A read that answers `syncing` is read
 * again every [POLL_MS], four reads at most.
 */
class ItemViewModel(application: Application) : AndroidViewModel(application) {
    private val _state = MutableStateFlow(ItemState())
    val state: StateFlow<ItemState> = _state
    private var api: MenagerieApi? = null
    private var id: String? = null
    private var polling: Job? = null

    fun open(api: MenagerieApi, id: String) {
        if (this.id == id) return
        this.api = api
        this.id = id
        _state.value = ItemState()
        viewModelScope.launch {
            try {
                val entity = io { api.entity(id) }
                _state.update { it.copy(entity = entity, anchors = entity.anchors, loading = false) }
                readAnchors()
            } catch (e: NotSignedInException) {
                _state.update { it.copy(loading = false, signedOut = true) }
            } catch (e: Exception) {
                _state.update { it.copy(loading = false, error = e.message ?: "Could not load this thing") }
            }
        }
    }

    /** Reads the links, then again while they are syncing, [MAX_READS] reads in all. */
    private fun readAnchors() {
        val api = api ?: return
        val id = id ?: return
        polling?.cancel()
        polling = viewModelScope.launch {
            for (n in 1..MAX_READS) {
                val read = runCatching { io { api.anchors(id) } }.getOrNull() ?: break
                _state.update { it.copy(anchors = read.anchors, syncing = read.syncing) }
                if (!read.syncing || n == MAX_READS) break
                delay(POLL_MS)
            }
        }
    }

    fun addLink(url: String) = write { api, id ->
        api.addAnchor(id, url.trim())
        _state.update { it.copy(added = it.added + 1) }
    }

    fun removeLink(url: String) = write { api, id -> api.removeAnchor(id, url) }

    private fun write(block: suspend (MenagerieApi, String) -> Unit) {
        val api = api ?: return
        val id = id ?: return
        _state.update { it.copy(busy = true, linkError = null) }
        viewModelScope.launch {
            try {
                io { block(api, id) }
                val read = io { api.anchors(id) }
                _state.update { it.copy(anchors = read.anchors, syncing = read.syncing, busy = false) }
            } catch (e: Exception) {
                _state.update { it.copy(busy = false, linkError = e.message ?: "Could not change its links") }
            }
        }
    }

    private suspend fun <T> io(block: suspend () -> T): T = withContext(Dispatchers.IO) { block() }

    companion object {
        const val POLL_MS = 4_000L
        const val MAX_READS = 4
    }
}
