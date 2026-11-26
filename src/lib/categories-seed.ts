import type { CategoryTier, CategoryType } from "@/types/database";

export interface CategorySeedItem {
  slug: string;
  name: string;
  description: string;
  tier: CategoryTier;
  category_type: CategoryType;
  sort_order: number;
}

export const CATEGORIES_SEED: CategorySeedItem[] = [
  // TIER 1: SPECIAL & COMMUNITY AWARDS
  {
    slug: "best-rookie-new-wav",
    name: "Best Rookie / New WAV of the Year",
    description: "Joined MYWAV in 2026",
    tier: "TIER_1",
    category_type: "MEMBER",
    sort_order: 1,
  },
  {
    slug: "best-duo",
    name: "Best Duo of the Year",
    description: "Two members with iconic chemistry",
    tier: "TIER_1",
    category_type: "DUO",
    sort_order: 2,
  },
  {
    slug: "funniest-member",
    name: "Funniest Member of the Year",
    description: "The undisputed comedy backbone of MYWAV",
    tier: "TIER_1",
    category_type: "MEMBER",
    sort_order: 3,
  },
  {
    slug: "whale-of-the-year",
    name: "Whale of the Year",
    description: "Biggest Objekt/album/merch collector",
    tier: "TIER_1",
    category_type: "MEMBER",
    sort_order: 4,
  },
  {
    slug: "most-delulu-member",
    name: "Most Delulu Member of the Year",
    description: "Most iconic headcanons and unhinged theories",
    tier: "TIER_1",
    category_type: "MEMBER",
    sort_order: 5,
  },
  {
    slug: "night-owl",
    name: "Night Owl of the Year",
    description: "Still wide awake in chat past 3AM MYT",
    tier: "TIER_1",
    category_type: "MEMBER",
    sort_order: 6,
  },
  {
    slug: "best-editor",
    name: "Best Editor of the Year",
    description: "Finest edits, memes, clips, and visuals in MYWAV",
    tier: "TIER_1",
    category_type: "MEMBER",
    sort_order: 7,
  },
  {
    slug: "lurker-of-the-year",
    name: "Lurker of the Year",
    description: "Always watching, rarely typing, forever present",
    tier: "TIER_1",
    category_type: "MEMBER",
    sort_order: 8,
  },

  // TIER 2: MYWAV BONSANG AWARDS
  {
    slug: "mywav-bot",
    name: "MYWAV Bot of the Year",
    description: "MVP Discord bot powering the server",
    tier: "TIER_2",
    category_type: "CUSTOM",
    sort_order: 9,
  },
  {
    slug: "mywav-game",
    name: "MYWAV Game of the Year",
    description: "The game that united MYWAV in 2026",
    tier: "TIER_2",
    category_type: "CUSTOM",
    sort_order: 10,
  },
  {
    slug: "mywav-haus",
    name: "MYWAV Haus of the Year",
    description: "Most iconic Haus / channel / sub-community",
    tier: "TIER_2",
    category_type: "CUSTOM",
    sort_order: 11,
  },
  {
    slug: "mywav-vc",
    name: "MYWAV VC of the Year",
    description: "Unforgettable voice channel session or chaos",
    tier: "TIER_2",
    category_type: "CUSTOM",
    sort_order: 12,
  },
  {
    slug: "mywav-pc-gamer",
    name: "MYWAV PC Gamer of the Year",
    description: "Top mouse-and-keyboard warrior in MYWAV",
    tier: "TIER_2",
    category_type: "MEMBER",
    sort_order: 13,
  },
  {
    slug: "mywav-mobile-gamer",
    name: "MYWAV Mobile Gamer of the Year",
    description: "Carrying lobbies from mobile",
    tier: "TIER_2",
    category_type: "MEMBER",
    sort_order: 14,
  },
  {
    slug: "mywav-motm-title",
    name: "MYWAV MOTM Title of the Year",
    description: "Most legendary Member of the Month title",
    tier: "TIER_2",
    category_type: "CUSTOM",
    sort_order: 15,
  },
  {
    slug: "mywav-giveaway-game",
    name: "MYWAV Giveaway Game of the Year",
    description: "Best giveaway / event game hosted in MYWAV",
    tier: "TIER_2",
    category_type: "CUSTOM",
    sort_order: 16,
  },
  {
    slug: "mywav-weekly-event",
    name: "MYWAV Weekly Event of the Year",
    description: "Favourite recurring community event",
    tier: "TIER_2",
    category_type: "CUSTOM",
    sort_order: 17,
  },

  // TIER 3: MYWAV DAESANG AWARDS
  {
    slug: "mywav-manager",
    name: "MYWAV Manager of the Year",
    description: "Staff / mod / organizer keeping MYWAV thriving",
    tier: "TIER_3",
    category_type: "MEMBER",
    sort_order: 18,
  },
  {
    slug: "mywav-yapper",
    name: "MYWAV Yapper of the Year",
    description: "Top contributor keeping every channel alive",
    tier: "TIER_3",
    category_type: "MEMBER",
    sort_order: 19,
  },
  {
    slug: "mywav-real-gamer",
    name: "MYWAV Real Gamer of the Year",
    description: "Pure skill across every lobby and genre",
    tier: "TIER_3",
    category_type: "MEMBER",
    sort_order: 20,
  },
  {
    slug: "mywav-fangirl",
    name: "MYWAV Fangirl of the Year",
    description: "Peak dedication, hype, and love for tripleS",
    tier: "TIER_3",
    category_type: "MEMBER",
    sort_order: 21,
  },
  {
    slug: "mywav-fanboy",
    name: "MYWAV Fanboy of the Year",
    description: "Unmatched energy, support, and stanning for tripleS",
    tier: "TIER_3",
    category_type: "MEMBER",
    sort_order: 22,
  },
  {
    slug: "wav-of-the-year",
    name: "WAV of the Year",
    description: "Embodies the true spirit of a Malaysian WAV",
    tier: "TIER_3",
    category_type: "MEMBER",
    sort_order: 23,
  },
  {
    slug: "mywav-member-of-the-year",
    name: "MYWAV: MEMBER OF THE YEAR",
    description: "The ultimate Grand Daesang of MYWAV 2026",
    tier: "TIER_3",
    category_type: "MEMBER",
    sort_order: 24,
  },
];
