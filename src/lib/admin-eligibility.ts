import type { SupabaseClient } from "@supabase/supabase-js";
import { normalizeCustomValue } from "@/lib/constants";
import type { NominationReview, OfficialNominee } from "@/types/database";

/**
 * Resolves the canonical candidate key used to link Phase 1 `nomination_reviews`
 * with promoted `official_nominees` rows within a category.
 */
export function getOfficialNomineeCandidateKey(
  nominee: Pick<
    OfficialNominee,
    "nominee_type" | "target_discord_id" | "duo_pair_key" | "display_name"
  >
): string | null {
  if (nominee.target_discord_id && nominee.target_discord_id.trim()) {
    return nominee.target_discord_id.trim();
  }
  if (nominee.duo_pair_key && nominee.duo_pair_key.trim()) {
    return nominee.duo_pair_key.trim();
  }
  if (nominee.nominee_type === "CUSTOM" && nominee.display_name) {
    const normalized = normalizeCustomValue(nominee.display_name);
    return normalized || null;
  }
  return null;
}

/**
 * Builds a Set of `${category_id}:${candidate_key}` for all candidates marked
 * `INELIGIBLE` in either `nomination_reviews` or `official_nominees`.
 */
export function buildIneligibleKeySet(
  reviews: Array<
    Pick<NominationReview, "category_id" | "candidate_key" | "eligibility_status">
  >,
  officialNominees?: Array<
    Pick<
      OfficialNominee,
      | "category_id"
      | "nominee_type"
      | "target_discord_id"
      | "duo_pair_key"
      | "display_name"
      | "eligibility_status"
    >
  >
): Set<string> {
  const keys = new Set<string>();

  for (const r of reviews) {
    if (r.eligibility_status === "INELIGIBLE" && r.candidate_key) {
      keys.add(`${r.category_id}:${r.candidate_key.trim()}`);
    }
  }

  if (officialNominees) {
    for (const n of officialNominees) {
      if (n.eligibility_status !== "INELIGIBLE") continue;
      const canonical = getOfficialNomineeCandidateKey(n);
      if (canonical) {
        keys.add(`${n.category_id}:${canonical}`);
      }
      if (n.nominee_type === "CUSTOM" && n.display_name) {
        const norm = normalizeCustomValue(n.display_name);
        if (norm) keys.add(`${n.category_id}:${norm}`);
      }
    }
  }

  return keys;
}

/**
 * Returns true if an official nominee is marked INELIGIBLE directly on the row
 * or via its category candidate key in `ineligibleKeys`.
 */
export function isNomineeIneligible(
  nominee: Pick<
    OfficialNominee,
    | "category_id"
    | "nominee_type"
    | "target_discord_id"
    | "duo_pair_key"
    | "display_name"
    | "eligibility_status"
  >,
  ineligibleKeys: ReadonlySet<string>
): boolean {
  if (nominee.eligibility_status === "INELIGIBLE") {
    return true;
  }

  const canonical = getOfficialNomineeCandidateKey(nominee);
  if (canonical && ineligibleKeys.has(`${nominee.category_id}:${canonical}`)) {
    return true;
  }

  if (nominee.nominee_type === "CUSTOM" && nominee.display_name) {
    const norm = normalizeCustomValue(nominee.display_name);
    if (norm && ineligibleKeys.has(`${nominee.category_id}:${norm}`)) {
      return true;
    }
  }

  return false;
}

/**
 * Checks whether any candidate key in `candidateKeys` is currently marked
 * INELIGIBLE in either `nomination_reviews` or `official_nominees` for `categoryId`.
 */
export async function checkCandidateKeysIneligible(
  admin: SupabaseClient,
  categoryId: number,
  candidateKeys: string[]
): Promise<{ ineligible: boolean; matchedKey: string | null }> {
  const uniqueKeys = Array.from(
    new Set(candidateKeys.map((k) => k.trim()).filter(Boolean))
  );
  if (uniqueKeys.length === 0) {
    return { ineligible: false, matchedKey: null };
  }

  const [reviewsRes, nomineesRes] = await Promise.all([
    admin
      .from("nomination_reviews")
      .select("candidate_key")
      .eq("category_id", categoryId)
      .eq("eligibility_status", "INELIGIBLE")
      .in("candidate_key", uniqueKeys)
      .limit(1),
    admin
      .from("official_nominees")
      .select("nominee_type, target_discord_id, duo_pair_key, display_name")
      .eq("category_id", categoryId)
      .eq("eligibility_status", "INELIGIBLE"),
  ]);

  if (
    reviewsRes.error &&
    reviewsRes.error.code !== "42P01" &&
    !reviewsRes.error.message.includes("nomination_reviews")
  ) {
    throw reviewsRes.error;
  }

  const matchedReview = (
    reviewsRes.data as Array<{ candidate_key: string }> | null
  )?.[0];
  if (matchedReview) {
    return { ineligible: true, matchedKey: matchedReview.candidate_key };
  }

  if (
    nomineesRes.error &&
    nomineesRes.error.code !== "42703" &&
    !nomineesRes.error.message.includes("eligibility_status")
  ) {
    throw nomineesRes.error;
  }

  const keySet = new Set(uniqueKeys);
  const ineligibleNominees =
    (nomineesRes.data as Array<
      Pick<
        OfficialNominee,
        "nominee_type" | "target_discord_id" | "duo_pair_key" | "display_name"
      >
    > | null) ?? [];

  for (const n of ineligibleNominees) {
    const canonical = getOfficialNomineeCandidateKey(n);
    if (canonical && keySet.has(canonical)) {
      return { ineligible: true, matchedKey: canonical };
    }
    if (n.nominee_type === "CUSTOM" && n.display_name) {
      const norm = normalizeCustomValue(n.display_name);
      if (norm && keySet.has(norm)) {
        return { ineligible: true, matchedKey: norm };
      }
    }
  }

  return { ineligible: false, matchedKey: null };
}
