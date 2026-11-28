export type EventPhase =
  | "PHASE_1_NOMINATION"
  | "PHASE_2_SHORTLISTING"
  | "PHASE_3_VOTING"
  | "PHASE_4_BLIND"
  | "PHASE_5_CEREMONY";

export type CategoryType = "MEMBER" | "DUO" | "CUSTOM";

export type CategoryTier = "TIER_1" | "TIER_2" | "TIER_3";

export type EligibilityStatus = "ELIGIBLE" | "INELIGIBLE";

export interface SiteSettings {
  id: number;
  current_phase: EventPhase;
  phase_end_at: string | null;
  auto_transition: boolean;
  voting_deployed?: boolean;
  voting_deployed_at?: string | null;
  voting_deployed_by?: string | null;
  show_live_percentages: boolean;
  ceremony_title: string;
  announcement_banner: string | null;
  updated_at: string;
}

export interface Category {
  id: number;
  slug: string;
  name: string;
  description: string;
  tier: CategoryTier;
  category_type: CategoryType;
  sort_order: number;
}

export interface ServerMember {
  discord_id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  joined_year: number | null;
  is_bot: boolean;
  synced_at: string;
}

export interface Nomination {
  id: string;
  category_id: number;
  nominator_discord_id: string;
  target_discord_id: string | null;
  duo_member_1_id: string | null;
  duo_member_2_id: string | null;
  duo_pair_key: string | null;
  custom_value: string | null;
  custom_normalized: string | null;
  reason: string | null;
  created_at: string;
  updated_at: string;
  target_member?: ServerMember | null;
  duo_member_1?: ServerMember | null;
  duo_member_2?: ServerMember | null;
}

export interface OfficialNominee {
  id: string;
  category_id: number;
  nominee_type: CategoryType;
  target_discord_id: string | null;
  duo_member_1_id: string | null;
  duo_member_2_id: string | null;
  duo_pair_key: string | null;
  display_name: string;
  subtitle: string | null;
  avatar_url: string | null;
  secondary_avatar_url: string | null;
  campaign_quote: string | null;
  nomination_count: number;
  sort_order: number;
  is_approved?: boolean;
  eligibility_status?: EligibilityStatus;
  eligibility_note?: string | null;
  created_at: string;
  updated_at: string;
  vote_percentage?: number;
  vote_count?: number;
}

export interface NominationReview {
  id: string;
  category_id: number;
  candidate_key: string;
  eligibility_status: EligibilityStatus;
  eligibility_note: string | null;
  reviewed_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface Vote {
  id: string;
  category_id: number;
  nominee_id: string;
  voter_discord_id: string;
  vote_date: string;
  created_at: string;
}

export interface DailyVoteTicket {
  id: string;
  voter_discord_id: string;
  vote_date: string;
  ticket_code: string;
  claimed_at: string;
  used_at: string | null;
  ballot_id: string | null;
}

export interface DailyBallot {
  id: string;
  voter_discord_id: string;
  vote_date: string;
  categories_voted: number;
  receipt_code: string;
  ticket_id?: string | null;
  created_at: string;
}

export interface SessionContextData {
  isAuthenticated: boolean;
  discordId: string | null;
  isVerifiedMember: boolean;
  isAdmin: boolean;
  member: ServerMember | null;
  authProfile: {
    username: string;
    display_name: string;
    avatar_url: string | null;
  } | null;
}

export interface CustomSuggestion {
  custom_normalized: string;
  label: string;
  count: number;
}

export type DiscordOptionCategory = "bot" | "vc" | "haus";

export interface DiscordOptionItem {
  id: string;
  label: string;
  subtitle: string | null;
  avatar_url: string | null;
  kind: "bot" | "voice" | "stage" | "channel" | "forum" | "thread";
}

export type AuditSelectionKind = "MEMBER" | "DUO" | "PREDEFINED" | "CUSTOM";

export interface NominationAuditEntry {
  id: string;
  category_id: number;
  category_slug: string;
  category_name: string;
  category_tier: CategoryTier;
  category_type: CategoryType;
  category_sort_order: number;
  selection_kind: AuditSelectionKind;
  nominee_label: string;
  nominee_subtitle: string | null;
  nominee_discord_ids: string[];
  nominee_avatar_url: string | null;
  nominee_secondary_avatar_url: string | null;
  custom_value: string | null;
  custom_normalized: string | null;
  reason: string | null;
  nominator_discord_id: string;
  nominator_display_name: string;
  nominator_username: string | null;
  nominator_avatar_url: string | null;
  created_at: string;
  updated_at: string;
}

export interface NominationAuditResponse {
  generated_at: string;
  viewer_discord_id: string;
  summary: {
    total_entries: number;
    unique_nominators: number;
    categories_with_entries: number;
    entries_with_notes: number;
  };
  categories: Category[];
  entries: NominationAuditEntry[];
}
