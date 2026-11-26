"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import {
  ArrowRight,
  Award,
  CheckCircle2,
  Clock,
  Crown,
  Sparkles,
  Tv,
  Users,
  Vote,
} from "lucide-react";
import { PHASE_META, TIER_META } from "@/lib/constants";
import { PHASE_SEQUENCE, formatMytDateTime } from "@/lib/time";
import { CountdownClock } from "@/components/CountdownClock";
import { cn } from "@/lib/utils";
import type {
  Category,
  CategoryTier,
  EventPhase,
  SessionContextData,
  SiteSettings,
} from "@/types/database";

interface HomeClientProps {
  settings: SiteSettings;
  effectivePhase: EventPhase;
  categories: Category[];
  session: SessionContextData;
}

const TIERS: CategoryTier[] = ["TIER_1", "TIER_2", "TIER_3"];

export function HomeClient({
  settings,
  effectivePhase,
  categories,
  session,
}: HomeClientProps) {
  const phaseMeta = PHASE_META[effectivePhase];
  const currentIdx = PHASE_SEQUENCE.indexOf(effectivePhase);

  const primaryCta = (() => {
    switch (effectivePhase) {
      case "PHASE_1_NOMINATION":
        return {
          href: "/nominate",
          label: "Enter Nomination Portal",
          icon: Award,
        };
      case "PHASE_2_SHORTLISTING":
        return {
          href: session.isAdmin ? "/admin" : "/nominate",
          label: session.isAdmin
            ? "Open Moderation Workbench"
            : "View Nomination Status",
          icon: Clock,
        };
      case "PHASE_3_VOTING":
      case "PHASE_4_BLIND":
        return {
          href: "/vote",
          label: "Cast Your Daily Ballot",
          icon: Vote,
        };
      case "PHASE_5_CEREMONY":
        return {
          href: session.isAdmin ? "/live" : "/vote",
          label: session.isAdmin
            ? "Launch Live Presenter Stage"
            : "Ceremony Live Soon",
          icon: Tv,
        };
    }
  })();

  const CtaIcon = primaryCta.icon;

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:py-14 space-y-16">
      {/* Phase 5 Ceremony Live Soon Banner */}
      {effectivePhase === "PHASE_5_CEREMONY" && (
        <motion.div
          initial={{ opacity: 0, y: -12 }}
          animate={{ opacity: 1, y: 0 }}
          className="relative overflow-hidden rounded-2xl border border-gold-400/50 bg-gradient-to-r from-gold-500/20 via-amber-500/10 to-slate-200/10 p-5 sm:p-6 shadow-[0_0_40px_rgba(212,175,55,0.2)]"
        >
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-gold-400/50 bg-gold-500/20 animate-pulse-glow">
                <Tv className="h-6 w-6 text-gold-300" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="inline-block h-2 w-2 rounded-full bg-gold-300 animate-ping" />
                  <span className="text-xs font-bold uppercase tracking-[0.22em] text-gold-300">
                    Voting Closed · Grand Finale
                  </span>
                </div>
                <h2 className="font-display text-xl sm:text-2xl font-extrabold text-white">
                  Ceremony Live Soon on MYWAV Discord Stage!
                </h2>
              </div>
            </div>
            {session.isAdmin && (
              <Link
                href="/live"
                className="btn-gold inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm"
              >
                <Tv className="h-4 w-4" />
                Open /live Presenter Stage
              </Link>
            )}
          </div>
        </motion.div>
      )}

      {/* Hero Stage */}
      <section className="relative overflow-hidden rounded-3xl border border-white/10 glass-card p-8 sm:p-12 lg:p-14">
        <div className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-gold-500/10 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 left-12 h-72 w-72 rounded-full bg-slate-300/10 blur-3xl" />

        <div className="relative z-10 grid gap-10 lg:grid-cols-[1.25fr_0.75fr] lg:items-center">
          <div className="space-y-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-gold-400/35 bg-gold-500/10 px-4 py-1.5 text-xs font-semibold uppercase tracking-[0.2em] text-gold-300">
              <Sparkles className="h-3.5 w-3.5" />
              Malaysian tripleS WAV Community Honors
            </div>

            <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight leading-[1.08]">
              <span className="cosmo-holo-text">MYWAV AWARDS</span>
              <span className="block text-white mt-1">2026</span>
            </h1>

            <p className="max-w-2xl text-base sm:text-lg text-slate-300 leading-relaxed">
              From unforgettable VC chaos and Objekt whales to our Grand Daesang
              champions — nominate, shortlist, and vote daily across{" "}
              <span className="text-gold-300 font-semibold">
                24 community-curated categories
              </span>{" "}
              in Malaysia Time (UTC+8).
            </p>

            <div className="flex flex-wrap items-center gap-3.5 pt-2">
              <Link
                href={primaryCta.href}
                className="btn-gold inline-flex items-center gap-2.5 rounded-xl px-6 py-3.5 text-sm sm:text-base"
              >
                <CtaIcon className="h-4 w-4" />
                <span>{primaryCta.label}</span>
                <ArrowRight className="h-4 w-4" />
              </Link>

              <Link
                href="#categories"
                className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/[0.04] px-5 py-3.5 text-sm font-semibold text-slate-200 hover:bg-white/10 transition"
              >
                Explore 24 Categories
              </Link>
            </div>
          </div>

          {/* Right Live Phase & MYT Countdown Panel */}
          <div className="glass-card-gold rounded-2xl p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-white/10 pb-4">
              <div>
                <span className="text-[11px] font-semibold uppercase tracking-[0.2em] text-slate-400">
                  Active Stage
                </span>
                <h3 className="mt-0.5 font-display text-lg font-bold text-white">
                  {phaseMeta.label}
                </h3>
              </div>
              <Crown className="h-7 w-7 text-gold-300 shrink-0" />
            </div>

            <p className="text-xs text-slate-300 leading-relaxed">
              {phaseMeta.description}
            </p>

            <div className="rounded-xl border border-white/10 bg-black/30 p-4 space-y-2">
              <CountdownClock
                targetIso={settings.phase_end_at}
                label="Phase Countdown (Asia/Kuala_Lumpur)"
              />
              {settings.phase_end_at && (
                <p className="text-[11px] text-slate-400 pt-1">
                  Target: {formatMytDateTime(settings.phase_end_at)}
                </p>
              )}
            </div>

            <div className="flex items-center justify-between text-xs text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <Users className="h-3.5 w-3.5 text-gold-400" />
                Discord OAuth2 Verified
              </span>
              <span>
                {settings.auto_transition ? "Auto-Advance ON" : "Manual Control"}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* 5-Phase Event Roadmap */}
      <section className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <span className="text-xs font-bold uppercase tracking-[0.22em] text-gold-300">
              Event State Machine
            </span>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-white mt-1">
              Road to D-Day Ceremony
            </h2>
          </div>
          <p className="text-xs text-slate-400">
            All transitions & daily 00:00 ballot resets operate in UTC+8
          </p>
        </div>

        <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-5">
          {PHASE_SEQUENCE.map((phase, idx) => {
            const meta = PHASE_META[phase];
            const isCurrent = phase === effectivePhase;
            const isCompleted = idx < currentIdx;

            return (
              <div
                key={phase}
                className={cn(
                  "rounded-2xl border p-4 transition relative overflow-hidden",
                  isCurrent
                    ? "glass-card-gold border-gold-400/50"
                    : isCompleted
                      ? "glass-card border-emerald-400/25 opacity-85"
                      : "glass-card border-white/10 opacity-75"
                )}
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="font-mono text-xs font-bold text-gold-300">
                    PHASE {meta.code}
                  </span>
                  {isCurrent ? (
                    <span className="rounded-full bg-gold-500/20 px-2 py-0.5 text-[10px] font-bold text-gold-300">
                      LIVE
                    </span>
                  ) : isCompleted ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                  ) : null}
                </div>
                <h3 className="font-display text-sm font-bold text-white">
                  {meta.shortLabel}
                </h3>
                <p className="mt-1.5 text-xs text-slate-400 leading-relaxed">
                  {meta.description}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* All 24 Categories Grouped by Tier */}
      <section id="categories" className="space-y-10">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <span className="text-xs font-bold uppercase tracking-[0.22em] text-gold-300">
              Official Award Lineup
            </span>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-white mt-1">
              All 24 MYWAV 2026 Categories
            </h2>
          </div>
          <span className="text-xs text-slate-400">
            15 Member · 1 Duo · 8 Custom Categories
          </span>
        </div>

        <div className="space-y-10">
          {TIERS.map((tier) => {
            const meta = TIER_META[tier];
            const tierCats = categories.filter((c) => c.tier === tier);

            return (
              <div key={tier} className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
                  <div className="flex items-center gap-3">
                    <span
                      className={cn(
                        "rounded-full border px-3 py-1 text-[11px] font-bold tracking-[0.18em]",
                        meta.badgeClass
                      )}
                    >
                      {meta.label}
                    </span>
                    <span className="text-xs text-slate-400">
                      {meta.subtitle}
                    </span>
                  </div>
                </div>

                <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                  {tierCats.map((cat) => (
                    <div
                      key={cat.id}
                      className="glass-card rounded-2xl p-4 hover:border-gold-400/35 transition group"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <span className="font-mono text-xs font-bold text-slate-500 group-hover:text-gold-300 transition">
                          #{String(cat.sort_order).padStart(2, "0")}
                        </span>
                        <span
                          className={cn(
                            "rounded-md border px-2 py-0.5 text-[10px] font-bold tracking-wider",
                            cat.category_type === "MEMBER"
                              ? "border-sky-400/25 bg-sky-500/10 text-sky-300"
                              : cat.category_type === "DUO"
                                ? "border-fuchsia-400/25 bg-fuchsia-500/10 text-fuchsia-300"
                                : "border-amber-400/25 bg-amber-500/10 text-amber-300"
                          )}
                        >
                          {cat.category_type}
                        </span>
                      </div>
                      <h3 className="mt-2 font-display text-base font-bold text-white">
                        {cat.name}
                      </h3>
                      <p className="mt-1 text-xs text-slate-400">
                        {cat.description}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
