package com.mywav.awards2026

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import com.mywav.awards2026.data.remote.SupabaseClientProvider
import com.mywav.awards2026.ui.MywavAwardsApp
import com.mywav.awards2026.ui.theme.MywavAwardsTheme
import com.mywav.awards2026.viewmodel.AwardsViewModel
import io.github.jan.supabase.auth.handleDeeplinks

class MainActivity : ComponentActivity() {
    private val viewModel: AwardsViewModel by viewModels()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        handleOAuthIntent(intent)

        setContent {
            MywavAwardsTheme {
                MywavAwardsApp(viewModel = viewModel)
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleOAuthIntent(intent)
    }

    private fun handleOAuthIntent(intent: Intent?) {
        if (intent == null || !SupabaseClientProvider.isConfigured) return
        val data = intent.data ?: return
        if (data.scheme == "mywavawards") {
            SupabaseClientProvider.client.handleDeeplinks(intent) {
                viewModel.refreshAll()
            }
        }
    }
}
