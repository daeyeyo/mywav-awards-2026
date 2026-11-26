package com.mywav.awards2026.util

import com.mywav.awards2026.data.model.CategoryTier
import com.mywav.awards2026.data.model.CategoryType
import com.mywav.awards2026.data.model.EventPhase
import com.mywav.awards2026.data.model.SiteSettings
import java.math.BigInteger
import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter
import java.util.Locale

object MytTime {
    val MYT_ZONE: ZoneId = ZoneId.of("Asia/Kuala_Lumpur")
    private val DATE_FMT: DateTimeFormatter = DateTimeFormatter.ofPattern("yyyy-MM-dd", Locale.US)
    private val HUMAN_FMT: DateTimeFormatter =
        DateTimeFormatter.ofPattern("dd MMM yyyy, hh:mm a", Locale.US)

    fun todayMytDateString(now: Instant = Instant.now()): String {
        return ZonedDateTime.ofInstant(now, MYT_ZONE).format(DATE_FMT)
    }

    fun nextMytMidnightInstant(now: Instant = Instant.now()): Instant {
        val zdt = ZonedDateTime.ofInstant(now, MYT_ZONE)
        return zdt.toLocalDate().plusDays(1).atStartOfDay(MYT_ZONE).toInstant()
    }

    fun formatMytDateTime(iso: String?): String {
        if (iso.isNullOrBlank()) return "Schedule TBD (MYT)"
        return runCatching {
            val instant = Instant.parse(iso)
            ZonedDateTime.ofInstant(instant, MYT_ZONE).format(HUMAN_FMT) + " MYT"
        }.getOrDefault("Schedule TBD (MYT)")
    }

    fun formatCountdown(targetInstant: Instant?, now: Instant = Instant.now()): String {
        if (targetInstant == null) return "TBD (MYT)"
        val millis = Duration.between(now, targetInstant).toMillis().coerceAtLeast(0L)
        if (millis <= 0L) return "00h 00m 00s"
        val totalSec = millis / 1000L
        val days = totalSec / 86400L
        val hours = (totalSec % 86400L) / 3600L
        val minutes = (totalSec % 3600L) / 60L
        val seconds = totalSec % 60L
        return if (days > 0) {
            String.format(Locale.US, "%dd %02dh %02dm %02ds", days, hours, minutes, seconds)
        } else {
            String.format(Locale.US, "%02dh %02dm %02ds", hours, minutes, seconds)
        }
    }

    fun formatCountdownIso(targetIso: String?, now: Instant = Instant.now()): String {
        if (targetIso.isNullOrBlank()) return "TBD (MYT)"
        val target = runCatching { Instant.parse(targetIso) }.getOrNull() ?: return "TBD (MYT)"
        return formatCountdown(target, now)
    }

    fun getEffectivePhase(settings: SiteSettings?, now: Instant = Instant.now()): EventPhase {
        if (settings == null) return EventPhase.PHASE_1_NOMINATION
        if (settings.autoTransition && !settings.phaseEndAt.isNullOrBlank()) {
            val end = runCatching { Instant.parse(settings.phaseEndAt) }.getOrNull()
            if (end != null && !now.isBefore(end)) {
                return when (settings.currentPhase) {
                    EventPhase.PHASE_1_NOMINATION -> EventPhase.PHASE_2_SHORTLISTING
                    EventPhase.PHASE_2_SHORTLISTING -> EventPhase.PHASE_3_VOTING
                    EventPhase.PHASE_3_VOTING -> EventPhase.PHASE_4_BLIND
                    EventPhase.PHASE_4_BLIND -> EventPhase.PHASE_5_CEREMONY
                    EventPhase.PHASE_5_CEREMONY -> EventPhase.PHASE_5_CEREMONY
                }
            }
        }
        return settings.currentPhase
    }

    fun getSimplePhaseStep(phase: EventPhase): Int = when (phase) {
        EventPhase.PHASE_1_NOMINATION, EventPhase.PHASE_2_SHORTLISTING -> 1
        EventPhase.PHASE_3_VOTING, EventPhase.PHASE_4_BLIND -> 2
        EventPhase.PHASE_5_CEREMONY -> 3
    }

