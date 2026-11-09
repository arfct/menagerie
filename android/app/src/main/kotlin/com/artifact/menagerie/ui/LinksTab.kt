package com.artifact.menagerie.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.staggeredgrid.LazyVerticalStaggeredGrid
import androidx.compose.foundation.lazy.staggeredgrid.StaggeredGridCells
import androidx.compose.foundation.lazy.staggeredgrid.StaggeredGridItemSpan
import androidx.compose.foundation.lazy.staggeredgrid.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.IconButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.artifact.menagerie.ItemState
import com.artifact.menagerie.R
import com.artifact.menagerie.core.Anchor
import com.artifact.menagerie.core.CardFit
import com.artifact.menagerie.core.Sources
import com.artifact.menagerie.core.aggregateSources
import com.artifact.menagerie.core.cardShape
import com.artifact.menagerie.core.siteLine
import com.artifact.menagerie.core.siteOf
import com.artifact.menagerie.core.stars
import java.text.NumberFormat

/** Messages' link preview colors, as the web's `.link-preview` uses them. */
private data class LinkColors(val card: Color, val secondary: Color, val imageBg: Color, val text: Color)

@Composable
private fun linkColors() = if (isSystemInDarkTheme()) {
    LinkColors(Color(0xFF262628), Color(0xFF98989F), Color(0xFF3A3A3C), Color.White)
} else {
    LinkColors(Color(0xFFE9E9EB), Color(0xFF6E6E73), Color(0xFFD1D1D6), Color.Black)
}

/** The Links tab: the view gathered from every source, each link as a card, and a way to add one. */
@Composable
fun LinksTab(state: ItemState, onOpen: (String) -> Unit, onAdd: (String) -> Unit, onRemove: (String) -> Unit) {
    val entity = state.entity ?: return
    val sources = remember(entity.subtype, entity.body, state.anchors) { aggregateSources(entity.subtype, entity.body, state.anchors) }
    val full = StaggeredGridItemSpan.FullLine
    LazyVerticalStaggeredGrid(
        columns = StaggeredGridCells.Adaptive(260.dp),
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalItemSpacing = 12.dp,
    ) {
        if (!sources.isEmpty) item(key = "gathered", span = full) { Gathered(sources, onOpen) }
        items(state.anchors, key = { it.url }) { a ->
            LinkCard(a, onOpen, onRemove = if (a.removable) ({ onRemove(a.url) }) else null, busy = state.busy)
        }
        if (state.syncing) item(key = "syncing", span = full) {
            Text(stringResource(R.string.reading_links), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        item(key = "add", span = full) { AddLink(state, onAdd) }
    }
}

/** The view gathered from the sources, each part naming where it came from. */
@Composable
private fun Gathered(s: Sources, onOpen: (String) -> Unit) {
    val muted = MaterialTheme.colorScheme.onSurfaceVariant
    Column(Modifier.widthIn(max = 720.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        s.about?.let { about ->
            var open by rememberSaveable { mutableStateOf(false) }
            // Five lines until tapped; the credit opens the source.
            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(
                    about.text,
                    style = MaterialTheme.typography.bodyLarge,
                    maxLines = if (open) Int.MAX_VALUE else 5,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.clickable(enabled = !open) { open = true },
                )
                Text("— ${about.site}", style = MaterialTheme.typography.bodySmall, color = muted, modifier = Modifier.clickable { onOpen(about.url) })
            }
        }
        if (s.ratings.isNotEmpty()) {
            val count = NumberFormat.getIntegerInstance()
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                s.ratings.forEach { r ->
                    Column(
                        Modifier.clip(RoundedCornerShape(12.dp)).background(MaterialTheme.colorScheme.surfaceVariant)
                            .clickable { onOpen(r.url) }.padding(horizontal = 12.dp, vertical = 8.dp),
                    ) {
                        Text(stars(r.rating, r.scale), style = MaterialTheme.typography.titleMedium)
                        Text(
                            r.site + (r.count?.takeIf { it > 0 }?.let { " · " + count.format(it) } ?: ""),
                            style = MaterialTheme.typography.labelMedium, color = muted,
                        )
                    }
                }
            }
        }
        if (s.facts.isNotEmpty()) {
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                s.facts.forEach { f ->
                    Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                        Text(f.label, style = MaterialTheme.typography.labelMedium, color = muted, modifier = Modifier.width(72.dp).padding(top = 2.dp))
                        val link = MaterialTheme.colorScheme.onSurface
                        Text(
                            buildAnnotatedString {
                                if (f.href != null) withStyle(SpanStyle(color = link, textDecoration = androidx.compose.ui.text.style.TextDecoration.Underline)) { append(f.value) } else append(f.value)
                                f.site?.let { withStyle(SpanStyle(color = muted, fontSize = 11.sp)) { append(" · $it") } }
                            },
                            style = MaterialTheme.typography.bodyMedium,
                            modifier = Modifier.weight(1f).link(f.href, onOpen),
                        )
                    }
                }
            }
        }
    }
}

