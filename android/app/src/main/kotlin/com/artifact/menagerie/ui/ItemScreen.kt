package com.artifact.menagerie.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Badge
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.PrimaryTabRow
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Tab
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.artifact.menagerie.ItemViewModel
import com.artifact.menagerie.R
import com.artifact.menagerie.core.EntityDetail

/** The item view: the thing on **Details**, the pages it comes from on **Links** (plans/55). */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ItemScreen(model: ItemViewModel, onBack: () -> Unit, onOpen: (String) -> Unit, onOpenSite: () -> Unit, onSignIn: () -> Unit) {
    val state by model.state.collectAsState()
    var tab by rememberSaveable { mutableIntStateOf(0) }
    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text(state.entity?.title.orEmpty(), maxLines = 1, overflow = TextOverflow.Ellipsis) },
                navigationIcon = {
                    IconButton(onClick = onBack) { Icon(painterResource(R.drawable.ic_arrow_back), contentDescription = stringResource(R.string.back)) }
                },
            )
        },
    ) { padding ->
        Column(Modifier.fillMaxSize().padding(padding)) {
            val entity = state.entity
            when {
                state.signedOut -> Centered {
                    Text(stringResource(R.string.not_signed_in_item), style = MaterialTheme.typography.bodyLarge)
                    Spacer(Modifier.height(16.dp))
                    Button(onClick = onSignIn) { Text(stringResource(R.string.sign_in)) }
                }
                state.error != null -> Centered { Text(state.error.orEmpty(), color = MaterialTheme.colorScheme.error) }
                entity == null -> Centered { CircularProgressIndicator() }
                else -> {
                    // The app is always signed in, so the tabs always show (the web shows them to a viewer signed in or with links to show).
                    PrimaryTabRow(selectedTabIndex = tab) {
                        Tab(selected = tab == 0, onClick = { tab = 0 }, text = { Text(stringResource(R.string.tab_details)) })
                        Tab(selected = tab == 1, onClick = { tab = 1 }, text = {
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                Text(stringResource(R.string.tab_links))
                                if (state.anchors.isNotEmpty()) Badge(containerColor = MaterialTheme.colorScheme.surfaceVariant, contentColor = MaterialTheme.colorScheme.onSurfaceVariant) { Text("${state.anchors.size}") }
                            }
                        })
                    }
                    if (tab == 1) {
                        LinksTab(state = state, onOpen = onOpen, onAdd = model::addLink, onRemove = model::removeLink)
                    } else {
                        Details(entity, onOpenSite)
                    }
                }
            }
        }
    }
}

@Composable
private fun Centered(content: @Composable () -> Unit) {
    Column(Modifier.fillMaxSize().padding(24.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) { content() }
}

/** The thing itself: its picture, its name and type, and the way to the full page on the web. */
@Composable
private fun Details(e: EntityDetail, onOpenSite: () -> Unit) {
    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        e.previewUrl?.let { url ->
            val w = e.previewWidth
            val h = e.previewHeight
            val ratio = if (w != null && h != null && w > 0 && h > 0) (w.toFloat() / h).coerceIn(0.5f, 2.5f) else 1f
            Box(
                Modifier.widthIn(max = 480.dp).fillMaxWidth().aspectRatio(ratio).clip(RoundedCornerShape(16.dp))
                    .background(MaterialTheme.colorScheme.surfaceVariant),
            ) { RemoteImage(url, Modifier.fillMaxSize()) }
        }
        Text(e.title ?: e.subtype ?: e.mediaType, style = MaterialTheme.typography.headlineSmall)
        Text(e.subtype ?: e.mediaType, style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.onSurfaceVariant)
        OutlinedButton(onClick = onOpenSite) { Text(stringResource(R.string.open_on_site)) }
    }
}

/** A clickable that draws nothing extra: links in the gathered view. */
internal fun Modifier.link(url: String?, onOpen: (String) -> Unit): Modifier = if (url == null) this else clickable { onOpen(url) }
