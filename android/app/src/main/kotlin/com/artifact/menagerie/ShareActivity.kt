package com.artifact.menagerie

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import com.artifact.menagerie.ui.MenagerieTheme
import com.artifact.menagerie.ui.ShareSheet

/** The share target: a sheet over the sharing app that resolves, picks, and saves. */
class ShareActivity : ComponentActivity() {
    private val model: ShareViewModel by viewModels()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        val input = intent.shareInput()
        if (input == null) {
            finish()
            return
        }
        model.start(input)
        setContent {
            MenagerieTheme {
                ShareSheet(
                    model = model,
                    onDismiss = { finish() },
                    onOpenEntity = { id -> view(Menagerie.entityUrl(id)) },
                    onOpenApp = { startActivity(Intent(this, MainActivity::class.java)); finish() },
                )
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        intent.shareInput()?.let { model.restart(it) } ?: finish()
    }

    private fun view(url: String) {
        startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
        finish()
    }
}
