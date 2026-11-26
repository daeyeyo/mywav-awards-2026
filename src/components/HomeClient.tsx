"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import {
  ArrowRight,
  Award,
  CheckCircle2,
  Clock,
  Crown,
  Medal,
  Radio,
  Sparkles,
  Star,
  Trophy,
  Users,
  Vote,
} from "lucide-react";
import {
  PHASE_META,
  THREE_PHASE_ROADMAP,
  TIER_META,
  getSimplePhaseStep,
} from "@/lib/constants";
import { formatMytDateTime } from "@/lib/time";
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

const TIER_ICONS: Record<CategoryTier, typeof Star> = {
  TIER_1: Star,
  TIER_2: Medal,
  TIER_3: Crown,
};

const PHASE_STEP_ICONS = {
  1: Award,
  2: Vote,
  3: Trophy,
} as const;

export function HomeClient({
  settings,
  effectivePhase,
  categories,
  session,
}: HomeClientProps) {
  const phaseMeta =
    PHASE_META[effectivePhase] ?? PHASE_META.PHASE_1_NOMINATION;
  const currentSimpleStep = getSimplePhaseStep(effectivePhase);
  const isAdmin = Boolean(session?.isAdmin);
  const safeCategories = Array.isArray(categories) ? categories : [];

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
          href: isAdmin ? "/admin" : "/nominate",
          label: isAdmin
            ? "Review & Approve Shortlist"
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
          href: isAdmin ? "/live" : "/ceremony",
          label: isAdmin
            ? "Launch Live Presenter Stage"
            : "Enter The Ceremony Hub",
          icon: isAdmin ? Radio : Trophy,
        };
      default:
        return {
          href: "/nominate",
          label: "Enter Nomination Portal",
          icon: Award,
        };
    }
  })();

  const CtaIcon = primaryCta.icon;

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:py-14 space-y-16">
      {/* Phase 3 Ceremony Live Soon Banner */}
      {effectivePhase === "PHASE_5_CEREMONY" && (
        <motion.div
          initial={{ opacity: 0, y: -12 }}
          animate={{ opacity: 1, y: 0 }}
          className="relative overflow-hidden rounded-2xl border border-gold-400/50 bg-gradient-to-r from-gold-500/20 via-amber-500/10 to-slate-200/10 p-5 sm:p-6 shadow-[0_0_40px_rgba(212,175,55,0.2)]"
        >
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-gold-400/50 bg-gold-500/20 animate-pulse-glow">
                <Trophy className="h-6 w-6 text-gold-300" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="inline-block h-2 w-2 rounded-full bg-gold-300 animate-ping" />
                  <span className="text-xs font-bold uppercase tracking-[0.22em] text-gold-300">
                    Phase 3 · The Ceremony
                  </span>
                </div>
                <h2 className="font-display text-xl sm:text-2xl font-extrabold text-white">
                  Ceremony Live Soon on Malaysian WAV Discord Stage!
                </h2>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <Link
                href="/ceremony"
                className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/[0.06] px-4 py-2.5 text-xs sm:text-sm font-semibold text-white hover:bg-white/10 transition"
              >
                <Trophy className="h-4 w-4 text-gold-300" />
                View Ceremony Hub
              </Link>
              {isAdmin && (
                <Link
                  href="/live"
                  className="btn-gold inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs sm:text-sm"
                >
                  <Radio className="h-4 w-4" />
                  Open /live Presenter Stage
                </Link>
              )}
            </div>
          </div>
        </motion.div>
      )}

      {/* Hero Stage */}
      <section className="relative overflow-hidden rounded-3xl border border-white/10 glass-card p-8 sm:p-12 lg:p-14">
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "radial-gradient(circle 280px at 92% 8%, rgba(212, 175, 55, 0.1) 0%, transparent 70%), radial-gradient(circle 260px at 10% 95%, rgba(148, 163, 184, 0.08) 0%, transparent 70%)",
          }}
        />

        <div className="relative z-10 grid gap-10 lg:grid-cols-[1.25fr_0.75fr] lg:items-center">
          <div className="space-y-6">
            <img
              src="/logos/mywav-horizontal.png"
              alt="WAV Malaysia"
              className="h-14 sm:h-16 w-auto object-contain"
            />

            <div className="inline-flex items-center gap-2 rounded-full border border-gold-400/35 bg-gold-500/10 px-4 py-1.5 text-xs font-semibold uppercase tracking-[0.2em] text-gold-300">
              <Sparkles className="h-3.5 w-3.5" />
              Malaysian WAV Community Honors
            </div>

            <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight leading-[1.08]">
              <span className="cosmo-holo-text">MYWAV AWARDS</span>
              <span className="block text-white mt-1">2026</span>
            </h1>

            <p className="max-w-2xl text-base sm:text-lg text-slate-300 leading-relaxed">
              From unforgettable VC chaos and Objekt whales to our Grand Daesang
              champions — nominate, vote daily on admin-approved finalists, and
              celebrate across{" "}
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
                  Active Phase ({currentSimpleStep} of 3)
                </span>
                <h3 className="mt-0.5 font-display text-lg font-bold text-white">
                  {phaseMeta.label}
                </h3>
              </div>
              <img
                src="/logos/mywav-icon.png"
                alt="MYWAV Crest"
                className="h-9 w-9 object-contain shrink-0"
              />
            </div>

            <p className="text-xs text-slate-300 leading-relaxed">
              {phaseMeta.description}
            </p>

            <div className="rounded-xl border border-white/10 bg-black/30 p-4 space-y-2">
              <CountdownClock
                targetIso={settings?.phase_end_at ?? null}
                label="Phase Countdown (Asia/Kuala_Lumpur)"
              />
              {settings?.phase_end_at && (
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
                {settings?.auto_transition ? "Auto-Advance ON" : "Manual Control"}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* 3-Phase Event Roadmap */}
      <section className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <span className="text-xs font-bold uppercase tracking-[0.22em] text-gold-300">
              3-Phase Event Flow
            </span>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-white mt-1">
              Road to Ceremony Night
            </h2>
          </div>
          <p className="text-xs text-slate-400">
            All transitions &amp; daily 00:00 ballot resets operate in UTC+8
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          {THREE_PHASE_ROADMAP.map((item) => {
            const StepIcon = PHASE_STEP_ICONS[item.step];
            const isCurrent = item.step === currentSimpleStep;
            const isCompleted = item.step < currentSimpleStep;

            return (
              <Link
                key={item.step}
                href={item.href}
                className={cn(
                  "rounded-2xl border p-6 transition relative overflow-hidden group",
                  isCurrent
                    ? "glass-card-gold border-gold-400/50"
                    : isCompleted
                      ? "glass-card border-emerald-400/30 opacity-90 hover:opacity-100"
                      : "glass-card border-white/10 opacity-80 hover:opacity-100 hover:border-white/20"
                )}
              >
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2.5">
                    <div
                      className={cn(
                        "flex h-9 w-9 items-center justify-center rounded-xl border",
                        isCurrent
                          ? "border-gold-400/50 bg-gold-500/20 text-gold-300"
                          : isCompleted
                            ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-300"
                            : "border-white/10 bg-white/[0.04] text-slate-300"
                      )}
                    >
                      <StepIcon className="h-4 w-4" />
                    </div>
                    <span className="font-mono text-xs font-bold tracking-wider text-gold-300">
                      {item.code}
                    </span>
                  </div>

                  {isCurrent ? (
                    <span className="rounded-full bg-gold-500/20 border border-gold-400/40 px-2.5 py-0.5 text-[10px] font-bold text-gold-300">
                      ACTIVE
                    </span>
                  ) : isCompleted ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                  ) : null}
                </div>

                <h3 className="font-display text-lg font-bold text-white group-hover:text-gold-200 transition">
                  {item.title}
                </h3>
                <div className="text-[11px] font-semibold text-gold-300/80 mt-0.5">
                  {item.subtitle}
                </div>
                <p className="mt-2 text-xs text-slate-400 leading-relaxed">
                  {item.description}
                </p>
              </Link>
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
            const TierIcon = TIER_ICONS[tier];
            const tierCats = safeCategories.filter((c) => c.tier === tier);

            return (
              <div key={tier} className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
                  <div className="flex items-center gap-3">
                    <span
                      className={cn(
                        "inline-flex items-center gap-2 rounded-full border px-3.5 py-1 text-[11px] font-bold tracking-[0.18em]",
                        meta.badgeClass
                      )}
                    >
                      <TierIcon className="h-3.5 w-3.5" />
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
