"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  Crown,
  Medal,
  Radio,
  RotateCcw,
  Search,
  Sparkles,
  Star,
  Trophy,
  X,
} from "lucide-react";
import { PHASE_META, TIER_META } from "@/lib/constants";
import { CountdownClock } from "@/components/CountdownClock";
import { MemberAvatar } from "@/components/MemberAvatar";
import { cn } from "@/lib/utils";
import type {
  Category,
  CategoryTier,
  EventPhase,
  OfficialNominee,
  SessionContextData,
  SiteSettings,
} from "@/types/database";

interface CeremonyHubClientProps {
  settings: SiteSettings;
  effectivePhase: EventPhase;
  categories: Category[];
  nominees: OfficialNominee[];
  session: SessionContextData;
}

const TIERS: CategoryTier[] = ["TIER_1", "TIER_2", "TIER_3"];

const TIER_ICONS: Record<CategoryTier, typeof Star> = {
  TIER_1: Star,
  TIER_2: Medal,
  TIER_3: Crown,
};

export function CeremonyHubClient({
  settings,
  effectivePhase,
  categories,
  nominees,
  session,
}: CeremonyHubClientProps) {
  const [tierFilter, setTierFilter] = useState<CategoryTier | "ALL">("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const isCeremony = effectivePhase === "PHASE_5_CEREMONY";
  const phaseMeta = PHASE_META[effectivePhase];

  const visibleTiers =
    tierFilter === "ALL" ? TIERS : TIERS.filter((t) => t === tierFilter);

  const filteredCategories = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return categories.filter((c) => {
      if (tierFilter !== "ALL" && c.tier !== tierFilter) return false;
      if (q) {
        const hay = `${c.name} ${c.description} ${c.slug}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [categories, tierFilter, searchQuery]);

  return (
    <div className="mx-auto max-w-[1380px] px-4 py-8 sm:py-10 space-y-8">
      {/* Ceremony Hero */}
      <section className="glass-card-gold rounded-3xl p-6 sm:p-10 flex flex-col lg:flex-row lg:items-center justify-between gap-8">
        <div className="space-y-3.5">
          <img
            src="/logos/mywav-horizontal.png"
            alt="WAV Malaysia"
            className="h-9 sm:h-11 w-auto object-contain opacity-95"
          />
          <div className="inline-flex items-center gap-2 rounded-full border border-gold-400/35 bg-gold-500/12 px-3 py-0.5 text-[11px] font-bold uppercase tracking-[0.16em] text-gold-300">
            <Trophy className="h-3.5 w-3.5" />
            Phase 3 · The Ceremony
          </div>

          <h1 className="font-display text-3xl sm:text-5xl font-extrabold text-white tracking-tight">
            {isCeremony
              ? "MYWAV Awards 2026 Live Ceremony"
              : "The Ceremony Stage Preview"}
          </h1>

          <p className="max-w-2xl text-sm sm:text-base text-zinc-300 leading-relaxed">
            {isCeremony
              ? "Voting is officially sealed! Join the Malaysian WAV Community Discord VC / Stage Channel as winners across all 24 categories are crowned live."
              : `Currently in ${phaseMeta.label}. Approved finalists will take the spotlight here during Phase 3 · The Ceremony.`}
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            {session.isAdmin && (
              <Link
                href="/live"
                className="btn-gold inline-flex items-center gap-2 rounded-full px-6 py-2.5 text-sm"
              >
                <Radio className="h-4 w-4" />
                Launch /live Presenter Stage
              </Link>
            )}
            <Link
              href={isCeremony ? "/" : "/vote"}
              className="btn-glass inline-flex items-center gap-2 rounded-full px-6 py-2.5 text-sm font-semibold focus-ring"
            >
              {isCeremony ? "Back to Overview" : "Go to Phase 2 Voting"}
            </Link>
          </div>
        </div>

        <div className="rounded-2xl border border-white/[0.1] bg-white/[0.04] p-5 min-w-[260px] space-y-3 shrink-0">
          <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.16em] text-gold-300">
            <Sparkles className="h-3.5 w-3.5" />
            Malaysian WAV Community
          </div>
          <CountdownClock
            targetIso={settings.phase_end_at}
            label="Stage Schedule (MYT)"
          />
          <p className="font-mono text-[11px] tabular-nums text-zinc-400">
            {nominees.length} approved finalists · {categories.length} awards
          </p>
        </div>
      </section>

      {/* Apple / HyperOS Segmented Tier & Search Toolbar */}
      <div className="segmented-track flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-2xl p-2">
        <div className="flex flex-wrap items-center gap-1">
          {[
            { key: "ALL" as const, label: `All Tiers (${categories.length})` },
            { key: "TIER_1" as const, label: "Special Awards (8)" },
            { key: "TIER_2" as const, label: "Bonsang Awards (9)" },
            { key: "TIER_3" as const, label: "Daesang Awards (7)" },
          ].map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setTierFilter(tab.key)}
              className={cn(
                "h-8 rounded-full px-3.5 text-xs font-medium transition-all duration-200 active:scale-[0.98] focus-ring",
                tierFilter === tab.key
                  ? "border border-gold-400/45 bg-gold-500/20 text-gold-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.1)]"
                  : "border border-transparent text-zinc-400 hover:bg-white/[0.05] hover:text-zinc-100"
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search categories..."
            className="h-8 w-full rounded-full border border-white/[0.09] bg-white/[0.04] pl-8 pr-7 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-gold-400/60 focus:bg-white/[0.06] focus:outline-none focus:ring-2 focus:ring-gold-400/20 transition-all"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Approved Finalists Showcase (Spoiler-Free) */}
      {filteredCategories.length === 0 ? (
        <div className="panel-card rounded-2xl p-10 text-center space-y-3">
          <p className="text-sm text-zinc-300">
            No ceremony categories match your search.
          </p>
          <button
            type="button"
            onClick={() => {
              setTierFilter("ALL");
              setSearchQuery("");
            }}
            className="btn-glass inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold focus-ring"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="space-y-10">
          {visibleTiers.map((tier) => {
            const meta = TIER_META[tier];
            const TierIcon = TIER_ICONS[tier];
            const tierCats = filteredCategories.filter((c) => c.tier === tier);
            if (tierCats.length === 0) return null;

            return (
              <section key={tier} className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-3">
                  <span
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-full border px-3 py-0.5 text-[11px] font-bold tracking-[0.16em]",
                      meta.badgeClass
                    )}
                  >
                    <TierIcon className="h-3.5 w-3.5" />
                    {meta.label}
                  </span>
                  <span className="text-xs text-zinc-400">{meta.subtitle}</span>
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                  {tierCats.map((cat) => {
                    const catNoms = nominees.filter(
                      (n) => n.category_id === cat.id
                    );

                    return (
                      <div
                        key={cat.id}
                        className="panel-card rounded-2xl p-5 space-y-4"
                      >
                        <div className="border-b border-white/[0.07] pb-3">
                          <span className="font-mono text-[11px] font-bold tabular-nums text-gold-300">
                            #{String(cat.sort_order).padStart(2, "0")} ·{" "}
                            {cat.category_type}
                          </span>
                          <h2 className="font-display text-lg font-bold text-white mt-0.5">
                            {cat.name}
                          </h2>
                          <p className="text-xs text-zinc-400">
                            {cat.description}
                          </p>
                        </div>

                        {catNoms.length === 0 ? (
                          <div className="rounded-xl border border-dashed border-white/[0.1] py-6 text-center text-xs text-zinc-500">
                            Finalists will be revealed once approved by admins.
                          </div>
                        ) : (
                          <div className="grid gap-2.5 sm:grid-cols-2">
                            {catNoms.map((nom) => {
                              const isDuo =
                                nom.nominee_type === "DUO" &&
                                Boolean(
                                  nom.secondary_avatar_url || nom.duo_member_2_id
                                );
                              const primaryId =
                                nom.target_discord_id ?? nom.duo_member_1_id;
                              return (
                                <div
                                  key={nom.id}
                                  className="flex items-center gap-3 rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-2.5 hover:border-white/[0.16] transition"
                                >
                                  {isDuo ? (
                                    <div className="flex items-center -space-x-2 shrink-0">
                                      <MemberAvatar
                                        src={nom.avatar_url}
                                        discordId={primaryId}
                                        alt={nom.display_name}
                                        size={256}
                                        className="h-9 w-9 rounded-lg border border-gold-400/35"
                                      />
                                      <MemberAvatar
                                        src={nom.secondary_avatar_url}
                                        discordId={nom.duo_member_2_id}
                                        alt={nom.display_name}
                                        size={256}
                                        className="h-9 w-9 rounded-lg border border-gold-400/35"
                                      />
                                    </div>
                                  ) : (
                                    <MemberAvatar
                                      src={nom.avatar_url}
                                      discordId={primaryId}
                                      alt={nom.display_name}
                                      size={256}
                                      className="h-10 w-10 rounded-lg border border-gold-400/35 shrink-0"
                                    />
                                  )}
                                  <div className="min-w-0">
                                    <div className="text-xs font-bold text-white truncate">
                                      {nom.display_name}
                                    </div>
                                    {nom.subtitle && (
                                      <div className="text-[11px] text-zinc-400 truncate">
                                        {nom.subtitle}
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
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
