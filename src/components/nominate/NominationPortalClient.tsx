"use client";

import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Award,
  CheckCircle2,
  Loader2,
  Lock,
  Plus,
  RotateCcw,
  Save,
  Search,
  Trash2,
  Users,
  X,
} from "lucide-react";
import {
  TIER_META,
  getMaxNominationsForCategory,
  getPredefinedCategoryConfig,
  isPlaceholderOtherOption,
  normalizeCustomValue,
  normalizeDuoPair,
  resolvePredefinedCategoryOption,
} from "@/lib/constants";
import { DURATIONS, MAC_EASE } from "@/lib/motion";
import { AuthGateCard } from "@/components/AuthGateCard";
import { MemberAvatar } from "@/components/MemberAvatar";
import { PageReveal } from "@/components/motion/PageReveal";
import { SegmentedControl } from "@/components/motion/SegmentedControl";
import { MemberSearchSelect } from "@/components/nominate/MemberSearchSelect";
import { DuoSearchSelect } from "@/components/nominate/DuoSearchSelect";
import { CustomNominationInput } from "@/components/nominate/CustomNominationInput";
import { PredefinedOptionSelect } from "@/components/nominate/PredefinedOptionSelect";
import { cn } from "@/lib/utils";
import type {
  Category,
  CategoryTier,
  CustomSuggestion,
  EventPhase,
  Nomination,
  ServerMember,
  SessionContextData,
} from "@/types/database";

const EMPTY_SUGGESTIONS: CustomSuggestion[] = [];

interface NominationPortalClientProps {
  effectivePhase: EventPhase;
  categories: Category[];
  session: SessionContextData;
}

interface DraftState {
  targetMember: ServerMember | null;
  duo1: ServerMember | null;
  duo2: ServerMember | null;
  customValue: string;
  reason: string;
}

const EMPTY_DRAFT: DraftState = {
  targetMember: null,
  duo1: null,
  duo2: null,
  customValue: "",
  reason: "",
};

