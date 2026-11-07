package com.artifact.menagerie

import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import androidx.browser.customtabs.CustomTabsIntent
import com.artifact.menagerie.core.MemoryTokenStore
import com.artifact.menagerie.core.MenagerieApi
import com.artifact.menagerie.core.OAuthFlow
import com.artifact.menagerie.core.OkHttpTransport
import com.artifact.menagerie.core.Tokens
import com.artifact.menagerie.ui.ItemScreen
import com.artifact.menagerie.ui.MenagerieTheme

/**
 * One thing, with **Details** and **Links** tabs (plans/55). Opened with
 * `menagerie://e/{id}` or an [EXTRA_ID]. The app has no list of its own yet,
 * so this is the native item view the lists will open.
 *
 * Debug builds also take `origin` and `token` extras, to read a local dev
 * server with a personal access token instead of the signed-in account.
 */
class ItemActivity : ComponentActivity() {
    private val model: ItemViewModel by viewModels()
    private var origin = Menagerie.ORIGIN

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        val id = idOf(intent)
        if (id == null) {
            finish()
            return
        }
        model.open(apiFor(intent), id)
        setContent {
            MenagerieTheme {
                ItemScreen(
                    model = model,
                    onBack = { finish() },
                    onOpen = ::view,
                    onOpenSite = { open("$origin/e/$id") },
                    onSignIn = { startActivity(Intent(this, MainActivity::class.java)); finish() },
                )
            }
        }
    }

    private fun idOf(intent: Intent): String? =
        intent.getStringExtra(EXTRA_ID) ?: intent.data?.takeIf { it.scheme == "menagerie" && it.host == "e" }?.lastPathSegment

    private fun apiFor(intent: Intent): MenagerieApi {
        val debuggable = applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0
        val devOrigin = intent.getStringExtra("origin")
        val devToken = intent.getStringExtra("token")
        if (!debuggable || devOrigin == null || devToken == null) return Menagerie.api(this)
        origin = devOrigin
        val transport = OkHttpTransport()
        return MenagerieApi(transport, MemoryTokenStore(Tokens(devToken, "", Long.MAX_VALUE)), OAuthFlow(transport, devOrigin), devOrigin)
    }

    /** A source's page: its own app when one claims the link (Maps, IMDb), the browser otherwise. */
    private fun view(url: String) {
        try {
            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)).addCategory(Intent.CATEGORY_BROWSABLE))
        } catch (e: ActivityNotFoundException) {
            if (url.startsWith("http")) open(url)
        }
    }

    private fun open(url: String) {
        CustomTabsIntent.Builder().setShowTitle(true).build().launchUrl(this, Uri.parse(url))
    }

    companion object {
        const val EXTRA_ID = "com.artifact.menagerie.ENTITY_ID"
    }
}
