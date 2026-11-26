"use client";

import { useEffect, useState } from "react";
import {
  Award,
  CheckCircle2,
  Loader2,
  Lock,
  Save,
  Trash2,
} from "lucide-react";
import { TIER_META } from "@/lib/constants";
import { AuthGateCard } from "@/components/AuthGateCard";
import { MemberSearchSelect } from "@/components/nominate/MemberSearchSelect";
import { DuoSearchSelect } from "@/components/nominate/DuoSearchSelect";
import { CustomNominationInput } from "@/components/nominate/CustomNominationInput";
import { cn } from "@/lib/utils";
import type {
  Category,
  CategoryTier,
  EventPhase,
  Nomination,
  ServerMember,
  SessionContextData,
} from "@/types/database";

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

export function NominationPortalClient({
  effectivePhase,
  categories,
  session,
}: NominationPortalClientProps) {
  const [activeTier, setActiveTier] = useState<CategoryTier | "ALL">("ALL");
  const [nominationsMap, setNominationsMap] = useState<
    Record<number, Nomination>
  >({});
  const [drafts, setDrafts] = useState<Record<number, DraftState>>({});
  const [loading, setLoading] = useState(true);
  const [savingCat, setSavingCat] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{
    catId: number;
    type: "ok" | "err";
    msg: string;
  } | null>(null);

  const isPhase1 = effectivePhase === "PHASE_1_NOMINATION";

  useEffect(() => {
    if (!session.isVerifiedMember) {
      setLoading(false);
      return;
    }

    (async () => {
      try {
        const res = await fetch("/api/nominations");
        if (!res.ok) return;
        const data = await res.json();
        const noms = (data.nominations ?? []) as Nomination[];
        const map: Record<number, Nomination> = {};
        const initialDrafts: Record<number, DraftState> = {};

        for (const n of noms) {
          map[n.category_id] = n;
          initialDrafts[n.category_id] = {
            targetMember: n.target_member ?? null,
            duo1: n.duo_member_1 ?? null,
            duo2: n.duo_member_2 ?? null,
            customValue: n.custom_value ?? "",
            reason: n.reason ?? "",
          };
        }
        setNominationsMap(map);
        setDrafts(initialDrafts);
      } finally {
        setLoading(false);
      }
    })();
  }, [session.isVerifiedMember]);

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

  const getDraft = (catId: number): DraftState =>
    drafts[catId] ?? {
      targetMember: null,
      duo1: null,
      duo2: null,
      customValue: "",
      reason: "",
    };

  const updateDraft = (catId: number, patch: Partial<DraftState>) => {
    setDrafts((prev) => ({
      ...prev,
      [catId]: { ...getDraft(catId), ...patch },
    }));
  };

  const handleSave = async (cat: Category) => {
    const draft = getDraft(cat.id);
    setSavingCat(cat.id);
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
        body.custom_value = draft.customValue;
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
          msg: json.error || "Failed to save nomination.",
        });
        return;
      }

      setNominationsMap((prev) => ({
        ...prev,
        [cat.id]: json.nomination,
      }));
      setFeedback({
        catId: cat.id,
        type: "ok",
        msg: "Nomination saved!",
      });
    } finally {
      setSavingCat(null);
    }
  };

  const handleDelete = async (catId: number) => {
    setSavingCat(catId);
    setFeedback(null);
    try {
      const res = await fetch(`/api/nominations?category_id=${catId}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setNominationsMap((prev) => {
          const next = { ...prev };
          delete next[catId];
          return next;
        });
        setDrafts((prev) => ({
          ...prev,
          [catId]: {
            targetMember: null,
            duo1: null,
            duo2: null,
            customValue: "",
            reason: "",
          },
        }));
        setFeedback({
          catId,
          type: "ok",
          msg: "Nomination cleared.",
        });
      }
    } finally {
      setSavingCat(null);
    }
  };

  const completedCount = Object.keys(nominationsMap).length;
  const visibleCategories =
    activeTier === "ALL"
      ? categories
      : categories.filter((c) => c.tier === activeTier);

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 space-y-8">
      {/* Header Banner */}
      <div className="glass-card-gold rounded-3xl p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center gap-3">
            <img
              src="/logos/mywav-horizontal.png"
              alt="WAV Malaysia"
              className="h-8 sm:h-9 w-auto object-contain opacity-95"
            />
            <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.2em] text-gold-300">
              <Award className="h-4 w-4" />
              Phase 1 · Nominates
            </span>
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-white">
            Nominate Your MYWAV 2026 Icons
          </h1>
          <p className="text-sm text-slate-300 max-w-2xl">
            Submit 1 nomination per category across the Malaysian WAV Community.
            Search members by display name or Discord handle, pair duos
            automatically, or pick from existing community suggestions.
          </p>
        </div>

        <div className="rounded-2xl border border-gold-400/35 bg-black/40 px-5 py-4 min-w-[210px] text-center">
          <div className="font-mono text-2xl font-extrabold text-gold-300">
            {completedCount} / {categories.length}
          </div>
          <div className="text-xs text-slate-400 mt-1">
            Categories Nominated
          </div>
          <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-gradient-to-r from-gold-500 to-gold-300 transition-all"
              style={{
                width: `${Math.round(
                  (completedCount / Math.max(1, categories.length)) * 100
                )}%`,
              }}
            />
          </div>
        </div>
      </div>

      {!isPhase1 && (
        <div className="flex items-center gap-3 rounded-2xl border border-amber-400/40 bg-amber-500/10 px-5 py-4 text-sm text-amber-200">
          <Lock className="h-5 w-5 shrink-0" />
          <span>
            Phase 1 nominations are currently locked. You can view your
            submitted nominations below, but edits are disabled.
          </span>
        </div>
      )}

      {/* Tier Filter Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { key: "ALL", label: `All (${categories.length})` },
          { key: "TIER_1", label: "Tier 1 · Special & Community" },
          { key: "TIER_2", label: "Tier 2 · MYWAV Bonsang" },
          { key: "TIER_3", label: "Tier 3 · MYWAV Daesang" },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setActiveTier(tab.key as CategoryTier | "ALL")}
            className={cn(
              "rounded-xl border px-4 py-2 text-xs sm:text-sm font-semibold transition",
              activeTier === tab.key
                ? "border-gold-400/60 bg-gold-500/15 text-gold-300"
                : "border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/[0.08]"
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-20 text-slate-400 gap-2">
          <Loader2 className="h-5 w-5 animate-spin text-gold-300" />
          <span>Loading your nominations...</span>
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-2">
          {visibleCategories.map((cat) => {
            const saved = nominationsMap[cat.id];
            const draft = getDraft(cat.id);
            const tierMeta = TIER_META[cat.tier];
            const isSaving = savingCat === cat.id;
            const catFeedback =
              feedback?.catId === cat.id ? feedback : null;

            return (
              <div
                key={cat.id}
                className={cn(
                  "glass-card rounded-2xl p-5 flex flex-col justify-between gap-4 transition",
                  saved && "border-emerald-400/35"
                )}
              >
                <div className="space-y-4">
                  {/* Category Header */}
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-gold-300">
                          #{String(cat.sort_order).padStart(2, "0")}
                        </span>
                        <span
                          className={cn(
                            "rounded-full border px-2 py-0.5 text-[10px] font-bold tracking-wider",
                            tierMeta.badgeClass
                          )}
                        >
                          {cat.tier.replace("_", " ")}
                        </span>
                      </div>
                      <h2 className="mt-1.5 font-display text-lg font-bold text-white">
                        {cat.name}
                      </h2>
                      <p className="text-xs text-slate-400">{cat.description}</p>
                    </div>

                    {saved && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 shrink-0">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Saved
                      </span>
                    )}
                  </div>

                  {/* Input by Category Type */}
                  {cat.category_type === "MEMBER" && (
                    <MemberSearchSelect
                      value={draft.targetMember}
                      onSelect={(m) => updateDraft(cat.id, { targetMember: m })}
                      highlight2026Rookie={
                        cat.slug === "best-rookie-new-wav"
                      }
                      disabled={!isPhase1 || isSaving}
                    />
                  )}

                  {cat.category_type === "DUO" && (
                    <DuoSearchSelect
                      member1={draft.duo1}
                      member2={draft.duo2}
                      onChange={(m1, m2) =>
                        updateDraft(cat.id, { duo1: m1, duo2: m2 })
                      }
                      disabled={!isPhase1 || isSaving}
                    />
                  )}

                  {cat.category_type === "CUSTOM" && (
                    <CustomNominationInput
                      categoryId={cat.id}
                      value={draft.customValue}
                      onChange={(val) =>
                        updateDraft(cat.id, { customValue: val })
                      }
                      disabled={!isPhase1 || isSaving}
                    />
                  )}

                  {/* Optional Reason / Context */}
                  <div>
                    <input
                      type="text"
                      maxLength={240}
                      disabled={!isPhase1 || isSaving}
                      value={draft.reason}
                      onChange={(e) =>
                        updateDraft(cat.id, { reason: e.target.value })
                      }
                      placeholder="Optional reason / iconic moment context..."
                      className="w-full rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2 text-xs text-slate-200 placeholder:text-slate-500 focus:border-gold-400/50 focus:outline-none disabled:opacity-50"
                    />
                  </div>
                </div>

                {/* Action Row */}
                <div className="flex items-center justify-between gap-3 pt-2 border-t border-white/[0.06]">
                  <div className="text-xs min-h-[16px]">
                    {catFeedback && (
                      <span
                        className={
                          catFeedback.type === "ok"
                            ? "text-emerald-300"
                            : "text-rose-300"
                        }
                      >
                        {catFeedback.msg}
                      </span>
                    )}
                  </div>

                  {isPhase1 && (
                    <div className="flex items-center gap-2">
                      {saved && (
                        <button
                          type="button"
                          disabled={isSaving}
                          onClick={() => handleDelete(cat.id)}
                          className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-medium text-slate-300 hover:border-rose-400/40 hover:text-rose-300 transition"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Clear
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() => handleSave(cat)}
                        className="btn-gold inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs"
                      >
                        {isSaving ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Save className="h-3.5 w-3.5" />
                        )}
                        {saved ? "Update" : "Submit"}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
