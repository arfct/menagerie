package com.artifact.menagerie

import android.app.Application
import android.net.Uri
import android.provider.OpenableColumns
import android.util.Base64
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.artifact.menagerie.core.ApiException
import com.artifact.menagerie.core.Candidate
import com.artifact.menagerie.core.CollectionSummary
import com.artifact.menagerie.core.EntityInput
import com.artifact.menagerie.core.NotSignedInException
import com.artifact.menagerie.core.ResolveHint
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

sealed interface ShareState {
    data object Loading : ShareState
    data object SignedOut : ShareState
    data class Choose(
        val candidates: List<Candidate>,
        val selected: Int,
        val targets: List<CollectionSummary>,
        val target: CollectionSummary,
        val saving: Boolean = false,
        /** True when the candidates are close enough that the person should pick. */
        val showList: Boolean,
        /** True for a batch of photos, which go in together. */
        val addAll: Boolean,
    ) : ShareState
    data class Saved(val title: String?, val entityId: String?, val target: CollectionSummary, val alreadyThere: Boolean) : ShareState
    data class Failed(val message: String) : ShareState
}

/** The share sheet's steps, as the web Add flow does them: resolve, pick, add. */
class ShareViewModel(application: Application) : AndroidViewModel(application) {
    private val api get() = Menagerie.api(getApplication())
    private val _state = MutableStateFlow<ShareState>(ShareState.Loading)
    val state: StateFlow<ShareState> = _state

    private var started = false

    fun start(input: ShareInput) {
        if (started) return
        started = true
        run(input)
    }

    /** A second share while the sheet is up replaces the first. */
    fun restart(input: ShareInput) {
        _state.value = ShareState.Loading
        run(input)
    }

    private fun run(input: ShareInput) {
        viewModelScope.launch(Dispatchers.IO) {
            _state.value = try {
                val candidates = when (input) {
                    is ShareInput.Text -> resolveText(input.text)
                    is ShareInput.Images -> input.uris.map { imageCandidate(it) }
                }
                if (candidates.isEmpty()) {
                    ShareState.Failed(getApplication<Application>().getString(R.string.nothing_to_save))
                } else {
                    val saved = api.saved()
                    val others = api.collections().filter { it.writable && it.id != saved.id }
                    ShareState.Choose(
                        candidates, 0, listOf(saved) + others, saved,
                        showList = input is ShareInput.Text && !clear(candidates),
                        addAll = input is ShareInput.Images,
                    )
                }
            } catch (e: NotSignedInException) {
                ShareState.SignedOut
            } catch (e: Exception) {
                ShareState.Failed(e.message ?: e.javaClass.simpleName)
            }
        }
    }

    fun select(index: Int) = _state.update { s -> if (s is ShareState.Choose) s.copy(selected = index) else s }

    fun target(collection: CollectionSummary) = _state.update { s -> if (s is ShareState.Choose) s.copy(target = collection) else s }

    fun save() {
        val choose = _state.value as? ShareState.Choose ?: return
        if (choose.saving) return
        _state.value = choose.copy(saving = true)
        viewModelScope.launch(Dispatchers.IO) {
            _state.value = try {
                val chosen = if (choose.addAll) choose.candidates else listOf(choose.candidates[choose.selected])
                val result = api.addItems(choose.target.id, chosen.map { it.toItemInput() })
                val first = result.added.firstOrNull()
                ShareState.Saved(
                    title = first?.entity?.title ?: chosen.first().title,
                    entityId = first?.entity?.id ?: result.skipped.firstOrNull() ?: chosen.first().entityId,
                    target = choose.target,
                    alreadyThere = first == null && result.skipped.isNotEmpty(),
                )
            } catch (e: NotSignedInException) {
                ShareState.SignedOut
            } catch (e: ApiException) {
                ShareState.Failed(e.message ?: "Request failed")
            } catch (e: Exception) {
                ShareState.Failed(e.message ?: e.javaClass.simpleName)
            }
        }
    }

    private fun resolveText(text: String): List<Candidate> {
        val isUrl = URL_PATTERN.matches(text)
        val found = api.resolve(if (isUrl) ResolveHint(url = text) else ResolveHint(text = text))
        if (found.isNotEmpty()) return found
        // Nothing recognised: a URL saves as a link, anything else as a note.
        return if (isUrl) {
            val title = text.replace(Regex("^https?://(www\\.)?"), "").take(80)
            listOf(Candidate("text/uri-list", 1.0, title, "Saved as a link", entityInput = EntityInput("text/uri-list", body = text, title = title, aliases = listOf(text))))
        } else {
            val title = text.lineSequence().first().take(80)
            listOf(Candidate("text/markdown", 1.0, title, "Note", entityInput = EntityInput("text/markdown", body = text, title = title)))
        }
    }

    private fun imageCandidate(uri: Uri): Candidate {
        val resolver = getApplication<Application>().contentResolver
        val mediaType = resolver.getType(uri)?.takeIf { it.startsWith("image/") } ?: "image/jpeg"
        val name = resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
            if (c.moveToFirst()) c.getString(0) else null
        } ?: uri.lastPathSegment ?: "Photo"
        val bytes = resolver.openInputStream(uri)?.use { it.readBytes() } ?: throw IllegalStateException("Could not read $name")
        if (bytes.size > MAX_IMAGE_BYTES) throw IllegalStateException(getApplication<Application>().getString(R.string.image_too_large, name))
        val title = name.substringBeforeLast('.')
        return Candidate(mediaType, 1.0, title, "Photo", entityInput = EntityInput(mediaType, bytesBase64 = Base64.encodeToString(bytes, Base64.NO_WRAP), title = title))
    }

    private companion object {
        val URL_PATTERN = Regex("^https?://\\S+$")
        const val MAX_IMAGE_BYTES = 20 * 1024 * 1024

        /** The web Add flow's rule: one candidate, or a confident first with a clear gap, needs no list. */
        fun clear(c: List<Candidate>): Boolean =
            c.size == 1 || (c[0].confidence >= 0.9 && (c.getOrNull(1)?.confidence ?: 0.0) < c[0].confidence - 0.1)
    }
}
