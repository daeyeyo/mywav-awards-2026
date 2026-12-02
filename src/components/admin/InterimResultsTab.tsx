"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  Crown,
  EyeOff,
  RefreshCw,
  Search,
  ShieldCheck,
  Ticket,
  Vote,
  X,
} from "lucide-react";
import { TIER_META } from "@/lib/constants";
import { formatMytDateTime } from "@/lib/time";
import { MemberAvatar } from "@/components/MemberAvatar";
import { SegmentedControl } from "@/components/motion/SegmentedControl";
import { cn } from "@/lib/utils";
import type {
  AdminInterimResultsResponse,
  CategoryTier,
} from "@/types/database";

type TierFilter = "ALL" | CategoryTier;

export function InterimResultsTab() {
  const [data, setData] = useState<AdminInterimResultsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [tierFilter, setTierFilter] = useState<TierFilter>("ALL");
  const [search, setSearch] = useState("");

  const loadResults = useCallback(async (options?: { silent?: boolean }) => {
    if (options?.silent) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setErrorMsg(null);
    try {
      const res = await fetch("/api/admin/interim-results", {
        cache: "no-store",
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json) {
        setErrorMsg(
          (json && typeof json.error === "string" && json.error) ||
            "Failed to load interim voting results."
        );
        return;
      }
      setData(json as AdminInterimResultsResponse);
    } catch {
      setErrorMsg("Network error while loading interim voting results.");
    } finally {
      if (options?.silent) {
        setRefreshing(false);
      } else {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadResults();
  }, [loadResults]);

  const filteredCategories = useMemo(() => {
    const list = data?.categories ?? [];
    const q = search.trim().toLowerCase();
    return list.filter((entry) => {
      if (tierFilter !== "ALL" && entry.category.tier !== tierFilter) {
        return false;
      }
      if (!q) return true;
      const hay = [
        entry.category.name,
        entry.category.slug,
        `#${entry.category.sort_order}`,
        ...entry.nominees.map((n) => `${n.display_name} ${n.subtitle ?? ""}`),
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [data, tierFilter, search]);

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="panel-card rounded-2xl p-5 h-24 skeleton-pulse"
            />
          ))}
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="panel-card rounded-2xl p-5 h-64 skeleton-pulse"
            />
          ))}
        </div>
      </div>
    );
  }

  if (errorMsg) {
    return (
      <div className="panel-card rounded-2xl border-rose-400/35 p-8 text-center space-y-3">
        <AlertTriangle className="mx-auto h-8 w-8 text-rose-300" />
        <div className="font-display text-lg font-bold text-white">
          Unable to Load Interim Voting Results
        </div>
        <p className="text-xs text-rose-200">{errorMsg}</p>
        <button
          type="button"
          onClick={() => loadResults()}
          className="btn-glass inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Retry
        </button>
      </div>
    );
  }

  const summary = data?.summary ?? {
    total_ballots_cast: 0,
    total_category_votes: 0,
    total_checkin_claims: 0,
    total_tickets_awarded: 0,
    total_tickets_spent: 0,
    active_tickets_in_wallets: 0,
    today_checkins_myt: 0,
  };

  return (
    <div className="space-y-5">
      {/* Anonymous Tally Header Banner */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-gold-400/35 bg-gold-500/[0.08] p-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/35 bg-emerald-500/12 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.14em] text-emerald-300">
            <EyeOff className="h-3 w-3" />
            Anonymous Aggregate Tally · Voter Identities Hidden
          </div>
          <h2 className="font-display text-base sm:text-lg font-bold text-white">
            Live Interim Voting Results (All 24 Categories)
          </h2>
          <p className="text-xs text-zinc-300">
            Displays live aggregate vote counts, percentages, and rankings per
            Top 5 finalist. Individual voter identities and ballots are strictly
            excluded from standard admin views.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {data?.generated_at && (
            <span className="font-mono text-[11px] tabular-nums text-zinc-400">
              Updated {formatMytDateTime(data.generated_at)}
            </span>
          )}
          <button
            type="button"
            disabled={refreshing}
            onClick={() => loadResults({ silent: true })}
            className="btn-gold inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs"
          >
            <RefreshCw
              className={cn("h-3.5 w-3.5", refreshing && "animate-spin")}
            />
            Refresh Tallies
          </button>
        </div>
      </div>

      {/* Aggregate KPI Cards */}
      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            label: "Total Ballots Cast",
            value: summary.total_ballots_cast,
            sub: `${summary.total_category_votes} total category votes`,
            icon: Vote,
          },
          {
            label: "Total Tickets Awarded",
            value: summary.total_tickets_awarded,
            sub: `${summary.total_checkin_claims} daily check-ins claimed`,
            icon: Ticket,
          },
          {
            label: "Active Unspent Tickets",
            value: summary.active_tickets_in_wallets,
            sub: `${summary.total_tickets_spent} tickets spent on ballots`,
            icon: BarChart3,
          },
          {
            label: "Today's MYT Check-ins",
            value: summary.today_checkins_myt,
            sub: `MYT Date: ${data?.today_myt ?? "—"}`,
            icon: ShieldCheck,
          },
        ].map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div
              key={kpi.label}
              className="panel-card rounded-2xl p-4 flex items-start justify-between gap-3"
            >
              <div className="min-w-0">
                <div className="text-[11px] font-medium uppercase tracking-[0.12em] text-zinc-400">
                  {kpi.label}
                </div>
                <div className="mt-1 font-mono text-2xl font-extrabold tabular-nums text-gold-300">
                  {kpi.value}
                </div>
                <div className="mt-0.5 text-[11px] text-zinc-500 truncate">
                  {kpi.sub}
                </div>
              </div>
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-gold-400/25 bg-gold-500/10 text-gold-300">
                <Icon className="h-4 w-4" />
              </div>
            </div>
          );
        })}
      </div>

      {/* Filter & Search Bar */}
      <div className="panel-card rounded-2xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="segmented-track rounded-full p-1">
          <SegmentedControl
            layoutId="interim-results-tier-filter"
            size="sm"
            value={tierFilter}
            onChange={(val) => setTierFilter(val)}
            options={[
              { value: "ALL", label: `All (${data?.categories.length ?? 24})` },
              { value: "TIER_1", label: "Special" },
              { value: "TIER_2", label: "Bonsang" },
              { value: "TIER_3", label: "Daesang" },
            ]}
          />
        </div>

        <div className="relative flex-1 sm:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by category or finalist name..."
            className="input-apple h-9 w-full pl-8 pr-8 text-xs"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch("")}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Category Rankings Grid */}
      <div className="grid gap-4 md:grid-cols-2">
        {filteredCategories.map((entry) => {
          const tierMeta = TIER_META[entry.category.tier];
          return (
            <div
              key={entry.category.id}
              className="panel-card rounded-2xl p-5 space-y-3.5"
            >
              <div className="flex items-start justify-between gap-3 border-b border-white/[0.07] pb-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px] font-bold tabular-nums text-gold-300">
                      #{String(entry.category.sort_order).padStart(2, "0")}
                    </span>
                    <span
                      className={cn(
                        "rounded-full border px-2 py-0.5 text-[10px] font-bold",
                        tierMeta.badgeClass
                      )}
                    >
                      {tierMeta.shortName}
                    </span>
                  </div>
                  <h3 className="font-display text-base font-bold text-white mt-1 truncate">
                    {entry.category.name}
                  </h3>
                </div>

                <span className="rounded-full border border-white/[0.1] bg-white/[0.04] px-3 py-1 font-mono text-[11px] font-semibold tabular-nums text-zinc-200 shrink-0">
                  {entry.total_votes} {entry.total_votes === 1 ? "vote" : "votes"}
                </span>
              </div>

              {entry.nominees.length === 0 ? (
                <p className="text-xs text-zinc-500 py-4 text-center">
                  No approved Top 5 finalists in this category yet.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {entry.nominees.map((nom) => {
                    const isLeader = nom.rank === 1 && nom.vote_count > 0;
                    return (
                      <div
                        key={nom.id}
                        className={cn(
                          "rounded-xl border p-2.5 space-y-1.5",
                          isLeader
                            ? "border-gold-400/40 bg-gold-500/[0.07]"
                            : "border-white/[0.06] bg-white/[0.02]"
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className={cn(
                                "flex h-6 w-6 shrink-0 items-center justify-center rounded-lg font-mono text-[11px] font-extrabold",
                                isLeader
                                  ? "bg-gold-400 text-obsidian"
                                  : "bg-white/[0.06] text-zinc-400"
                              )}
                            >
                              {isLeader ? (
                                <Crown className="h-3.5 w-3.5" />
                              ) : (
                                `#${nom.rank}`
                              )}
                            </span>

                            <MemberAvatar
                              src={nom.avatar_url}
                              discordId={null}
                              alt={nom.display_name}
                              size={128}
                              className="h-7 w-7 rounded-full border border-white/15 shrink-0"
                            />

                            <div className="min-w-0">
                              <div className="text-xs font-bold text-white truncate">
                                {nom.display_name}
                              </div>
                              {nom.subtitle && (
                                <div className="text-[10px] text-zinc-400 truncate">
                                  {nom.subtitle}
                                </div>
                              )}
                            </div>
                          </div>

                          <div className="text-right font-mono shrink-0">
                            <div
                              className={cn(
                                "text-xs font-extrabold tabular-nums",
                                isLeader ? "text-gold-300" : "text-zinc-200"
                              )}
                            >
                              {nom.vote_count}{" "}
                              <span className="text-[10px] font-normal text-zinc-400">
                                ({nom.vote_percentage.toFixed(1)}%)
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                          <div
                            className={cn(
                              "h-full origin-left rounded-full transition-transform duration-300",
                              isLeader
                                ? "bg-gradient-to-r from-gold-400 via-amber-200 to-gold-500"
                                : "bg-zinc-400/60"
                            )}
                            style={{
                              transform: `scaleX(${Math.min(100, nom.vote_percentage) / 100})`,
                            }}
                          />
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
    </div>
  );
}
