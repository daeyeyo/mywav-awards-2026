import type {
  CategoryTier,
  CategoryType,
  EventPhase,
  StreakMilestone,
} from "@/types/database";

export const MAX_APPROVED_NOMINEES_PER_CATEGORY = 5;

export const STREAK_CYCLE_DAYS = 7;

export const STREAK_MILESTONES: readonly StreakMilestone[] = [
  {
    day: 1,
    baseTickets: 1,
    bonusTickets: 0,
    totalTickets: 1,
    label: "Daily Check-in",
    isMilestone: false,
  },
  {
    day: 2,
    baseTickets: 1,
    bonusTickets: 0,
    totalTickets: 1,
    label: "Daily Check-in",
    isMilestone: false,
  },
  {
    day: 3,
    baseTickets: 1,
    bonusTickets: 1,
    totalTickets: 2,
    label: "3-Day Streak Bonus",
    isMilestone: true,
  },
  {
    day: 4,
    baseTickets: 1,
    bonusTickets: 0,
    totalTickets: 1,
    label: "Daily Check-in",
    isMilestone: false,
  },
  {
    day: 5,
    baseTickets: 1,
    bonusTickets: 1,
    totalTickets: 2,
    label: "5-Day Streak Bonus",
    isMilestone: true,
  },
  {
    day: 6,
    baseTickets: 1,
    bonusTickets: 0,
    totalTickets: 1,
    label: "Daily Check-in",
    isMilestone: false,
  },
  {
    day: 7,
    baseTickets: 1,
    bonusTickets: 2,
    totalTickets: 3,
    label: "7-Day Full Streak!",
    isMilestone: true,
  },
] as const;

export const MAX_NOMINATIONS_BY_TYPE: Record<CategoryType, number> = {
  MEMBER: 3,
  DUO: 2,
  CUSTOM: 3,
};

export function getMaxNominationsForCategory(type: CategoryType): number {
  return MAX_NOMINATIONS_BY_TYPE[type] ?? 3;
}

/**
 * Returns true if the nominee represents the currently authenticated voter
 * (either directly in a MEMBER category or as either member of a DUO pair).
 */
export function isSelfNominee(
  nominee: {
    nominee_type?: CategoryType;
    target_discord_id?: string | null;
    duo_member_1_id?: string | null;
    duo_member_2_id?: string | null;
    duo_pair_key?: string | null;
  },
  voterDiscordId: string | null | undefined
): boolean {
  const voterId = voterDiscordId?.trim();
  if (!voterId) return false;

  if (nominee.target_discord_id?.trim() === voterId) return true;
  if (nominee.duo_member_1_id?.trim() === voterId) return true;
  if (nominee.duo_member_2_id?.trim() === voterId) return true;

  if (nominee.duo_pair_key) {
    const parts = nominee.duo_pair_key
      .split("_")
      .map((part) => part.trim())
      .filter(Boolean);
    if (parts.includes(voterId)) return true;
  }

  return false;
}

export const PHASE_META: Record<
  EventPhase,
  {
    code: string;
    label: string;
    shortLabel: string;
    description: string;
    accentClass: string;
  }
> = {
  PHASE_1_NOMINATION: {
    code: "01",
    label: "Phase 1 · Nominates",
    shortLabel: "Nominates Open",
    description:
      "Editable anytime until Phase 1 closes (no daily reset). Submit up to 3 equal-weight picks per category (2 normalized pairs for Duo).",
    accentClass: "text-emerald-300 border-emerald-400/30 bg-emerald-500/12",
  },
  PHASE_2_SHORTLISTING: {
    code: "01",
    label: "Phase 1 · Nomination Review",
    shortLabel: "Nomination Review",
    description:
      "Nominations are closed while admins review nominee eligibility and approve the final Top 5 nominees per category before deploying Voting.",
    accentClass: "text-amber-300 border-amber-400/30 bg-amber-500/12",
  },
  PHASE_3_VOTING: {
    code: "02",
    label: "Phase 2 · Voting",
    shortLabel: "Voting Open",
    description:
      "7-day Voting is live on admin-approved Top 5 finalists! Check in daily (resets 00:00 MYT) for Vote Tickets + streak bonuses, and cast 1 Ticket = 1 complete 24-category ballot (1 of 5 finalists per category).",
    accentClass: "text-gold-300 border-gold-400/40 bg-gold-500/15",
  },
  PHASE_4_BLIND: {
    code: "02",
    label: "Phase 2 · Voting (Blind Finale)",
    shortLabel: "Blind Voting",
    description:
      "Final stretch of Phase 2 Voting! Claim your Daily Check-in Ticket + streak bonuses (00:00 MYT reset) and submit complete 24-category ballots while live % bars stay hidden.",
    accentClass: "text-fuchsia-300 border-fuchsia-400/30 bg-fuchsia-500/12",
  },
  PHASE_5_CEREMONY: {
    code: "03",
    label: "Phase 3 · The Ceremony",
    shortLabel: "The Ceremony",
    description:
      "Voting is closed! Join the Malaysian WAV Community Discord VC / Stage as winners are crowned live.",
    accentClass: "text-sky-300 border-sky-400/30 bg-sky-500/12",
  },
};