export function NominationPortalClient({
  effectivePhase,
  categories,
  session,
}: NominationPortalClientProps) {
  const [activeTier, setActiveTier] = useState<CategoryTier | "ALL">("ALL");
  const [statusFilter, setStatusFilter] = useState<
    "ALL" | "REMAINING" | "STARTED"
  >("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [nominationsByCat, setNominationsByCat] = useState<
    Record<number, Nomination[]>
  >({});
  const [suggestionsByCat, setSuggestionsByCat] = useState<
    Record<number, CustomSuggestion[]>
  >({});
  const [drafts, setDrafts] = useState<Record<number, DraftState>>({});
  const [reasonEdits, setReasonEdits] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busyCat, setBusyCat] = useState<number | null>(null);
  const [busyNomId, setBusyNomId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    catId: number;
    type: "ok" | "err";
    msg: string;
  } | null>(null);

  const isPhase1 = effectivePhase === "PHASE_1_NOMINATION";
  const deferredSearchQuery = useDeferredValue(searchQuery);

  useEffect(() => {
    if (!session.isVerifiedMember) {
      setLoading(false);
      return;
    }

    (async () => {
      try {
        const [nomRes, sugRes] = await Promise.all([
          fetch("/api/nominations"),
          fetch("/api/nominations/suggestions"),
        ]);

        if (nomRes.ok) {
          const data = await nomRes.json();
          const noms = (data.nominations ?? []) as Nomination[];
          const grouped: Record<number, Nomination[]> = {};
          const initialReasons: Record<string, string> = {};

          for (const n of noms) {
            if (!grouped[n.category_id]) grouped[n.category_id] = [];
            grouped[n.category_id].push(n);
            initialReasons[n.id] = n.reason ?? "";
          }

          setNominationsByCat(grouped);
          setReasonEdits(initialReasons);
        }

        if (sugRes.ok) {
          const sugData = await sugRes.json();
          if (sugData.suggestions_by_category) {
            setSuggestionsByCat(
              sugData.suggestions_by_category as Record<
                number,
                CustomSuggestion[]
              >
            );
          }
        }
      } finally {
        setLoading(false);
      }
    })();
  }, [session.isVerifiedMember]);

  const exclusionsByCat = useMemo(() => {
    const map: Record<
      number,
      { members: string[]; pairs: string[]; customs: string[] }
    > = {};
    for (const [catIdStr, list] of Object.entries(nominationsByCat)) {
      map[Number(catIdStr)] = {
        members: list
          .map((n) => n.target_discord_id)
          .filter((id): id is string => Boolean(id)),
        pairs: list
          .map((n) => n.duo_pair_key)
          .filter((k): k is string => Boolean(k)),
        customs: list
          .map((n) => n.custom_normalized)
          .filter((v): v is string => Boolean(v)),
      };
    }
    return map;
  }, [nominationsByCat]);

  const visibleCategories = useMemo(() => {
    const q = deferredSearchQuery.trim().toLowerCase();
    return categories.filter((c) => {
      if (activeTier !== "ALL" && c.tier !== activeTier) return false;
      const count = (nominationsByCat[c.id] ?? []).length;
      const maxSlots = getMaxNominationsForCategory(c.category_type);
      if (statusFilter === "REMAINING" && count >= maxSlots) return false;
      if (statusFilter === "STARTED" && count === 0) return false;
      if (q) {
        const hay = `${c.name} ${c.description} ${c.slug}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    categories,
    activeTier,
    statusFilter,
    deferredSearchQuery,
    nominationsByCat,
  ]);

  if (!session.isAuthenticated || !session.isVerifiedMember) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-14">
        <AuthGateCard
          session={session}
          title="Sign In to Submit MYWAV Nominations"
          redirectPath="/nominate"
        />
      </div>
    );
  }

  const getDraft = (catId: number): DraftState => drafts[catId] ?? EMPTY_DRAFT;

  const updateDraft = (catId: number, patch: Partial<DraftState>) => {
    setDrafts((prev) => ({
      ...prev,
      [catId]: { ...getDraft(catId), ...patch },
    }));
  };

  const handleAddNomination = async (cat: Category) => {
    const draft = getDraft(cat.id);
    const existingList = nominationsByCat[cat.id] ?? [];
    const maxSlots = getMaxNominationsForCategory(cat.category_type);

    if (existingList.length >= maxSlots) {
      setFeedback({
        catId: cat.id,
        type: "err",
        msg: `Maximum ${maxSlots} nominations reached for this category.`,
      });
      return;
    }

    let resolvedCustomValue = "";
    if (cat.category_type === "MEMBER") {
      if (!draft.targetMember) {
        setFeedback({
          catId: cat.id,
          type: "err",
          msg: "Select a member first.",
        });
        return;
      }
      if (
        existingList.some(
          (n) => n.target_discord_id === draft.targetMember?.discord_id
        )
      ) {
        setFeedback({
          catId: cat.id,
          type: "err",
          msg: "You already nominated this member here.",
        });
        return;
      }
    } else if (cat.category_type === "DUO") {
      if (!draft.duo1 || !draft.duo2) {
        setFeedback({
          catId: cat.id,
          type: "err",
          msg: "Select both duo members first.",
        });
        return;
      }
      const pair = normalizeDuoPair(
        draft.duo1.discord_id,
        draft.duo2.discord_id
      );
      if (existingList.some((n) => n.duo_pair_key === pair.duo_pair_key)) {
        setFeedback({
          catId: cat.id,
          type: "err",
          msg: "You already nominated this duo pair.",
        });
        return;
      }
    } else {
      const predefined = getPredefinedCategoryConfig(cat);
      const trimmed = draft.customValue.trim();
      if (!trimmed) {
        setFeedback({
          catId: cat.id,
          type: "err",
          msg: predefined ? predefined.emptyError : "Enter a nomination title first.",
        });
        return;
      }
      if (predefined) {
        if (isPlaceholderOtherOption(predefined, trimmed)) {
          setFeedback({
            catId: cat.id,
            type: "err",
            msg: `Please type your custom answer instead of "${predefined.otherOptionLabel}".`,
          });
          return;
        }
        const canonical = resolvePredefinedCategoryOption(cat, trimmed);
        if (canonical) {
          resolvedCustomValue = canonical;
        } else if (predefined.allowCustomOther) {
          if (trimmed.length > 100) {
            setFeedback({
              catId: cat.id,
              type: "err",
              msg: predefined.invalidError,
            });
            return;
          }
          resolvedCustomValue = trimmed;
        } else {
          setFeedback({
            catId: cat.id,
            type: "err",
            msg: predefined.invalidError,
          });
          return;
        }
      } else {
        resolvedCustomValue = trimmed;
      }
      const norm = normalizeCustomValue(resolvedCustomValue);
      if (existingList.some((n) => n.custom_normalized === norm)) {
        setFeedback({
          catId: cat.id,
          type: "err",
          msg: predefined
            ? predefined.duplicateError
            : "Duplicate entry (case-insensitive) in this category.",
        });
        return;
      }
    }

    setBusyCat(cat.id);
    setFeedback(null);

    try {
      const body: Record<string, unknown> = {
        category_id: cat.id,
        reason: draft.reason,
      };
      if (cat.category_type === "MEMBER") {
        body.target_discord_id = draft.targetMember?.discord_id ?? "";
      } else if (cat.category_type === "DUO") {
        body.duo_member_1_id = draft.duo1?.discord_id ?? "";
        body.duo_member_2_id = draft.duo2?.discord_id ?? "";
      } else {
        body.custom_value = resolvedCustomValue;
      }

      const res = await fetch("/api/nominations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json();

      if (!res.ok) {
        setFeedback({
          catId: cat.id,
          type: "err",
          msg: json.error || "Failed to add nomination.",
        });
        return;
      }

      const created = json.nomination as Nomination;
      setNominationsByCat((prev) => ({
        ...prev,
        [cat.id]: [...(prev[cat.id] ?? []), created],
      }));
      setReasonEdits((prev) => ({
        ...prev,
        [created.id]: created.reason ?? "",
      }));
      setDrafts((prev) => ({
        ...prev,
        [cat.id]: EMPTY_DRAFT,
      }));
      setFeedback({
        catId: cat.id,
        type: "ok",
        msg: "Nomination added!",
      });
    } finally {
      setBusyCat(null);
    }
  };

  const handleSaveReason = async (nom: Nomination) => {
    const prevReason = nom.reason ?? "";
    const nextReason = reasonEdits[nom.id] ?? "";
    setFeedback(null);

    // Optimistically update reason immediately
    setNominationsByCat((prev) => ({
      ...prev,
      [nom.category_id]: (prev[nom.category_id] ?? []).map((item) =>
        item.id === nom.id ? { ...item, reason: nextReason } : item
      ),
    }));
    setFeedback({
      catId: nom.category_id,
      type: "ok",
      msg: "Context note saved!",
    });

    try {
      const res = await fetch("/api/nominations", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: nom.id,
          reason: nextReason,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setNominationsByCat((prev) => ({
          ...prev,
          [nom.category_id]: (prev[nom.category_id] ?? []).map((item) =>
            item.id === nom.id ? { ...item, reason: prevReason } : item
          ),
        }));
        setFeedback({
          catId: nom.category_id,
          type: "err",
          msg: json.error || "Failed to update reason.",
        });
        return;
      }
      const updated = json.nomination as Nomination;
      setNominationsByCat((prev) => ({
        ...prev,
        [nom.category_id]: (prev[nom.category_id] ?? []).map((item) =>
          item.id === nom.id ? updated : item
        ),
      }));
    } catch {
      setNominationsByCat((prev) => ({
        ...prev,
        [nom.category_id]: (prev[nom.category_id] ?? []).map((item) =>
          item.id === nom.id ? { ...item, reason: prevReason } : item
        ),
      }));
      setFeedback({
        catId: nom.category_id,
        type: "err",
        msg: "Failed to update reason.",
      });
    }
  };

  const handleRemoveNomination = async (nom: Nomination) => {
    const prevList = nominationsByCat[nom.category_id] ?? [];
    setFeedback(null);

    // Optimistically remove immediately for zero perceived lag
    setNominationsByCat((prev) => ({
      ...prev,
      [nom.category_id]: (prev[nom.category_id] ?? []).filter(
        (item) => item.id !== nom.id
      ),
    }));
    setFeedback({
      catId: nom.category_id,
      type: "ok",
      msg: "Nomination removed.",
    });

    try {
      const res = await fetch(
        `/api/nominations?id=${encodeURIComponent(nom.id)}`,
        { method: "DELETE" }
      );
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        setNominationsByCat((prev) => ({
          ...prev,
          [nom.category_id]: prevList,
        }));
        setFeedback({
          catId: nom.category_id,
          type: "err",
          msg: json.error || "Failed to remove nomination.",
        });
      }
    } catch {
      setNominationsByCat((prev) => ({
        ...prev,
        [nom.category_id]: prevList,
      }));
      setFeedback({
        catId: nom.category_id,
        type: "err",
        msg: "Failed to remove nomination.",
      });
    }
  };

  const categoriesStartedCount = Object.values(nominationsByCat).filter(
    (list) => list.length > 0
  ).length;
  const totalSubmittedCount = Object.values(nominationsByCat).reduce(
    (acc, list) => acc + list.length,
    0
  );
  const progressRatio = Math.min(
    1,
    categoriesStartedCount / Math.max(1, categories.length)
  );

  return (
    <PageReveal className="mx-auto max-w-[1380px] px-4 py-8 sm:py-10 space-y-6">
      {/* Page Sub-Header Band */}
      <div className="glass-card-gold rounded-3xl p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <img
              src="/logos/mywav-horizontal.png"
              alt="WAV Malaysia"
              className="h-7 sm:h-8 w-auto object-contain opacity-95"
            />
            <span className="inline-flex items-center gap-1.5 rounded-full border border-gold-400/35 bg-gold-500/12 px-3 py-0.5 text-[11px] font-bold uppercase tracking-[0.16em] text-gold-300">
              <Award className="h-3.5 w-3.5" />
              Phase 1 · Nominates
            </span>
          </div>

          <h1 className="font-display text-2xl sm:text-4xl font-extrabold text-white">
            Nominate Your MYWAV 2026 Icons
          </h1>

          <p className="text-xs sm:text-sm text-zinc-300 max-w-2xl leading-relaxed">
            Submit up to <strong className="text-white">3 distinct nominees</strong>{" "}
            per category (up to <strong className="text-white">2 normalized pairs</strong>{" "}
            for Best Duo). Every pick carries equal weight (1 count each) and stays{" "}
            <strong className="text-gold-200">
              editable anytime until Phase 1 closes — no daily reset
            </strong>
            .
          </p>
        </div>

        {/* Crisp Progress Telemetry Box */}
        <div className="rounded-2xl border border-gold-400/30 bg-white/[0.04] px-5 py-4 min-w-[235px] space-y-2 shrink-0">
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-[10px] font-semibold uppercase tracking-widest text-zinc-400">
              Progress
            </span>
            <span className="font-mono text-xs font-semibold tabular-nums text-gold-200">
              {totalSubmittedCount} picks
            </span>
          </div>
          <div className="font-mono text-2xl font-extrabold tabular-nums text-gold-300 leading-none">
            {categoriesStartedCount} / {categories.length}
          </div>
          <div className="text-[11px] text-zinc-400">Categories Started</div>
          <div className="pt-1">
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full w-full origin-left rounded-full bg-gradient-to-r from-gold-500 to-gold-300 transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]"
                style={{
                  transform: `scaleX(${progressRatio})`,
                }}
              />
            </div>
          </div>
        </div>
      </div>

      {!isPhase1 && (
        <div className="flex items-center gap-3 rounded-2xl border border-amber-400/35 bg-amber-500/10 px-4 py-3.5 text-xs sm:text-sm text-amber-200">
          <Lock className="h-4 w-4 shrink-0" />
          <span>
            Phase 1 nominations are closed. Admins are reviewing nominee
            eligibility and selecting the final Top 5 nominees per category
            before deploying Voting. You can view your submitted picks below.
          </span>
        </div>
      )}

      {/* macOS Segmented Filter Toolbar */}
      <div className="segmented-track flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 rounded-2xl p-2">
        <div className="flex flex-wrap items-center gap-1">
          <SegmentedControl
            layoutId="nom-tier-pill"
            value={activeTier}
            onChange={(val) => setActiveTier(val)}
            options={[
              { value: "ALL", label: `All (${categories.length})` },
              { value: "TIER_1", label: "Special" },
              { value: "TIER_2", label: "Bonsang" },
              { value: "TIER_3", label: "Daesang" },
            ]}
          />

          <div className="hidden sm:block h-4 w-px bg-white/[0.1] mx-1.5" />

          <SegmentedControl
            layoutId="nom-status-pill"
            variant="neutral"
            size="sm"
            value={statusFilter}
            onChange={(val) => setStatusFilter(val)}
            options={[
              { value: "ALL", label: "Any Status" },
              { value: "REMAINING", label: "Slots Left" },
              { value: "STARTED", label: "Started" },
            ]}
          />
        </div>

        <div className="relative w-full lg:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter categories..."
            className="h-8 w-full rounded-full border border-white/[0.09] bg-white/[0.04] pl-8 pr-7 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-gold-400/60 focus:bg-white/[0.06] focus:outline-none focus:ring-2 focus:ring-gold-400/20 transition-[border-color,background-color] duration-150"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white pressable"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="panel-card rounded-2xl p-5 space-y-4 h-64 skeleton-pulse"
            >
              <div className="flex items-start justify-between border-b border-white/[0.07] pb-3.5">
                <div className="space-y-2 flex-1">
                  <div className="h-4 w-32 rounded-full bg-white/[0.08]" />
                  <div className="h-5 w-52 rounded-lg bg-white/[0.1]" />
                </div>
                <div className="h-6 w-14 rounded-full bg-white/[0.08]" />
              </div>
              <div className="h-24 rounded-2xl bg-white/[0.04]" />
            </div>
          ))}
        </div>
      ) : visibleCategories.length === 0 ? (
        <div className="panel-card rounded-2xl p-10 text-center space-y-3">
          <p className="text-sm text-zinc-300">
            No categories match your current filter.
          </p>
          <button
            type="button"
            onClick={() => {
              setActiveTier("ALL");
              setStatusFilter("ALL");
              setSearchQuery("");
            }}
            className="btn-glass inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold focus-ring"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {visibleCategories.map((cat) => {
            const savedList = nominationsByCat[cat.id] ?? [];
            const maxSlots = getMaxNominationsForCategory(cat.category_type);
            const slotsFull = savedList.length >= maxSlots;
            const draft = getDraft(cat.id);
            const tierMeta = TIER_META[cat.tier];
            const isAdding = busyCat === cat.id;
            const catFeedback = feedback?.catId === cat.id ? feedback : null;

            const predefined = getPredefinedCategoryConfig(cat);
            const excludedMemberIds = exclusionsByCat[cat.id]?.members;
            const existingPairKeys = exclusionsByCat[cat.id]?.pairs;
            const existingCustomNorms = exclusionsByCat[cat.id]?.customs;

            return (
              <div
                key={cat.id}
                className={cn(
                  "panel-card rounded-2xl p-5 flex flex-col justify-between gap-4 transition-[border-color] duration-150 ease-out",
                  slotsFull
                    ? "border-emerald-400/35"
                    : savedList.length > 0
                      ? "border-gold-400/25"
                      : ""
                )}
              >
                <div className="space-y-4">
                  {/* Category Header */}
                  <div className="flex items-start justify-between gap-3 border-b border-white/[0.07] pb-3.5">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[11px] font-bold tabular-nums text-gold-300">
                          #{String(cat.sort_order).padStart(2, "0")}
                        </span>
                        <span
                          className={cn(
                            "rounded-full border px-2 py-0.5 text-[10px] font-semibold tracking-wider",
                            tierMeta.badgeClass
                          )}
                        >
                          {tierMeta.shortName}
                        </span>
                        <span className="rounded border border-white/[0.08] bg-[#171720] px-1.5 py-0.5 text-[10px] font-medium text-zinc-400">
                          {predefined
                            ? predefined.allowCustomOther
                              ? "SELECT / CUSTOM"
                              : "SELECT LIST"
                            : cat.category_type}
                        </span>
                      </div>
                      <h2 className="mt-2 font-display text-base sm:text-lg font-bold text-white">
                        {cat.name}
                      </h2>
                      <p className="mt-0.5 text-xs text-zinc-400">
                        {cat.description}
                      </p>
                    </div>

                    <span
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[11px] font-semibold tabular-nums shrink-0",
                        slotsFull
                          ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-300"
                          : savedList.length > 0
                            ? "border-gold-400/40 bg-gold-500/15 text-gold-300"
                            : "border-white/[0.1] bg-[#171720] text-zinc-400"
                      )}
                    >
                      {savedList.length > 0 && (
                        <CheckCircle2 className="h-3 w-3" />
                      )}
                      {savedList.length}/{maxSlots}
                    </span>
                  </div>

                  {/* Existing Saved Nominations List */}
                  {savedList.length > 0 && (
                    <div className="divide-y divide-white/[0.06] overflow-hidden rounded-2xl border border-white/[0.08] bg-white/[0.025]">
                      <AnimatePresence initial={false}>
                        {savedList.map((nom, idx) => {
                          const nomBusy = busyNomId === nom.id;
                          const reasonDraft = reasonEdits[nom.id] ?? "";
                          const reasonDirty =
                            reasonDraft.trim() !== (nom.reason ?? "").trim();

                          return (
                            <motion.div
                              key={nom.id}
                              initial={{ opacity: 0, y: 4 }}
                              animate={{ opacity: 1, y: 0 }}
                              exit={{ opacity: 0, y: -4 }}
                              transition={{ duration: DURATIONS.fast, ease: MAC_EASE }}
                              className="p-3.5 space-y-2.5"
                            >
                            <div className="flex items-center justify-between gap-2.5">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <span className="font-mono text-[11px] font-bold tabular-nums text-gold-300 shrink-0">
                                  #{idx + 1}
                                </span>

                                {cat.category_type === "MEMBER" &&
                                  nom.target_member && (
                                    <>
                                      <MemberAvatar
                                        src={nom.target_member.avatar_url}
                                        discordId={nom.target_member.discord_id}
                                        alt={nom.target_member.display_name}
                                        size={256}
                                        className="h-8 w-8 rounded-full border border-gold-400/40 shrink-0"
                                      />
                                      <div className="min-w-0">
                                        <div className="text-xs font-bold text-white truncate">
                                          {nom.target_member.display_name}
                                        </div>
                                        <div className="text-[11px] text-zinc-400 truncate">
                                          @{nom.target_member.username}
                                        </div>
                                      </div>
                                    </>
                                  )}

                                {cat.category_type === "DUO" && (
                                  <>
                                    <div className="flex items-center -space-x-2 shrink-0">
                                      <MemberAvatar
                                        src={nom.duo_member_1?.avatar_url}
                                        discordId={nom.duo_member_1_id}
                                        alt={
                                          nom.duo_member_1?.display_name ??
                                          "Member 1"
                                        }
                                        size={256}
                                        className="h-7 w-7 rounded-full border border-fuchsia-400/50"
                                      />
                                      <MemberAvatar
                                        src={nom.duo_member_2?.avatar_url}
                                        discordId={nom.duo_member_2_id}
                                        alt={
                                          nom.duo_member_2?.display_name ??
                                          "Member 2"
                                        }
                                        size={256}
                                        className="h-7 w-7 rounded-full border border-fuchsia-400/50"
                                      />
                                    </div>
                                    <div className="min-w-0">
                                      <div className="text-xs font-bold text-white truncate">
                                        {nom.duo_member_1?.display_name ??
                                          nom.duo_member_1_id}{" "}
                                        ×{" "}
                                        {nom.duo_member_2?.display_name ??
                                          nom.duo_member_2_id}
                                      </div>
                                      <div className="text-[11px] text-zinc-400 truncate">
                                        @{nom.duo_member_1?.username ?? ""}{" "}
                                        &amp; @
                                        {nom.duo_member_2?.username ?? ""}
                                      </div>
                                    </div>
                                  </>
                                )}

                                {cat.category_type === "CUSTOM" && (
                                  <div className="min-w-0">
                                    <div className="text-xs font-bold text-white break-words leading-snug">
                                      {nom.custom_value}
                                    </div>
                                    <div className="text-[10px] text-zinc-400">
                                      Equal weight (1 count)
                                    </div>
                                  </div>
                                )}
                              </div>

                              {isPhase1 && (
                                <button
                                  type="button"
                                  disabled={nomBusy}
                                  onClick={() => handleRemoveNomination(nom)}
                                  className="rounded-full border border-white/[0.09] bg-white/[0.04] p-1.5 text-zinc-400 hover:border-rose-400/40 hover:text-rose-300 pressable shrink-0 focus-ring"
                                  title="Remove nomination"
                                >
                                  {nomBusy ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  ) : (
                                    <Trash2 className="h-3.5 w-3.5" />
                                  )}
                                </button>
                              )}
                            </div>

                            {/* Editable Context Reason */}
                            <div className="flex items-center gap-2">
                              <input
                                type="text"
                                maxLength={240}
                                disabled={!isPhase1 || nomBusy}
                                value={reasonDraft}
                                onChange={(e) =>
                                  setReasonEdits((prev) => ({
                                    ...prev,
                                    [nom.id]: e.target.value,
                                  }))
                                }
                                placeholder="Optional reason / iconic moment..."
                                className="input-apple flex-1 px-3 py-1.5 text-[11px] disabled:opacity-60"
                              />
                              {isPhase1 && reasonDirty && (
                                <button
                                  type="button"
                                  disabled={nomBusy}
                                  onClick={() => handleSaveReason(nom)}
                                  className="inline-flex items-center gap-1 rounded-full border border-gold-400/40 bg-gold-500/15 px-3 py-1.5 text-[11px] font-semibold text-gold-300 hover:bg-gold-500/25 pressable shrink-0 focus-ring"
                                >
                                  <Save className="h-3 w-3" />
                                  Save
                                </button>
                              )}
                            </div>
                            </motion.div>
                          );
                        })}
                      </AnimatePresence>
                    </div>
                  )}

                  {/* Add Nomination Form (when Phase 1 is open & slots remain) */}
                  {isPhase1 && !slotsFull && (
                    <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-4 space-y-3">
                      <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                        <span>
                          Add Pick #{savedList.length + 1} of {maxSlots} · 1 count
                        </span>
                        {cat.category_type === "DUO" && (
                          <span className="inline-flex items-center gap-1 text-fuchsia-300">
                            <Users className="h-3 w-3" />
                            Max 2 pairs
                          </span>
                        )}
                      </div>

                      {cat.category_type === "MEMBER" && (
                        <MemberSearchSelect
                          value={draft.targetMember}
                          onSelect={(m) =>
                            updateDraft(cat.id, { targetMember: m })
                          }
                          excludeDiscordIds={excludedMemberIds}
                          highlight2026Rookie={
                            cat.slug === "best-rookie-new-wav"
                          }
                          disabled={isAdding}
                        />
                      )}

                      {cat.category_type === "DUO" && (
                        <DuoSearchSelect
                          member1={draft.duo1}
                          member2={draft.duo2}
                          existingPairKeys={existingPairKeys}
                          onChange={(m1, m2) =>
                            updateDraft(cat.id, { duo1: m1, duo2: m2 })
                          }
                          disabled={isAdding}
                        />
                      )}

                      {cat.category_type === "CUSTOM" &&
                        (predefined ? (
                          <PredefinedOptionSelect
                            options={predefined.options}
                            value={draft.customValue}
                            existingNormalizedValues={existingCustomNorms}
                            onChange={(val) =>
                              updateDraft(cat.id, { customValue: val })
                            }
                            disabled={isAdding}
                            label={predefined.selectLabel}
                            filterPlaceholder={predefined.filterPlaceholder}
                            allowCustomOther={predefined.allowCustomOther}
                            otherOptionLabel={predefined.otherOptionLabel}
                            otherInputPlaceholder={
                              predefined.otherInputPlaceholder
                            }
                          />
                        ) : (
                          <CustomNominationInput
                            categoryId={cat.id}
                            categorySlug={cat.slug}
                            value={draft.customValue}
                            existingNormalizedValues={existingCustomNorms}
                            suggestionsOverride={
                              suggestionsByCat[cat.id] ?? EMPTY_SUGGESTIONS
                            }
                            onChange={(val) =>
                              updateDraft(cat.id, { customValue: val })
                            }
                            disabled={isAdding}
                          />
                        ))}

                      <input
                        type="text"
                        maxLength={240}
                        disabled={isAdding}
                        value={draft.reason}
                        onChange={(e) =>
                          updateDraft(cat.id, { reason: e.target.value })
                        }
                        placeholder="Optional reason / iconic moment context..."
                        className="input-apple h-9 w-full px-3 text-xs"
                      />

                      <div className="flex justify-end">
                        <button
                          type="button"
                          disabled={isAdding}
                          onClick={() => handleAddNomination(cat)}
                          className="btn-gold inline-flex items-center gap-1.5 rounded-full px-4.5 py-2 text-xs"
                        >
                          {isAdding ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Plus className="h-3.5 w-3.5" />
                          )}
                          Add Nomination
                        </button>
                      </div>
                    </div>
                  )}

                  {isPhase1 && slotsFull && (
                    <div className="rounded-xl border border-emerald-400/25 bg-emerald-500/[0.07] px-3.5 py-2.5 text-[11px] text-emerald-200/90">
                      All {maxSlots}/{maxSlots} equal-weight slots filled —
                      remove a pick above anytime before Phase 1 closes to swap.
                    </div>
                  )}
                </div>

                {/* Feedback Footer */}
                <AnimatePresence>
                  {catFeedback && (
                    <motion.div
                      key={`${catFeedback.catId}-${catFeedback.msg}`}
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -3 }}
                      transition={{ duration: DURATIONS.micro, ease: MAC_EASE }}
                      className="pt-2.5 border-t border-white/[0.06] text-xs"
                    >
                      <span
                        className={
                          catFeedback.type === "ok"
                            ? "text-emerald-300"
                            : "text-rose-300"
                        }
                      >
                        {catFeedback.msg}
                      </span>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}
        </div>
      )}
    </PageReveal>
  );
}
