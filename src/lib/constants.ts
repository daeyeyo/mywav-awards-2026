import type { CategoryTier, CategoryType, EventPhase } from "@/types/database";

export const MAX_NOMINATIONS_BY_TYPE: Record<CategoryType, number> = {
  MEMBER: 3,
  DUO: 2,
  CUSTOM: 3,
};

export function getMaxNominationsForCategory(type: CategoryType): number {
  return MAX_NOMINATIONS_BY_TYPE[type] ?? 3;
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
      "Members submit up to 3 nominees per category (2 for Duo) with equal weight — editable anytime during Phase 1.",
    accentClass: "text-emerald-300 border-emerald-400/30 bg-emerald-500/10",
  },
  PHASE_2_SHORTLISTING: {
    code: "01",
    label: "Phase 1 · Nominates (Admin Review)",
    shortLabel: "Admin Review",
    description:
      "Nominations are locked while admins tally member votes, merge custom entries, and approve finalists.",
    accentClass: "text-amber-300 border-amber-400/30 bg-amber-500/10",
  },
  PHASE_3_VOTING: {
    code: "02",
    label: "Phase 2 · Voting",
    shortLabel: "Voting Open",
    description:
      "Public voting is open on admin-approved finalists! Cast 1 full ballot daily (resets 00:00 MYT).",
    accentClass: "text-gold-300 border-gold-400/40 bg-gold-500/15",
  },
  PHASE_4_BLIND: {
    code: "02",
    label: "Phase 2 · Voting (Blind Finale)",
    shortLabel: "Blind Voting",
    description:
      "Final stretch of Phase 2 Voting! Live percentage bars are hidden to build suspense before Ceremony Night.",
    accentClass: "text-fuchsia-300 border-fuchsia-400/30 bg-fuchsia-500/10",
  },
  PHASE_5_CEREMONY: {
    code: "03",
    label: "Phase 3 · The Ceremony",
    shortLabel: "The Ceremony",
    description:
      "Voting is closed! Join the Malaysian WAV Community Discord Stage as winners are crowned live.",
    accentClass: "text-sky-300 border-sky-400/30 bg-sky-500/10",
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
    subtitle: "Submissions & Admin Shortlist",
    description:
      "Verified Malaysian WAV members nominate across 24 categories; admins review, merge duplicates, and approve top finalists.",
    href: "/nominate",
  },
  {
    step: 2,
    code: "PHASE 02",
    title: "Voting",
    subtitle: "Daily Official Ballots",
    description:
      "Members vote daily (resets 00:00 MYT) on admin-approved top candidates and download their official VIP ballot receipt.",
    href: "/vote",
  },
  {
    step: 3,
    code: "PHASE 03",
    title: "The Ceremony",
    subtitle: "Live Award Reveal & Celebration",
    description:
      "Voting closes and all winners are revealed live on the MYWAV Discord VC / Stage with dramatic drumrolls and confetti.",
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
    badgeClass:
      "border-slate-300/30 bg-slate-200/10 text-slate-200",
    glowClass: "from-slate-200/20 via-slate-400/5 to-transparent",
  },
  TIER_2: {
    label: "TIER 2 · MYWAV BONSANG AWARDS",
    shortName: "Bonsang",
    subtitle: "9 Bots, Games, Events & Gaming Honors",
    badgeClass:
      "border-sky-300/30 bg-sky-400/10 text-sky-200",
    glowClass: "from-sky-300/20 via-indigo-400/5 to-transparent",
  },
  TIER_3: {
    label: "TIER 3 · MYWAV DAESANG AWARDS",
    shortName: "Daesang",
    subtitle: "7 Grand Honors of MYWAV 2026",
    badgeClass:
      "border-gold-400/40 bg-gold-500/15 text-gold-300",
    glowClass: "from-gold-400/25 via-amber-500/5 to-transparent",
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
