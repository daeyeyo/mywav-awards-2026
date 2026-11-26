"use client";

import { useState } from "react";
import Link from "next/link";
import { Crown, Medal, Radio, Sparkles, Star, Trophy } from "lucide-react";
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
  const isCeremony = effectivePhase === "PHASE_5_CEREMONY";
  const phaseMeta = PHASE_META[effectivePhase];

  const visibleTiers =
    tierFilter === "ALL" ? TIERS : TIERS.filter((t) => t === tierFilter);

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 space-y-10">
      {/* Ceremony Hero */}
      <section className="glass-card-gold rounded-3xl p-8 sm:p-10 flex flex-col lg:flex-row lg:items-center justify-between gap-8">
        <div className="space-y-3">
          <img
            src="/logos/mywav-horizontal.png"
            alt="WAV Malaysia"
            className="h-10 sm:h-12 w-auto object-contain opacity-95"
          />
          <div className="inline-flex items-center gap-2 rounded-full border border-gold-400/40 bg-gold-500/15 px-3.5 py-1 text-xs font-bold uppercase tracking-[0.2em] text-gold-300">
            <Trophy className="h-3.5 w-3.5" />
            Phase 3 · The Ceremony
          </div>

          <h1 className="font-display text-3xl sm:text-5xl font-extrabold text-white">
            {isCeremony
              ? "MYWAV Awards 2026 Live Ceremony"
              : "The Ceremony Stage Preview"}
          </h1>

          <p className="max-w-2xl text-sm sm:text-base text-slate-300 leading-relaxed">
            {isCeremony
              ? "Voting is officially sealed! Join the Malaysian WAV Community Discord VC / Stage Channel as winners across all 24 categories are crowned live."
              : `Currently in ${phaseMeta.label}. Approved finalists will take the spotlight here during Phase 3 · The Ceremony.`}
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            {session.isAdmin && (
              <Link
                href="/live"
                className="btn-gold inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm"
              >
                <Radio className="h-4 w-4" />
                Launch /live Presenter Stage
              </Link>
            )}
            <Link
              href={isCeremony ? "/" : "/vote"}
              className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/[0.05] px-5 py-3 text-sm font-semibold text-white hover:bg-white/10 transition"
            >
              {isCeremony ? "Back to Overview" : "Go to Phase 2 Voting"}
            </Link>
          </div>
        </div>

        <div className="rounded-2xl border border-white/10 bg-black/45 p-5 min-w-[260px] space-y-3">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-gold-300">
            <Sparkles className="h-4 w-4" />
            Malaysian WAV Community
          </div>
          <CountdownClock
            targetIso={settings.phase_end_at}
            label="Stage Schedule (MYT)"
          />
          <p className="text-[11px] text-slate-400">
            {nominees.length} approved finalists across {categories.length} awards
          </p>
        </div>
      </section>

      {/* Tier Filter */}
      <div className="flex flex-wrap gap-2">
        {[
          { key: "ALL" as const, label: "All Tiers (24)" },
          { key: "TIER_1" as const, label: "Special Awards (8)" },
          { key: "TIER_2" as const, label: "Bonsang Awards (9)" },
          { key: "TIER_3" as const, label: "Daesang Awards (7)" },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setTierFilter(tab.key)}
            className={cn(
              "rounded-xl border px-4 py-2 text-xs sm:text-sm font-semibold transition",
              tierFilter === tab.key
                ? "border-gold-400/60 bg-gold-500/15 text-gold-300"
                : "border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/[0.08]"
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Approved Finalists Showcase (Spoiler-Free) */}
      <div className="space-y-12">
        {visibleTiers.map((tier) => {
          const meta = TIER_META[tier];
          const TierIcon = TIER_ICONS[tier];
          const tierCats = categories.filter((c) => c.tier === tier);

          return (
            <section key={tier} className="space-y-5">
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <span
                  className={cn(
                    "inline-flex items-center gap-2 rounded-full border px-3.5 py-1 text-xs font-bold tracking-[0.18em]",
                    meta.badgeClass
                  )}
                >
                  <TierIcon className="h-3.5 w-3.5" />
                  {meta.label}
                </span>
                <span className="text-xs text-slate-400">{meta.subtitle}</span>
              </div>

              <div className="grid gap-5 md:grid-cols-2">
                {tierCats.map((cat) => {
                  const catNoms = nominees.filter(
                    (n) => n.category_id === cat.id
                  );

                  return (
                    <div
                      key={cat.id}
                      className="glass-card rounded-2xl p-5 space-y-4"
                    >
                      <div>
                        <span className="font-mono text-xs font-bold text-gold-300">
                          #{String(cat.sort_order).padStart(2, "0")} ·{" "}
                          {cat.category_type}
                        </span>
                        <h2 className="font-display text-lg font-bold text-white mt-0.5">
                          {cat.name}
                        </h2>
                        <p className="text-xs text-slate-400">
                          {cat.description}
                        </p>
                      </div>

                      {catNoms.length === 0 ? (
                        <div className="rounded-xl border border-dashed border-white/10 py-6 text-center text-xs text-slate-500">
                          Finalists will be revealed once approved by admins.
                        </div>
                      ) : (
                        <div className="grid gap-2.5 sm:grid-cols-2">
                          {catNoms.map((nom) => {
                            const primaryId =
                              nom.target_discord_id ?? nom.duo_member_1_id;
                            return (
                              <div
                                key={nom.id}
                                className="flex items-center gap-3 rounded-xl border border-white/10 bg-black/35 px-3 py-2.5"
                              >
                                <MemberAvatar
                                  src={nom.avatar_url}
                                  discordId={primaryId}
                                  alt={nom.display_name}
                                  size={256}
                                  className="h-11 w-11 rounded-xl border border-gold-400/35 shrink-0"
                                />
                                <div className="min-w-0">
                                  <div className="text-xs font-bold text-white truncate">
                                    {nom.display_name}
                                  </div>
                                  {nom.subtitle && (
                                    <div className="text-[11px] text-slate-400 truncate">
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
    </div>
  );
}