export interface SimplePhaseRoadmapItem {
  step: 1 | 2 | 3;
  code: string;
  title: string;
  subtitle: string;
  description: string;
  href: string;
}

export const THREE_PHASE_ROADMAP: SimplePhaseRoadmapItem[] = [
  {
    step: 1,
    code: "PHASE 01",
    title: "Nominates",
    subtitle: "Editable Anytime · No Daily Reset",
    description:
      "Verified Malaysian WAV members submit up to 3 equal-weight picks per category (up to 2 normalized pairs for Duo), editable anytime until Phase 1 closes.",
    href: "/nominate",
  },
  {
    step: 2,
    code: "PHASE 02",
    title: "Voting",
    subtitle: "7-Day Daily Check-in · 00:00 MYT Reset",
    description:
      "Once admins deploy the Top 5 finalists per category, check in daily (00:00 MYT reset) for Vote Tickets + streak bonuses and spend 1 Ticket per complete 24-category ballot (1 of 5 per category).",
    href: "/vote",
  },
  {
    step: 3,
    code: "PHASE 03",
    title: "The Ceremony",
    subtitle: "Live VC / Stage Celebration",
    description:
      "Ballots are sealed and all 24 winners are revealed live on the Malaysian WAV Community Discord VC / Stage.",
    href: "/ceremony",
  },
];

export function getSimplePhaseStep(phase: EventPhase): 1 | 2 | 3 {
  switch (phase) {
    case "PHASE_1_NOMINATION":
    case "PHASE_2_SHORTLISTING":
      return 1;
    case "PHASE_3_VOTING":
    case "PHASE_4_BLIND":
      return 2;
    case "PHASE_5_CEREMONY":
      return 3;
  }
}

export const TIER_META: Record<
  CategoryTier,
  {
    label: string;
    shortName: string;
    subtitle: string;
    badgeClass: string;
    glowClass: string;
  }
> = {
  TIER_1: {
    label: "TIER 1 · SPECIAL & COMMUNITY AWARDS",
    shortName: "Special",
    subtitle: "8 Community & Culture Honors",
    badgeClass: "border-zinc-400/25 bg-zinc-400/10 text-zinc-200",
    glowClass: "from-zinc-200/15 via-zinc-400/5 to-transparent",
  },
  TIER_2: {
    label: "TIER 2 · MYWAV BONSANG AWARDS",
    shortName: "Bonsang",
    subtitle: "9 Bots, Games, Events & Gaming Honors",
    badgeClass: "border-sky-400/30 bg-sky-500/10 text-sky-200",
    glowClass: "from-sky-300/15 via-indigo-400/5 to-transparent",
  },
  TIER_3: {
    label: "TIER 3 · MYWAV DAESANG AWARDS",
    shortName: "Daesang",
    subtitle: "7 Grand Honors of MYWAV 2026",
    badgeClass: "border-gold-400/40 bg-gold-500/15 text-gold-300",
    glowClass: "from-gold-400/20 via-amber-500/5 to-transparent",
  },
};

/**
 * Normalizes a Duo pair alphabetically by Discord ID so (A, B) and (B, A)
 * always share the exact same canonical pair key.
 */
export function normalizeDuoPair(
  idA: string,
  idB: string
): {
  duo_member_1_id: string;
  duo_member_2_id: string;
  duo_pair_key: string;
} {
  const a = idA.trim();
  const b = idB.trim();
  if (a.localeCompare(b) <= 0) {
    return {
      duo_member_1_id: a,
      duo_member_2_id: b,
      duo_pair_key: `${a}_${b}`,
    };
  }
  return {
    duo_member_1_id: b,
    duo_member_2_id: a,
    duo_pair_key: `${b}_${a}`,
  };
}

/**
 * Normalizes custom string inputs for case-insensitive grouping.
 */