    fun phaseLabel(phase: EventPhase): String = when (phase) {
        EventPhase.PHASE_1_NOMINATION -> "Phase 1 · Nominates"
        EventPhase.PHASE_2_SHORTLISTING -> "Phase 1 · Nominates (Admin Review)"
        EventPhase.PHASE_3_VOTING -> "Phase 2 · Voting"
        EventPhase.PHASE_4_BLIND -> "Phase 2 · Voting (Blind Finale)"
        EventPhase.PHASE_5_CEREMONY -> "Phase 3 · The Ceremony"
    }

    fun phaseDescription(phase: EventPhase): String = when (phase) {
        EventPhase.PHASE_1_NOMINATION ->
            "Submit up to 3 nominees per category (2 for Duo) with equal weight — editable anytime until Phase 1 closes."
        EventPhase.PHASE_2_SHORTLISTING ->
            "Nominations are locked while admins review, merge duplicates, and approve top finalists."
        EventPhase.PHASE_3_VOTING ->
            "Public voting is open on admin-approved finalists! Cast 1 full ballot daily (resets 00:00 MYT)."
        EventPhase.PHASE_4_BLIND ->
            "Final stretch of Phase 2 Voting! Live percentages are hidden to build suspense before Ceremony Night."
        EventPhase.PHASE_5_CEREMONY ->
            "Voting is closed! Join the Malaysian WAV Community Discord Stage as winners are crowned live."
    }

    fun tierLabel(tier: CategoryTier): String = when (tier) {
        CategoryTier.TIER_1 -> "TIER 1 · SPECIAL & COMMUNITY"
        CategoryTier.TIER_2 -> "TIER 2 · MYWAV BONSANG"
        CategoryTier.TIER_3 -> "TIER 3 · MYWAV DAESANG"
    }

    fun tierShortName(tier: CategoryTier): String = when (tier) {
        CategoryTier.TIER_1 -> "Special"
        CategoryTier.TIER_2 -> "Bonsang"
        CategoryTier.TIER_3 -> "Daesang"
    }

    fun maxNominationsFor(type: CategoryType): Int = when (type) {
        CategoryType.DUO -> 2
        CategoryType.MEMBER, CategoryType.CUSTOM -> 3
    }

    /**
     * Normalizes a Duo pair alphabetically by Discord ID so (A, B) and (B, A)
     * always share the exact same canonical pair key.
     */
    fun normalizeDuoPair(idA: String, idB: String): Triple<String, String, String> {
        val a = idA.trim()
        val b = idB.trim()
        return if (a <= b) {
            Triple(a, b, "${a}_${b}")
        } else {
            Triple(b, a, "${b}_${a}")
        }
    }

    fun normalizeCustomValue(raw: String): String {
        return raw.trim().lowercase(Locale.ROOT).replace(Regex("\\s+"), " ")
    }

    fun defaultDiscordAvatarUrl(discordId: String?): String {
        if (discordId.isNullOrBlank()) {
            return "https://cdn.discordapp.com/embed/avatars/0.png"
        }
        return runCatching {
            val idx = BigInteger(discordId).shiftRight(22).mod(BigInteger.valueOf(6)).toInt()
            "https://cdn.discordapp.com/embed/avatars/$idx.png"
        }.getOrDefault("https://cdn.discordapp.com/embed/avatars/0.png")
    }

    fun upgradeDiscordAvatarUrl(url: String?, discordId: String?, size: Int = 512): String {
        if (url.isNullOrBlank()) return defaultDiscordAvatarUrl(discordId)
        val trimmed = url.trim()
        return if (trimmed.contains("cdn.discordapp.com") || trimmed.contains("media.discordapp.net")) {
            val clean = trimmed.replace(Regex("([?&])size=\\d+"), "$1size=$size")
            if (clean.contains("size=")) clean
            else if (clean.contains("?")) "$clean&size=$size"
            else "$clean?size=$size"
        } else {
            trimmed
        }
    }

    fun generateReceiptCode(discordId: String, voteDate: String): String {
        val cleanDate = voteDate.replace("-", "").drop(2).take(6)
        val suffix = discordId.takeLast(4).padStart(4, '0')
        val chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
        val rand = (1..4).map { chars.random() }.joinToString("")
        return "MW26-$cleanDate-$suffix-$rand"
    }
}
