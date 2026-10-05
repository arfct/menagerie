package com.artifact.menagerie

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import androidx.browser.customtabs.CustomTabsIntent
import com.artifact.menagerie.ui.HomeScreen
import com.artifact.menagerie.ui.MenagerieTheme

/**
 * Sign-in and a door to the website. Consent runs in a Custom Tab; the App
 * Link https://menagerie.fyi/oauth/app brings the code back here through
 * onNewIntent, because the activity is singleTask.
 */
class MainActivity : ComponentActivity() {
    private val model: HomeViewModel by viewModels()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        handle(intent)
        setContent {
            MenagerieTheme {
                HomeScreen(
                    model = model,
                    onSignIn = { open(model.beginSignIn()) },
                    onOpenSite = { open("${Menagerie.ORIGIN}/") },
                )
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handle(intent)
    }

    private fun handle(intent: Intent) {
        if (intent.action != Intent.ACTION_VIEW) return
        val data = intent.data ?: return
        if (data.host != "menagerie.fyi" || data.path?.startsWith("/oauth/app") != true) return
        model.completeSignIn(
            code = data.getQueryParameter("code"),
            state = data.getQueryParameter("state"),
            error = data.getQueryParameter("error_description") ?: data.getQueryParameter("error"),
        )
    }

    private fun open(url: String) {
        CustomTabsIntent.Builder().setShowTitle(true).build().launchUrl(this, Uri.parse(url))
    }
}