export function normalizeCustomValue(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

export const MOTM_TITLE_OPTIONS = [
  "Choi Jiwoo's (Kage)",
  "Tokoyami Kenzoku (Takoo)",
  "MOTM (Dae)",
  "Finally No.1 (Ticer)",
  "ringalynngaling (Reena)",
  "BOTOK (Qash)",
  "Jiyeon's (Midang)",
  "Nupyeonz (Sun)",
  "BABY GW (Dann)",
] as const;

export type MotmTitleOption = (typeof MOTM_TITLE_OPTIONS)[number];

const MOTM_TITLE_BY_NORMALIZED = new Map<string, MotmTitleOption>(
  MOTM_TITLE_OPTIONS.map((title) => [normalizeCustomValue(title), title])
);

export function isMotmTitleCategory(category: {
  slug?: string | null;
  name?: string | null;
}): boolean {
  const slug = (category.slug ?? "").trim().toLowerCase();
  if (
    slug === "mywav-motm-title" ||
    slug === "motm-title" ||
    slug === "motm-title-of-the-year" ||
    slug.includes("motm-title") ||
    slug.includes("motm_title")
  ) {
    return true;
  }

  const name = (category.name ?? "").trim().toLowerCase();
  return name.includes("motm title");
}

export function resolveMotmTitleOption(raw: string): MotmTitleOption | null {
  const normalized = normalizeCustomValue(raw);
  if (!normalized) return null;
  return MOTM_TITLE_BY_NORMALIZED.get(normalized) ?? null;
}

export const EVENT_OF_THE_YEAR_OPTIONS = [
  "Jiyeon and Mizu Birthday Giveaway Week (2nd Year Edition)",
  "WAVE to WAV 1st Cup Sleeve Event",
  "Ticer's Retirement X/Twitter Giveaway",
  "MYWAV ED, Badge War: Anniversary Crest",
  "Voting Giveaway for LOVE&POP Pt.1",
  "Malaysian WAV Merdeka Giveaway",
  "BABY FLOWER MV Release Watch Party",
  "ANDLESS Tour HelloLive Streaming",
  "Podcast KYO: Ask Me Anything",
  "MY SECRET NEW ZONE Tour HelloLive Streaming",
  "KYOKAZU Podcast",
] as const;

export type EventOfTheYearOption = (typeof EVENT_OF_THE_YEAR_OPTIONS)[number];

export const GIVEAWAY_GAME_OPTIONS = [
  "Yap Weekly",
  "Bingo",
  "Guess Who",
  "Find the Hidden Member",
  "Hunger Game",
  "Spin the Wheel",
  "tripleS Music Trivia (Badge War Edition)",
  "tripleS Word Search",
  "Guess the tripleS Objekt",
  "Find the Impostor (Badge War Edition)",
  'Profil Terpaling Kreatif ("Most Creative Profile")',
  'Menangkap Bendera ("Capture the Flag")',
  "Teka Lirik Lagu tripleS",
  "Find the Impostor (Merdeka Edition)",
  "Ujian Mendengar: Teka Lagu tripleS (Merdeka Edition)",
  "Susun Semula Huruf",
  "Malaysia Quizizz Giveaway",
] as const;

export type GiveawayGameOption = (typeof GIVEAWAY_GAME_OPTIONS)[number];

export const GAME_OF_THE_YEAR_OPTIONS = [
  "VALORANT",
  "Mobile Legends: Bang Bang",
  "ROBLOX",
  "Counter-Strike 2",
  "Minecraft",
  "R.E.P.O",
  "PUBG: BATTLEGROUNDS",
  "Goose Goose Duck",
] as const;

export const GAME_OF_THE_YEAR_OTHER_LABEL = "Other (Type in Answer)" as const;

export type GameOfTheYearOption = (typeof GAME_OF_THE_YEAR_OPTIONS)[number];

const EVENT_OPTION_BY_NORMALIZED = new Map<string, EventOfTheYearOption>(
  EVENT_OF_THE_YEAR_OPTIONS.map((opt) => [normalizeCustomValue(opt), opt])
);

const GIVEAWAY_GAME_BY_NORMALIZED = new Map<string, GiveawayGameOption>(
  GIVEAWAY_GAME_OPTIONS.map((opt) => [normalizeCustomValue(opt), opt])
);

const GAME_OPTION_BY_NORMALIZED = new Map<string, GameOfTheYearOption>(
  GAME_OF_THE_YEAR_OPTIONS.map((opt) => [normalizeCustomValue(opt), opt])
);

export function isGiveawayGameCategory(category: {
  slug?: string | null;
  name?: string | null;
}): boolean {
  const slug = (category.slug ?? "").trim().toLowerCase();
  if (
    slug === "mywav-giveaway-game" ||
    slug === "giveaway-game" ||
    slug === "giveaway-game-of-the-year" ||
    slug.includes("giveaway-game") ||
    slug.includes("giveaway_game")
  ) {
    return true;
  }

  const name = (category.name ?? "").trim().toLowerCase();
  return name.includes("giveaway game");
}

export function isGameOfTheYearCategory(category: {
  slug?: string | null;
  name?: string | null;
}): boolean {
  if (isGiveawayGameCategory(category)) {
    return false;
  }

  const slug = (category.slug ?? "").trim().toLowerCase();
  if (
    slug === "mywav-game" ||
    slug === "game-of-the-year" ||
    slug === "mywav-game-of-the-year"
  ) {
    return true;
  }

  const name = (category.name ?? "").trim().toLowerCase();
  return (
    name === "game of the year" ||
    name === "mywav game of the year" ||
    (name.includes("game of the year") && !name.includes("giveaway"))
  );
}

export function isEventOfTheYearCategory(category: {
  slug?: string | null;
  name?: string | null;
}): boolean {
  const slug = (category.slug ?? "").trim().toLowerCase();
  if (
    slug === "mywav-weekly-event" ||
    slug === "mywav-event" ||
    slug === "mywav-event-of-the-year" ||
    slug === "event-of-the-year" ||
    slug === "weekly-event" ||
    slug.includes("weekly-event") ||
    slug.includes("weekly_event") ||
    slug.includes("event-of-the-year") ||
    slug.includes("event_of_the_year")
  ) {
    return true;
  }

  const name = (category.name ?? "").trim().toLowerCase();
  return (
    name.includes("weekly event") ||
    (name.includes("event of the year") && !name.includes("giveaway"))
  );
}

export interface PredefinedCategoryConfig {
  key: "motm_title" | "giveaway_game" | "event_of_the_year" | "game_of_the_year";
  options: readonly string[];
  lookupMap: ReadonlyMap<string, string>;
  allowCustomOther?: boolean;
  otherOptionLabel?: string;
  otherInputPlaceholder?: string;
  selectLabel: string;
  filterPlaceholder: string;
  defaultSubtitle: string;
  emptyError: string;
  invalidError: string;
  duplicateError: string;
  adminBannerLabel: string;
  adminQuickPickLabel: string;
  adminManualPlaceholder: string;
}

const PREDEFINED_CONFIGS: Record<
  PredefinedCategoryConfig["key"],
  PredefinedCategoryConfig
> = {
  motm_title: {
    key: "motm_title",
    options: MOTM_TITLE_OPTIONS,
    lookupMap: MOTM_TITLE_BY_NORMALIZED,
    selectLabel: "Choose from 9 official MOTM titles",
    filterPlaceholder: "Filter MOTM titles or member names...",
    defaultSubtitle: "MOTM Title",
    emptyError: "Select an MOTM title from the list first.",
    invalidError: "Please select one of the 9 official MOTM title options.",
    duplicateError: "You already nominated this MOTM title.",
    adminBannerLabel:
      "Predefined list active: nominators pick directly from the 9 official MOTM titles.",
    adminQuickPickLabel: "Quick-pick exact MOTM title:",
    adminManualPlaceholder: "Select MOTM title *",
  },
  giveaway_game: {
    key: "giveaway_game",
    options: GIVEAWAY_GAME_OPTIONS,
    lookupMap: GIVEAWAY_GAME_BY_NORMALIZED,
    selectLabel: "Choose from 17 official Giveaway Games",
    filterPlaceholder: "Filter giveaway games...",
    defaultSubtitle: "Giveaway Game",
    emptyError: "Select a giveaway game from the list first.",
    invalidError:
      "Please select one of the 17 official Giveaway Game options.",
    duplicateError: "You already nominated this giveaway game.",
    adminBannerLabel:
      "Predefined list active: nominators pick directly from the 17 official Giveaway Games.",
    adminQuickPickLabel: "Quick-pick exact Giveaway Game:",
    adminManualPlaceholder: "Select Giveaway Game *",
  },
  event_of_the_year: {
    key: "event_of_the_year",
    options: EVENT_OF_THE_YEAR_OPTIONS,
    lookupMap: EVENT_OPTION_BY_NORMALIZED,
    selectLabel: "Choose from 11 official MYWAV events",
    filterPlaceholder: "Filter MYWAV events...",
    defaultSubtitle: "MYWAV Event",
    emptyError: "Select an event from the list first.",
    invalidError:
      "Please select one of the 11 official Event of the Year options.",
    duplicateError: "You already nominated this event.",
    adminBannerLabel:
      "Predefined list active: nominators pick directly from the 11 official MYWAV Events.",
    adminQuickPickLabel: "Quick-pick exact Event title:",
    adminManualPlaceholder: "Select Event title *",
  },
  game_of_the_year: {
    key: "game_of_the_year",
    options: GAME_OF_THE_YEAR_OPTIONS,
    lookupMap: GAME_OPTION_BY_NORMALIZED,
    allowCustomOther: true,
    otherOptionLabel: GAME_OF_THE_YEAR_OTHER_LABEL,
    otherInputPlaceholder:
      "Type your custom game title (e.g. Genshin Impact, Stardew Valley)...",
    selectLabel: "Choose a game or select Other (Type in Answer)",
    filterPlaceholder: "Filter games...",
    defaultSubtitle: "MYWAV Game",
    emptyError: "Select a game or enter your custom game title first.",
    invalidError: "Game title must be between 1 and 100 characters.",
    duplicateError: "You already nominated this game.",
    adminBannerLabel:
      "Predefined games + custom Other answers active: review eligibility, merge spelling variants if needed, or promote Top 5 Eligible.",
    adminQuickPickLabel: "Quick-pick official game title:",
    adminManualPlaceholder: "Game title *",
  },
};

export function getPredefinedCategoryConfig(category: {
  slug?: string | null;
  name?: string | null;
}): PredefinedCategoryConfig | null {
  if (isMotmTitleCategory(category)) return PREDEFINED_CONFIGS.motm_title;
  if (isGiveawayGameCategory(category)) return PREDEFINED_CONFIGS.giveaway_game;
  if (isGameOfTheYearCategory(category)) return PREDEFINED_CONFIGS.game_of_the_year;
  if (isEventOfTheYearCategory(category)) {
    return PREDEFINED_CONFIGS.event_of_the_year;
  }
  return null;
}

export function isPlaceholderOtherOption(
  config: PredefinedCategoryConfig,
  raw: string
): boolean {
  return Boolean(
    config.otherOptionLabel &&
      normalizeCustomValue(raw) === normalizeCustomValue(config.otherOptionLabel)
  );
}

export function resolvePredefinedCategoryOption(
  category: { slug?: string | null; name?: string | null },
  raw: string
): string | null {
  const config = getPredefinedCategoryConfig(category);
  if (!config) return null;
  const normalized = normalizeCustomValue(raw);
  if (!normalized) return null;
  return config.lookupMap.get(normalized) ?? null;
}

export function normalizeCategoryDisplay<
  T extends { slug: string; name: string; description: string },
>(category: T): T {
  if (!isEventOfTheYearCategory(category)) return category;

  let nextName = category.name;
  if (/\bweekly\s+event\b/i.test(nextName)) {
    nextName = nextName.replace(/\bweekly\s+event\b/i, "Event");
  }

  let nextDescription = category.description;
  if (
    nextDescription.trim().toLowerCase() === "favourite recurring community event"
  ) {
    nextDescription = "Favourite MYWAV community event of 2026";
  }

  if (nextName === category.name && nextDescription === category.description) {
    return category;
  }

  return {
    ...category,
    name: nextName,
    description: nextDescription,
  };
}

export function normalizeCategoriesDisplay<
  T extends { slug: string; name: string; description: string },
>(categories: T[]): T[] {
  return categories.map((cat) => normalizeCategoryDisplay(cat));
}

/**
 * Computes Dice coefficient similarity between two normalized strings (0..1)
 * for clustering duplicate custom nominations in the Admin Merge Workbench.
 */
export function stringSimilarity(aRaw: string, bRaw: string): number {
  const a = normalizeCustomValue(aRaw).replace(/[^a-z0-9]/g, "");
  const b = normalizeCustomValue(bRaw).replace(/[^a-z0-9]/g, "");
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (a.includes(b) || b.includes(a)) return 0.85;
  if (a.length < 2 || b.length < 2) return 0;

  const bigramsA = new Map<string, number>();
  for (let i = 0; i < a.length - 1; i++) {
    const gram = a.slice(i, i + 2);
    bigramsA.set(gram, (bigramsA.get(gram) ?? 0) + 1);
  }

  let intersection = 0;
  for (let i = 0; i < b.length - 1; i++) {
    const gram = b.slice(i, i + 2);
    const count = bigramsA.get(gram) ?? 0;
    if (count > 0) {
      bigramsA.set(gram, count - 1);
      intersection++;
    }
  }

  return (2 * intersection) / (a.length - 1 + (b.length - 1));
}