/** One link as Messages shows it: the picture across the top at the link's shape, then a band with the title and the site with its icon. */
@Composable
private fun LinkCard(a: Anchor, onOpen: (String) -> Unit, onRemove: (() -> Unit)?, busy: Boolean) {
    val c = linkColors()
    var broken by remember(a.imageUrl) { mutableStateOf(false) }
    var noIcon by remember(a.faviconUrl) { mutableStateOf(false) }
    val picture = a.imageUrl != null && !broken
    val shape = cardShape(a)
    Box {
        Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp)).background(c.card).clickable { onOpen(a.url) }) {
            if (picture) {
                Box(Modifier.fillMaxWidth().aspectRatio(shape.ratio).background(c.imageBg)) {
                    RemoteImage(
                        a.imageUrl!!,
                        Modifier.fillMaxSize(),
                        contentScale = if (shape.fit == CardFit.Whole) ContentScale.Fit else ContentScale.Crop,
                        alignment = if (shape.fit == CardFit.CropTop) Alignment.TopCenter else Alignment.Center,
                        onError = { broken = true },
                    )
                }
            }
            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f).padding(start = 12.dp, end = 12.dp, top = 9.dp, bottom = 10.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text(a.title ?: siteOf(a), color = c.text, fontSize = 15.sp, lineHeight = 19.sp, fontWeight = FontWeight.SemiBold, maxLines = 2, overflow = TextOverflow.Ellipsis)
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        val icon = a.faviconUrl
                        if (icon != null && !noIcon) {
                            RemoteImage(icon, Modifier.size(16.dp).clip(RoundedCornerShape(3.dp)), contentScale = ContentScale.Fit, onError = { noIcon = true })
                        }
                        Text(siteLine(a), color = c.secondary, fontSize = 13.sp, lineHeight = 17.sp, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false))
                        if (!a.canonical) {
                            // No known source recognizes the link yet (plans/56).
                            Text(
                                stringResource(R.string.link_unrecognized), color = c.secondary, fontSize = 11.sp, lineHeight = 16.sp, maxLines = 1,
                                modifier = Modifier.border(1.dp, c.secondary, RoundedCornerShape(4.dp)).padding(horizontal = 5.dp),
                            )
                        }
                    }
                }
                if (!picture) {
                    Box(Modifier.padding(end = 10.dp).size(36.dp).clip(RoundedCornerShape(8.dp)).background(c.imageBg), contentAlignment = Alignment.Center) {
                        Icon(painterResource(R.drawable.ic_link), contentDescription = null, tint = c.secondary, modifier = Modifier.size(18.dp))
                    }
                }
            }
        }
        if (onRemove != null) {
            IconButton(
                onClick = onRemove,
                enabled = !busy,
                modifier = Modifier.align(Alignment.TopEnd).padding(6.dp).size(32.dp),
                colors = IconButtonDefaults.iconButtonColors(containerColor = MaterialTheme.colorScheme.surface.copy(alpha = 0.85f)),
            ) { Icon(painterResource(R.drawable.ic_close), contentDescription = stringResource(R.string.remove_link), modifier = Modifier.size(18.dp)) }
        }
    }
}

/** "Add a link", then a field for a link from a known source. */
@Composable
private fun AddLink(state: ItemState, onAdd: (String) -> Unit) {
    var adding by rememberSaveable { mutableStateOf(false) }
    var url by rememberSaveable { mutableStateOf("") }
    LaunchedEffect(state.added) { if (state.added > 0) { adding = false; url = "" } }
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        if (adding) {
            Row(Modifier.widthIn(max = 640.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(
                    value = url, onValueChange = { url = it }, singleLine = true, modifier = Modifier.weight(1f),
                    placeholder = { Text(stringResource(R.string.add_link_hint), maxLines = 1, overflow = TextOverflow.Ellipsis) },
                )
                FilledTonalButton(onClick = { onAdd(url) }, enabled = !state.busy && url.isNotBlank()) {
                    Text(stringResource(if (state.busy) R.string.adding else R.string.add))
                }
                TextButton(onClick = { adding = false }) { Text(stringResource(R.string.cancel)) }
            }
        } else {
            TextButton(onClick = { adding = true }) {
                Icon(painterResource(R.drawable.ic_link), contentDescription = null, modifier = Modifier.size(18.dp))
                Text(stringResource(R.string.add_link), modifier = Modifier.padding(start = 8.dp))
            }
        }
        state.linkError?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error) }
    }
}
