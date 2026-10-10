package com.artifact.menagerie.ui

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

/** The brand's green (brand/menagerie-icon.svg), with the site's paper and mint, on Material's names. */
object Brand {
    val green = Color(0xFF1F5A3F)
    val paper = Color(0xFFECEEE4)
    val mint = Color(0xFF8FD2A8)
}

private val light = lightColorScheme(
    primary = Brand.green,
    onPrimary = Brand.paper,
    primaryContainer = Brand.mint,
    onPrimaryContainer = Brand.green,
    background = Color.White,
    onBackground = Color(0xFF1A1A1A),
    surface = Color.White,
    onSurface = Color(0xFF1A1A1A),
    surfaceVariant = Brand.paper,
    onSurfaceVariant = Color(0xFF5C6660),
)

private val dark = darkColorScheme(
    primary = Brand.mint,
    onPrimary = Brand.green,
    primaryContainer = Brand.green,
    onPrimaryContainer = Brand.paper,
    background = Color(0xFF111412),
    onBackground = Brand.paper,
    surface = Color(0xFF1A1E1B),
    onSurface = Brand.paper,
    surfaceVariant = Color(0xFF26302A),
    onSurfaceVariant = Color(0xFFA9B5AD),
)

@Composable
fun MenagerieTheme(content: @Composable () -> Unit) {
    MaterialTheme(colorScheme = if (isSystemInDarkTheme()) dark else light, content = content)
}
