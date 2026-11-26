import type { CategoryTier, EventPhase } from "@/types/database";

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
    label: "Phase 1 · Open Nominations",
    shortLabel: "Nominations Open",
    description:
      "Verified MYWAV Discord members submit 1 nomination per category across all 24 awards.",
    accentClass: "text-emerald-300 border-emerald-400/30 bg-emerald-500/10",
  },
  PHASE_2_SHORTLISTING: {
    code: "02",
    label: "Phase 2 · Committee Shortlisting",
    shortLabel: "Shortlisting",
    description:
      "Nominations are locked while admins tally member votes, merge custom entries, and finalize Top 4–5 nominees.",
    accentClass: "text-amber-300 border-amber-400/30 bg-amber-500/10",
  },
  PHASE_3_VOTING: {
    code: "03",
    label: "Phase 3 · Official Voting",
    shortLabel: "Voting Open",
    description:
      "Public voting is open! Cast 1 full ballot every day (resets 00:00 MYT) and collect your VIP receipt.",
    accentClass: "text-gold-300 border-gold-400/40 bg-gold-500/15",
  },
  PHASE_4_BLIND: {
    code: "04",
    label: "Phase 4 · Final 48h Blind Voting",
    shortLabel: "Blind Voting",
    description:
      "Final 48 hours! Live percentage bars are hidden to build maximum suspense before D-Day.",
    accentClass: "text-fuchsia-300 border-fuchsia-400/30 bg-fuchsia-500/10",
  },
  PHASE_5_CEREMONY: {
    code: "05",
    label: "Phase 5 · D-Day Ceremony",
    shortLabel: "Ceremony Live Soon",
    description:
      "Voting is closed! Tune in to the MYWAV Discord stage as winners are crowned live.",
    accentClass: "text-sky-300 border-sky-400/30 bg-sky-500/10",
  },
};

export const TIER_META: Record<
  CategoryTier,
  {
    label: string;
    subtitle: string;
    badgeClass: string;
    glowClass: string;
  }
> = {
  TIER_1: {
    label: "TIER 1 · SPECIAL & COMMUNITY AWARDS",
    subtitle: "8 Community & Culture Honors",
    badgeClass:
      "border-slate-300/30 bg-slate-200/10 text-slate-200",
    glowClass: "from-slate-200/20 via-slate-400/5 to-transparent",
  },
  TIER_2: {
    label: "TIER 2 · MYWAV BONSANG AWARDS",
    subtitle: "9 Bots, Games, Events & Gaming Honors",
    badgeClass:
      "border-sky-300/30 bg-sky-400/10 text-sky-200",
    glowClass: "from-sky-300/20 via-indigo-400/5 to-transparent",
  },
  TIER_3: {
    label: "TIER 3 · MYWAV DAESANG AWARDS",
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
