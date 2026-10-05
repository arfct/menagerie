package com.artifact.menagerie.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.artifact.menagerie.R
import com.artifact.menagerie.ShareState
import com.artifact.menagerie.ShareViewModel
import com.artifact.menagerie.core.Candidate
import com.artifact.menagerie.core.CollectionSummary

@Composable
fun ShareSheet(model: ShareViewModel, onDismiss: () -> Unit, onOpenEntity: (String) -> Unit, onOpenApp: () -> Unit) {
    val state by model.state.collectAsState()
    val none = remember { MutableInteractionSource() }
    Box(
        modifier = Modifier.fillMaxSize().background(Color.Black.copy(alpha = 0.4f))
            .clickable(interactionSource = none, indication = null, onClick = onDismiss),
        contentAlignment = Alignment.BottomCenter,
    ) {
        Surface(
            shape = RoundedCornerShape(topStart = 24.dp, topEnd = 24.dp),
            color = MaterialTheme.colorScheme.surface,
            modifier = Modifier.fillMaxWidth().clickable(interactionSource = none, indication = null) {},
        ) {
            Column(modifier = Modifier.padding(horizontal = 20.dp, vertical = 20.dp).navigationBarsPadding()) {
                when (val s = state) {
                    ShareState.Loading -> Progress(stringResource(R.string.finding))
                    ShareState.SignedOut -> SignedOut(onOpenApp, onDismiss)
                    is ShareState.Choose -> Choose(s, model, onDismiss)
                    is ShareState.Saved -> Saved(s, onOpenEntity, onDismiss)
                    is ShareState.Failed -> Failed(s.message, onDismiss)
                }
            }
        }
    }
}

@Composable
private fun Progress(label: String) {
    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(vertical = 12.dp)) {
        CircularProgressIndicator(modifier = Modifier.size(20.dp), strokeWidth = 2.dp)
        Spacer(Modifier.width(16.dp))
        Text(label, style = MaterialTheme.typography.bodyLarge)
    }
}

@Composable
private fun SignedOut(onOpenApp: () -> Unit, onDismiss: () -> Unit) {
    Text(stringResource(R.string.share_sign_in_first), style = MaterialTheme.typography.bodyLarge)
    Spacer(Modifier.height(16.dp))
    Button(onClick = onOpenApp, modifier = Modifier.fillMaxWidth()) { Text(stringResource(R.string.open_menagerie)) }
    TextButton(onClick = onDismiss, modifier = Modifier.fillMaxWidth()) { Text(stringResource(R.string.cancel)) }
}

@Composable
private fun Choose(s: ShareState.Choose, model: ShareViewModel, onDismiss: () -> Unit) {
    if (s.showList) {
        Text(stringResource(R.string.choose_what_to_add), style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Spacer(Modifier.height(4.dp))
        s.candidates.forEachIndexed { i, c ->
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier.fillMaxWidth().clickable { model.select(i) }.padding(vertical = 4.dp),
            ) {
                RadioButton(selected = i == s.selected, onClick = { model.select(i) })
                CandidateText(c, Modifier.weight(1f))
            }
        }
    } else if (s.addAll && s.candidates.size > 1) {
        Text(stringResource(R.string.photos_count, s.candidates.size), style = MaterialTheme.typography.titleMedium)
        Text(s.candidates.joinToString { it.title.orEmpty() }, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 2, overflow = TextOverflow.Ellipsis)
    } else {
        CandidateText(s.candidates[s.selected], Modifier.fillMaxWidth())
    }
    Spacer(Modifier.height(16.dp))
    TargetPicker(s.targets, s.target, enabled = !s.saving) { model.target(it) }
    Spacer(Modifier.height(16.dp))
    Button(onClick = { model.save() }, enabled = !s.saving, modifier = Modifier.fillMaxWidth()) {
        Text(stringResource(if (s.saving) R.string.saving else R.string.save))
    }
    TextButton(onClick = onDismiss, enabled = !s.saving, modifier = Modifier.fillMaxWidth()) { Text(stringResource(R.string.cancel)) }
}

@Composable
private fun CandidateText(c: Candidate, modifier: Modifier) {
    Column(modifier) {
        Text(c.title ?: typeLabel(c), style = MaterialTheme.typography.titleMedium, maxLines = 2, overflow = TextOverflow.Ellipsis)
        Text(
            listOfNotNull(typeLabel(c), c.subtitle).joinToString(" · "),
            style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant,
            maxLines = 1, overflow = TextOverflow.Ellipsis,
        )
    }
}

@Composable
private fun TargetPicker(targets: List<CollectionSummary>, target: CollectionSummary, enabled: Boolean, onPick: (CollectionSummary) -> Unit) {
    var open by remember { mutableStateOf(false) }
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween, modifier = Modifier.fillMaxWidth()) {
        Text(stringResource(R.string.add_to), style = MaterialTheme.typography.bodyLarge)
        Box {
            OutlinedButton(onClick = { open = true }, enabled = enabled && targets.size > 1) { Text(target.title, maxLines = 1, overflow = TextOverflow.Ellipsis) }
            DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
                targets.forEach { t ->
                    DropdownMenuItem(text = { Text(t.title) }, onClick = { onPick(t); open = false })
                }
            }
        }
    }
}

@Composable
private fun Saved(s: ShareState.Saved, onOpenEntity: (String) -> Unit, onDismiss: () -> Unit) {
    Text(
        if (s.alreadyThere) stringResource(R.string.already_there, s.target.title) else stringResource(R.string.saved),
        style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.primary,
    )
    s.title?.let { Text(it, style = MaterialTheme.typography.titleMedium, maxLines = 2, overflow = TextOverflow.Ellipsis) }
    Spacer(Modifier.height(16.dp))
    s.entityId?.let { id ->
        Button(onClick = { onOpenEntity(id) }, modifier = Modifier.fillMaxWidth()) { Text(stringResource(R.string.open_in_menagerie)) }
    }
    TextButton(onClick = onDismiss, modifier = Modifier.fillMaxWidth()) { Text(stringResource(R.string.done)) }
}

@Composable
private fun Failed(message: String, onDismiss: () -> Unit) {
    Text(message, style = MaterialTheme.typography.bodyLarge, color = MaterialTheme.colorScheme.error)
    Spacer(Modifier.height(16.dp))
    TextButton(onClick = onDismiss, modifier = Modifier.fillMaxWidth()) { Text(stringResource(R.string.done)) }
}

/** A short word for the type, as the website labels it. */
@Composable
private fun typeLabel(c: Candidate): String = when {
    c.mediaType == "text/uri-list" -> stringResource(R.string.link)
    c.mediaType == "text/markdown" -> stringResource(R.string.note)
    c.mediaType.startsWith("image/") -> stringResource(R.string.photo)
    c.mediaType == "application/ld+json" -> c.entityInput?.subtype ?: "Thing"
    else -> c.mediaType.substringAfter('/')
}
