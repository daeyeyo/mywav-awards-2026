"use client";

import { useMemo, useState } from "react";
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
  RotateCcw,
  Search,
  Sparkles,
  Star,
  Trophy,
  Users,
  Vote,
  X,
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
  CategoryType,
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
  const [tierFilter, setTierFilter] = useState<CategoryTier | "ALL">("ALL");
  const [typeFilter, setTypeFilter] = useState<CategoryType | "ALL">("ALL");
  const [searchQuery, setSearchQuery] = useState("");

  const phaseMeta =
    PHASE_META[effectivePhase] ?? PHASE_META.PHASE_1_NOMINATION;
  const currentSimpleStep = getSimplePhaseStep(effectivePhase);
  const isAdmin = Boolean(session?.isAdmin);
  const safeCategories = useMemo(
    () => (Array.isArray(categories) ? categories : []),
    [categories]
  );

  const filteredCategories = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return safeCategories.filter((cat) => {
      if (tierFilter !== "ALL" && cat.tier !== tierFilter) return false;
      if (typeFilter !== "ALL" && cat.category_type !== typeFilter) return false;
      if (q) {
        const hay = `${cat.name} ${cat.description} ${cat.slug}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [safeCategories, tierFilter, typeFilter, searchQuery]);

  const hasActiveFilters =
    tierFilter !== "ALL" || typeFilter !== "ALL" || searchQuery.trim() !== "";

  const resetFilters = () => {
    setTierFilter("ALL");
    setTypeFilter("ALL");
    setSearchQuery("");
  };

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
          href: isAdmin ? "/admin" : "/vote",
          label: isAdmin
            ? "Review Eligibility & Deploy Voting"
            : "Voting Coming Soon",
          icon: Clock,
        };
      case "PHASE_3_VOTING":
      case "PHASE_4_BLIND":
        return {
          href: "/vote",
          label: "Claim Daily Ticket & Vote",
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
    <div className="mx-auto max-w-[1380px] px-4 py-8 sm:py-12 space-y-12">
      {/* Phase 3 Ceremony Live Banner */}
      {effectivePhase === "PHASE_5_CEREMONY" && (
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className="glass-card-gold relative overflow-hidden rounded-3xl p-5 sm:p-6"
        >
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-gold-400/40 bg-gold-500/15 animate-pulse-glow shrink-0">
                <Trophy className="h-5 w-5 text-gold-300" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="inline-block h-2 w-2 rounded-full bg-gold-300 animate-ping" />
                  <span className="text-[11px] font-bold uppercase tracking-[0.18em] text-gold-300">
                    Phase 3 · The Ceremony
                  </span>
                </div>
                <h2 className="font-display text-lg sm:text-xl font-extrabold text-white mt-0.5">
                  Ceremony Live Soon on Malaysian WAV Discord Stage
                </h2>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <Link
                href="/ceremony"
                className="btn-glass inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-xs sm:text-sm font-semibold focus-ring"
              >
                <Trophy className="h-4 w-4 text-gold-300" />
                View Ceremony Hub
              </Link>
              {isAdmin && (
                <Link
                  href="/live"
                  className="btn-gold inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-xs sm:text-sm"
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
      <section className="panel-card relative overflow-hidden rounded-3xl p-6 sm:p-10 lg:p-12">
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "radial-gradient(520px 260px at 85% 0%, rgba(212, 175, 55, 0.08) 0%, transparent 70%), radial-gradient(400px 240px at 10% 100%, rgba(161, 161, 170, 0.05) 0%, transparent 70%)",
          }}
        />

        <div className="relative z-10 grid gap-8 lg:grid-cols-[1.22fr_0.78fr] lg:items-center">
          <div className="space-y-5">
            <img
              src="/logos/mywav-horizontal.png"
              alt="WAV Malaysia"
              className="h-12 sm:h-14 w-auto object-contain"
            />

            <div className="inline-flex items-center gap-2 rounded-full border border-gold-400/30 bg-gold-500/10 px-3.5 py-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-gold-300">
              <Sparkles className="h-3.5 w-3.5" />
              Malaysian WAV Community · Official 2026 Honors
            </div>

            <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight leading-[1.06]">
              <span className="awards-shimmer-text">MYWAV AWARDS</span>
              <span className="block text-white mt-1">2026</span>
            </h1>

            <p className="max-w-2xl text-sm sm:text-base text-zinc-300 leading-relaxed">
              From unforgettable VC chaos and Objekt whales to our Grand Daesang
              champions — nominate, vote daily on admin-approved finalists, and
              celebrate across{" "}
              <span className="text-gold-300 font-semibold">
                {safeCategories.length} community-curated categories
              </span>{" "}
              in Malaysia Time (UTC+8).
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                href={primaryCta.href}
                className="btn-gold inline-flex items-center gap-2 rounded-full px-6 py-3 text-sm"
              >
                <CtaIcon className="h-4 w-4" />
                <span>{primaryCta.label}</span>
                <ArrowRight className="h-4 w-4" />
              </Link>

              <Link
                href="#categories"
                className="btn-glass inline-flex items-center gap-2 rounded-full px-6 py-3 text-sm font-semibold focus-ring"
              >
                Explore {safeCategories.length} Categories
              </Link>
            </div>
          </div>

          {/* Right Live Phase Telemetry Panel (Apple Glass / HyperOS Squircle) */}
          <div className="glass-card-gold overflow-hidden rounded-2xl">
            <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-400">
                    Active Phase · Step {currentSimpleStep} of 3
                  </span>
                </div>
                <h3 className="mt-1 font-display text-base sm:text-lg font-bold text-white">
                  {phaseMeta.label}
                </h3>
              </div>
              <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-gold-400/30 bg-white/[0.05] shrink-0">
                <img
                  src="/logos/mywav-icon.png"
                  alt="MYWAV Crest"
                  className="h-5 w-5 object-contain"
                />
              </div>
            </div>

            <div className="px-5 py-4 space-y-4">
              <p className="text-xs text-zinc-300 leading-relaxed">
                {phaseMeta.description}
              </p>

              <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-3.5">
                <CountdownClock
                  targetIso={settings?.phase_end_at ?? null}
                  label="Phase Countdown (Asia/Kuala_Lumpur)"
                />
              </div>
            </div>

            {/* 2x2 Hairline Metadata Matrix */}
            <div className="grid grid-cols-2 border-t border-white/[0.08] text-xs">
              <div className="border-r border-b border-white/[0.08] px-4 py-3">
                <div className="text-[10px] font-medium uppercase tracking-widest text-zinc-500">
                  Timezone
                </div>
                <div className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-zinc-200">
                  MYT (UTC+8)
                </div>
              </div>
              <div className="border-b border-white/[0.08] px-4 py-3">
                <div className="text-[10px] font-medium uppercase tracking-widest text-zinc-500">
                  Target Close
                </div>
                <div className="mt-0.5 font-mono text-[11px] font-medium tabular-nums text-zinc-200 truncate">
                  {settings?.phase_end_at
                    ? formatMytDateTime(settings.phase_end_at)
                    : "Scheduled by Admin"}
                </div>
              </div>
              <div className="border-r border-white/[0.08] px-4 py-3">
                <div className="text-[10px] font-medium uppercase tracking-widest text-zinc-500">
                  Verification
                </div>
                <div className="mt-0.5 inline-flex items-center gap-1.5 font-medium text-zinc-200">
                  <Users className="h-3 w-3 text-gold-400" />
                  Discord OAuth2
                </div>
              </div>
              <div className="px-4 py-3">
                <div className="text-[10px] font-medium uppercase tracking-widest text-zinc-500">
                  Voting Gate
                </div>
                <div className="mt-0.5 font-mono text-xs font-medium text-zinc-200">
                  {settings?.voting_deployed
                    ? "Voting Deployed"
                    : "Manual Admin Deploy"}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3-Phase Event Roadmap */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 border-b border-white/[0.08] pb-3.5">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-[0.18em] text-gold-300">
              3-Phase Event Flow
            </span>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-white mt-0.5">
              Road to Ceremony Night
            </h2>
          </div>
          <p className="font-mono text-[11px] tabular-nums text-zinc-400">
            Asia/Kuala_Lumpur (UTC+8) · Phase 2 daily reset at 00:00 MYT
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
                  "group relative flex flex-col justify-between rounded-2xl border p-5 transition-all duration-200 ease-out hover:-translate-y-0.5 active:scale-[0.99] focus-ring",
                  isCurrent
                    ? "glass-card-gold border-gold-400/45"
                    : isCompleted
                      ? "panel-card border-emerald-400/25 hover:border-emerald-400/45"
                      : "panel-card hover:border-white/20"
                )}
              >
                <div>
                  <div className="flex items-center justify-between mb-3.5">
                    <div className="flex items-center gap-2.5">
                      <div
                        className={cn(
                          "flex h-9 w-9 items-center justify-center rounded-xl border",
                          isCurrent
                            ? "border-gold-400/45 bg-gold-500/15 text-gold-300"
                            : isCompleted
                              ? "border-emerald-400/35 bg-emerald-500/12 text-emerald-300"
                              : "border-white/[0.09] bg-white/[0.04] text-zinc-300"
                        )}
                      >
                        <StepIcon className="h-4 w-4" />
                      </div>
                      <span className="font-mono text-[11px] font-bold tracking-wider text-zinc-400">
                        {item.code}
                      </span>
                    </div>

                    {isCurrent ? (
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-gold-400/40 bg-gold-500/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-gold-300">
                        <span className="h-1.5 w-1.5 rounded-full bg-gold-300 animate-pulse" />
                        Active
                      </span>
                    ) : isCompleted ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-500/12 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                        <CheckCircle2 className="h-3 w-3" />
                        Done
                      </span>
                    ) : (
                      <span className="rounded-full border border-white/[0.08] bg-white/[0.04] px-2.5 py-0.5 text-[10px] font-medium text-zinc-400">
                        Upcoming
                      </span>
                    )}
                  </div>

                  <h3 className="font-display text-lg font-bold text-white group-hover:text-gold-200 transition">
                    {item.title}
                  </h3>
                  <div className="text-[11px] font-semibold text-gold-300/85 mt-0.5">
                    {item.subtitle}
                  </div>
                  <p className="mt-2 text-xs text-zinc-400 leading-relaxed">
                    {item.description}
                  </p>
                </div>

                <div className="mt-4 flex items-center gap-1 text-xs font-medium text-zinc-400 group-hover:text-gold-300 transition">
                  <span>Open {item.title}</span>
                  <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* All 24 Categories Directory */}
      <section id="categories" className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 border-b border-white/[0.08] pb-3.5">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-[0.18em] text-gold-300">
              Official Award Lineup
            </span>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-white mt-0.5">
              All {safeCategories.length} MYWAV 2026 Categories
            </h2>
          </div>
          <span className="font-mono text-xs tabular-nums text-zinc-400">
            Showing {filteredCategories.length} of {safeCategories.length} · 15 Member · 1 Duo · 8 Custom
          </span>
        </div>

        {/* Apple / HyperOS Segmented Filter Bar */}
        <div className="segmented-track flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 rounded-2xl p-2">
          <div className="flex flex-wrap items-center gap-1">
            {(
              [
                { key: "ALL", label: "All Tiers" },
                { key: "TIER_1", label: "Special (8)" },
                { key: "TIER_2", label: "Bonsang (9)" },
                { key: "TIER_3", label: "Daesang (7)" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setTierFilter(tab.key)}
                className={cn(
                  "h-8 rounded-full px-3.5 text-xs font-medium transition-all duration-200 active:scale-[0.98] focus-ring",
                  tierFilter === tab.key
                    ? "bg-gold-500/20 text-gold-200 border border-gold-400/45 shadow-[inset_0_1px_0_rgba(255,255,255,0.1)]"
                    : "border border-transparent text-zinc-400 hover:bg-white/[0.05] hover:text-zinc-100"
                )}
              >
                {tab.label}
              </button>
            ))}

            <div className="hidden sm:block h-4 w-px bg-white/[0.1] mx-1.5" />

            {(["ALL", "MEMBER", "DUO", "CUSTOM"] as const).map((type) => (
              <button
                key={type}
                type="button"
                onClick={() => setTypeFilter(type)}
                className={cn(
                  "h-8 rounded-full px-3 text-[11px] font-semibold tracking-wide transition-all duration-200 active:scale-[0.98] focus-ring",
                  typeFilter === type
                    ? "bg-white/[0.12] text-white border border-white/[0.14] shadow-[inset_0_1px_0_rgba(255,255,255,0.1)]"
                    : "border border-transparent text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-200"
                )}
              >
                {type === "ALL" ? "All Types" : type}
              </button>
            ))}
          </div>

          <div className="relative w-full lg:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search 24 categories..."
              className="h-8 w-full rounded-full border border-white/[0.09] bg-white/[0.04] pl-8 pr-7 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-gold-400/60 focus:bg-white/[0.06] focus:outline-none focus:ring-2 focus:ring-gold-400/20 transition-all"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Clear category search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {filteredCategories.length === 0 ? (
          <div className="panel-card rounded-2xl p-10 text-center space-y-3">
            <p className="text-sm text-zinc-300">
              No categories match your current filter.
            </p>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="btn-glass inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold focus-ring"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset Filters
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-6">
            {TIERS.map((tier) => {
              const meta = TIER_META[tier];
              const TierIcon = TIER_ICONS[tier];
              const tierCats = filteredCategories.filter((c) => c.tier === tier);
              if (tierCats.length === 0) return null;

              return (
                <div
                  key={tier}
                  className="panel-card overflow-hidden rounded-3xl"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] bg-white/[0.03] px-5 py-3.5">
                    <div className="flex items-center gap-2.5">
                      <span
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-full border px-3 py-0.5 text-[10px] font-bold tracking-[0.15em]",
                          meta.badgeClass
                        )}
                      >
                        <TierIcon className="h-3 w-3" />
                        {meta.label}
                      </span>
                      <span className="hidden sm:inline text-xs text-zinc-400">
                        {meta.subtitle}
                      </span>
                    </div>
                    <span className="font-mono text-[11px] tabular-nums text-zinc-500">
                      {tierCats.length}{" "}
                      {tierCats.length === 1 ? "category" : "categories"}
                    </span>
                  </div>

                  <div className="grid gap-3 p-4 sm:p-5 sm:grid-cols-2 lg:grid-cols-3">
                    {tierCats.map((cat) => (
                      <div
                        key={cat.id}
                        className="group rounded-2xl border border-white/[0.07] bg-white/[0.025] p-4 transition-all duration-200 ease-out hover:border-gold-400/35 hover:bg-white/[0.045]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[11px] font-bold tabular-nums text-zinc-500 group-hover:text-gold-300 transition">
                            #{String(cat.sort_order).padStart(2, "0")}
                          </span>
                          <span
                            className={cn(
                              "rounded-full border px-2 py-0.5 text-[10px] font-semibold tracking-wider",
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
                        <h3 className="mt-2 font-display text-sm font-bold text-white group-hover:text-gold-200 transition">
                          {cat.name}
                        </h3>
                        <p className="mt-1 text-xs text-zinc-400 leading-relaxed">
                          {cat.description}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
