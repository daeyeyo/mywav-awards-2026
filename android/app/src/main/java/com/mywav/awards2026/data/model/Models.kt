package com.mywav.awards2026.data.model

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
enum class EventPhase {
    PHASE_1_NOMINATION,
    PHASE_2_SHORTLISTING,
    PHASE_3_VOTING,
    PHASE_4_BLIND,
    PHASE_5_CEREMONY,
}

@Serializable
enum class CategoryType {
    MEMBER,
    DUO,
    CUSTOM,
}

@Serializable
enum class CategoryTier {
    TIER_1,
    TIER_2,
    TIER_3,
}

@Serializable
data class SiteSettings(
    val id: Int = 1,
    @SerialName("current_phase") val currentPhase: EventPhase = EventPhase.PHASE_1_NOMINATION,
    @SerialName("phase_end_at") val phaseEndAt: String? = null,
    @SerialName("auto_transition") val autoTransition: Boolean = false,
    @SerialName("show_live_percentages") val showLivePercentages: Boolean = true,
    @SerialName("ceremony_title") val ceremonyTitle: String = "MYWAV Awards 2026",
    @SerialName("announcement_banner") val announcementBanner: String? = null,
    @SerialName("updated_at") val updatedAt: String = "",
)

@Serializable
data class Category(
    val id: Int,
    val slug: String,
    val name: String,
    val description: String = "",
    val tier: CategoryTier,
    @SerialName("category_type") val categoryType: CategoryType,
    @SerialName("sort_order") val sortOrder: Int,
)

@Serializable
data class ServerMember(
    @SerialName("discord_id") val discordId: String,
    val username: String,
    @SerialName("display_name") val displayName: String,
    @SerialName("avatar_url") val avatarUrl: String? = null,
    @SerialName("joined_year") val joinedYear: Int? = null,
    @SerialName("is_bot") val isBot: Boolean = false,
    @SerialName("synced_at") val syncedAt: String = "",
)

@Serializable
data class NominationRow(
    val id: String,
    @SerialName("category_id") val categoryId: Int,
    @SerialName("nominator_discord_id") val nominatorDiscordId: String,
    @SerialName("target_discord_id") val targetDiscordId: String? = null,
    @SerialName("duo_member_1_id") val duoMember1Id: String? = null,
    @SerialName("duo_member_2_id") val duoMember2Id: String? = null,
    @SerialName("duo_pair_key") val duoPairKey: String? = null,
    @SerialName("custom_value") val customValue: String? = null,
    @SerialName("custom_normalized") val customNormalized: String? = null,
    val reason: String? = null,
    @SerialName("created_at") val createdAt: String = "",
    @SerialName("updated_at") val updatedAt: String = "",
)

data class HydratedNomination(
    val row: NominationRow,
    val targetMember: ServerMember? = null,
    val duoMember1: ServerMember? = null,
    val duoMember2: ServerMember? = null,
)

@Serializable
data class OfficialNominee(
    val id: String,
    @SerialName("category_id") val categoryId: Int,
    @SerialName("nominee_type") val nomineeType: CategoryType,
    @SerialName("target_discord_id") val targetDiscordId: String? = null,
    @SerialName("duo_member_1_id") val duoMember1Id: String? = null,
    @SerialName("duo_member_2_id") val duoMember2Id: String? = null,
    @SerialName("duo_pair_key") val duoPairKey: String? = null,
    @SerialName("display_name") val displayName: String,
    val subtitle: String? = null,
    @SerialName("avatar_url") val avatarUrl: String? = null,
    @SerialName("secondary_avatar_url") val secondaryAvatarUrl: String? = null,
    @SerialName("campaign_quote") val campaignQuote: String? = null,
    @SerialName("nomination_count") val nominationCount: Int = 0,
    @SerialName("sort_order") val sortOrder: Int = 0,
    @SerialName("is_approved") val isApproved: Boolean = true,
)

@Serializable
data class VoteRow(
    val id: String = "",
    @SerialName("category_id") val categoryId: Int,
    @SerialName("nominee_id") val nomineeId: String,
    @SerialName("voter_discord_id") val voterDiscordId: String,
    @SerialName("vote_date") val voteDate: String,
)

@Serializable
data class DailyBallot(
    val id: String = "",
    @SerialName("voter_discord_id") val voterDiscordId: String,
    @SerialName("vote_date") val voteDate: String,
    @SerialName("categories_voted") val categoriesVoted: Int,
    @SerialName("receipt_code") val receiptCode: String,
    @SerialName("created_at") val createdAt: String = "",
)

data class SessionState(
    val isAuthenticated: Boolean = false,
    val discordId: String? = null,
    val isVerifiedMember: Boolean = false,
    val isAdmin: Boolean = false,
    val member: ServerMember? = null,
    val displayName: String = "WAV Member",
    val username: String = "wav",
    val avatarUrl: String? = null,
)

@Serializable
data class NominationInsertPayload(
    @SerialName("category_id") val categoryId: Int,
    @SerialName("nominator_discord_id") val nominatorDiscordId: String,
    @SerialName("target_discord_id") val targetDiscordId: String? = null,
    @SerialName("duo_member_1_id") val duoMember1Id: String? = null,
    @SerialName("duo_member_2_id") val duoMember2Id: String? = null,
    @SerialName("duo_pair_key") val duoPairKey: String? = null,
    @SerialName("custom_value") val customValue: String? = null,
    @SerialName("custom_normalized") val customNormalized: String? = null,
    val reason: String? = null,
)

@Serializable
data class VoteInsertPayload(
    @SerialName("category_id") val categoryId: Int,
    @SerialName("nominee_id") val nomineeId: String,
    @SerialName("voter_discord_id") val voterDiscordId: String,
    @SerialName("vote_date") val voteDate: String,
)

@Serializable
data class DailyBallotInsertPayload(
    @SerialName("voter_discord_id") val voterDiscordId: String,
    @SerialName("vote_date") val voteDate: String,
    @SerialName("categories_voted") val categoriesVoted: Int,
    @SerialName("receipt_code") val receiptCode: String,
)
