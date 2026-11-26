package com.mywav.awards2026.ui

import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.EmojiEvents
import androidx.compose.material.icons.rounded.Explore
import androidx.compose.material.icons.rounded.HowToVote
import androidx.compose.material.icons.rounded.WorkspacePremium
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.navigation.NavGraph.Companion.findStartDestination
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import com.mywav.awards2026.R
import com.mywav.awards2026.ui.screens.CeremonyScreen
import com.mywav.awards2026.ui.screens.HomeScreen
import com.mywav.awards2026.ui.screens.NominateScreen
import com.mywav.awards2026.ui.screens.VoteScreen
import com.mywav.awards2026.ui.theme.GoldLight
import com.mywav.awards2026.ui.theme.GoldPrimary
import com.mywav.awards2026.ui.theme.MutedText
import com.mywav.awards2026.ui.theme.ObsidianBg
import com.mywav.awards2026.ui.theme.SurfaceDark
import com.mywav.awards2026.viewmodel.AwardsViewModel

private data class NavTab(
    val route: String,
    val label: String,
    val icon: ImageVector,
)

private val NAV_TABS = listOf(
    NavTab("home", "Overview", Icons.Rounded.Explore),
    NavTab("nominate", "Nominate", Icons.Rounded.WorkspacePremium),
    NavTab("vote", "Vote", Icons.Rounded.HowToVote),
    NavTab("ceremony", "Ceremony", Icons.Rounded.EmojiEvents),
)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun MywavAwardsApp(viewModel: AwardsViewModel = viewModel()) {
    val state by viewModel.uiState.collectAsState()
    val navController = rememberNavController()
    val backStack by navController.currentBackStackEntryAsState()
    val currentRoute = backStack?.destination?.route ?: "home"
    val snackbarHostState = remember { SnackbarHostState() }

    LaunchedEffect(state.statusMessage, state.errorMessage) {
        val msg = state.errorMessage ?: state.statusMessage
        if (!msg.isNullOrBlank()) {
            snackbarHostState.showSnackbar(msg)
            viewModel.clearBanner()
        }
    }

    fun navigateTab(route: String) {
        navController.navigate(route) {
            popUpTo(navController.graph.findStartDestination().id) {
                saveState = true
            }
            launchSingleTop = true
            restoreState = true
        }
    }

    Scaffold(
        containerColor = ObsidianBg,
        snackbarHost = { SnackbarHost(hostState = snackbarHostState) },
        topBar = {
            TopAppBar(
                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = ObsidianBg,
                    titleContentColor = Color.White,
                ),
                title = {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Image(
                            painter = painterResource(id = R.drawable.mywav_icon),
                            contentDescription = "MYWAV Crest",
                            contentScale = ContentScale.Fit,
                            modifier = Modifier.size(28.dp),
                        )
                        Spacer(modifier = Modifier.width(10.dp))
                        Column {
                            Text(
                                text = "MYWAV AWARDS 2026",
                                fontWeight = FontWeight.ExtraBold,
                                fontSize = 15.sp,
                                color = GoldLight,
                            )
                            Text(
                                text = "Malaysian WAV Community",
                                fontSize = 10.sp,
                                color = MutedText,
                            )
                        }
                    }
                },
            )
        },
        bottomBar = {
            NavigationBar(containerColor = SurfaceDark) {
                NAV_TABS.forEach { tab ->
                    val selected = currentRoute == tab.route
                    NavigationBarItem(
                        selected = selected,
                        onClick = { navigateTab(tab.route) },
                        icon = { Icon(imageVector = tab.icon, contentDescription = tab.label) },
                        label = { Text(text = tab.label, fontSize = 11.sp) },
                        colors = NavigationBarItemDefaults.colors(
                            selectedIconColor = GoldLight,
                            selectedTextColor = GoldLight,
                            indicatorColor = GoldPrimary.copy(alpha = 0.16f),
                            unselectedIconColor = MutedText,
                            unselectedTextColor = MutedText,
                        ),
                    )
                }
            }
        },
    ) { innerPadding ->
        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding),
        ) {
            if (state.isLoading) {
                Column(
                    modifier = Modifier.fillMaxSize(),
                    verticalArrangement = Arrangement.Center,
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    CircularProgressIndicator(color = GoldLight)
                }
            } else {
                NavHost(
                    navController = navController,
                    startDestination = "home",
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    composable("home") {
                        HomeScreen(
                            state = state,
                            onSignIn = viewModel::signInWithDiscord,
                            onSignOut = viewModel::signOut,
                            onRefresh = { viewModel.refreshAll() },
                            onNavigateToPhaseAction = { simpleStep ->
                                when (simpleStep) {
                                    1 -> navigateTab("nominate")
                                    2 -> navigateTab("vote")
                                    else -> navigateTab("ceremony")
                                }
                            },
                        )
                    }
                    composable("nominate") {
                        NominateScreen(
                            state = state,
                            onSignIn = viewModel::signInWithDiscord,
                            onSearchMembers = viewModel::searchMembersDebounced,
                            onAddNomination = viewModel::addNomination,
                            onUpdateReason = viewModel::updateNominationReason,
                            onDeleteNomination = viewModel::deleteNomination,
                        )
                    }
                    composable("vote") {
                        VoteScreen(
                            state = state,
                            onSignIn = viewModel::signInWithDiscord,
                            onTogglePick = viewModel::toggleBallotPick,
                            onCastBallot = viewModel::submitDailyBallot,
                        )
                    }
                    composable("ceremony") {
                        CeremonyScreen(
                            state = state,
                            onRefresh = { viewModel.refreshAll() },
                        )
                    }
                }
            }
        }
    }
}
