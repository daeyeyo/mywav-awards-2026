"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  RefreshCw,
  Search,
  Ticket,
  Users,
  Vote,
  X,
} from "lucide-react";
import { MemberAvatar } from "@/components/MemberAvatar";
import { formatMytDateTime } from "@/lib/time";
import { cn } from "@/lib/utils";
import type { VoteAuditBallotEntry, VoteAuditResponse } from "@/types/database";

interface VoteBallotAuditSectionProps {
  refreshNonce?: number;
}

export function VoteBallotAuditSection({
  refreshNonce = 0,
}: VoteBallotAuditSectionProps) {
  const [data, setData] = useState<VoteAuditResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [categoryFilter, setCategoryFilter] = useState<number | "ALL">("ALL");
  const [dateFilter, setDateFilter] = useState<string>("ALL");
  const [search, setSearch] = useState("");
  const [expandedBallots, setExpandedBallots] = useState<
    Record<string, boolean>
  >({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const loadVoteAudit = useCallback(async (options?: { silent?: boolean }) => {
    if (options?.silent) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setErrorMsg(null);
    try {
      const res = await fetch("/api/admin/audit/votes", { cache: "no-store" });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json) {
        setErrorMsg(
          (json && typeof json.error === "string" && json.error) ||
            `Request failed (${res.status})`
        );
        return;
      }
      setData(json as VoteAuditResponse);
    } catch {
      setErrorMsg("Network error while loading vote ballots audit log.");
    } finally {
      if (options?.silent) {
        setRefreshing(false);
      } else {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadVoteAudit({ silent: refreshNonce > 0 });
  }, [loadVoteAudit, refreshNonce]);

  const handleCopyId = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(value);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === value ? null : prev));
      }, 1500);
    } catch {
      // Clipboard unavailable
    }
  };

  const categories = useMemo(() => data?.categories ?? [], [data]);
  const ballots = useMemo<VoteAuditBallotEntry[]>(
    () => data?.ballots ?? [],
    [data]
  );

  const availableDates = useMemo(() => {
    const dates = Array.from(new Set(ballots.map((b) => b.vote_date)));
    return dates.sort((a, b) => b.localeCompare(a));
  }, [ballots]);

  const filteredBallots = useMemo(() => {
    const q = search.trim().toLowerCase();
    return ballots.filter((b) => {
      if (dateFilter !== "ALL" && b.vote_date !== dateFilter) {
        return false;
      }
      if (
        categoryFilter !== "ALL" &&
        !b.selections.some((s) => s.category_id === categoryFilter)
      ) {
        return false;
      }
      if (!q) return true;

      const hay = [
        b.receipt_code,
        b.vote_date,
        b.voter_display_name,
        b.voter_username ?? "",
        b.voter_discord_id,
        ...b.selections.map(
          (s) =>
            `${s.category_name} ${s.nominee_display_name} ${s.nominee_subtitle ?? ""}`
        ),
      ]
        .join(" ")
        .toLowerCase();

      return hay.includes(q);
    });
  }, [ballots, dateFilter, categoryFilter, search]);

  const allExpanded =
    filteredBallots.length > 0 &&
    filteredBallots.every((b) => expandedBallots[b.id]);

  const toggleExpandAll = () => {
    if (allExpanded) {
      setExpandedBallots({});
    } else {
      const next: Record<string, boolean> = {};
      for (const b of filteredBallots) next[b.id] = true;
      setExpandedBallots(next);
    }
  };

  const hasActiveFilters =
    categoryFilter !== "ALL" ||
    dateFilter !== "ALL" ||
    search.trim().length > 0;

  const resetFilters = () => {
    setCategoryFilter("ALL");
    setDateFilter("ALL");
    setSearch("");
  };

  const summary = data?.summary ?? {
    total_ballots: 0,
    unique_voters: 0,
    total_votes: 0,
    total_tickets_spent: 0,
    today_ballots_myt: 0,
  };

  return (
    <div className="space-y-5">
      {/* KPI Strip */}
      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            label: "Total Ballots Cast",
            value: summary.total_ballots,
            sub: `${filteredBallots.length} matching filters · ${summary.today_ballots_myt} today`,
            icon: Vote,
          },
          {
            label: "Unique Voters",
            value: summary.unique_voters,
            sub: "Distinct Discord accounts",
            icon: Users,
          },
          {
            label: "Tickets Spent",
            value: summary.total_tickets_spent,
            sub: `${summary.total_votes} individual category votes`,
            icon: Ticket,
          },
          {
            label: "Today's MYT Ballots",
            value: summary.today_ballots_myt,
            sub: `MYT Date: ${data?.today_myt ?? "—"}`,
            icon: Calendar,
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
                <div className="mt-1 font-display text-2xl font-extrabold tabular-nums text-white">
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

      {/* Filter & Controls Bar */}
      <div className="panel-card rounded-2xl p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center gap-3">
          <select
            aria-label="Filter by category"
            value={categoryFilter}
            onChange={(e) =>
              setCategoryFilter(
                e.target.value === "ALL" ? "ALL" : Number(e.target.value)
              )
            }
            className="input-apple h-9 bg-[#121218] px-3 text-xs font-semibold lg:w-64"
          >
            <option value="ALL" className="bg-[#121218]">
              All 24 Categories
            </option>
            {categories.map((cat) => (
              <option key={cat.id} value={cat.id} className="bg-[#121218]">
                #{String(cat.sort_order).padStart(2, "0")} · {cat.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by MYT vote date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className="input-apple h-9 bg-[#121218] px-3 text-xs font-semibold lg:w-44"
          >
            <option value="ALL" className="bg-[#121218]">
              All Dates ({availableDates.length})
            </option>
            {availableDates.map((d) => (
              <option key={d} value={d} className="bg-[#121218]">
                {d} (MYT)
              </option>
            ))}
          </select>

          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search voter name, @handle, Discord ID, Receipt ID, or voted finalist..."
              className="input-apple h-9 w-full pl-8 pr-8 text-xs"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white pressable"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1 border-t border-white/[0.06]">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleExpandAll}
              disabled={filteredBallots.length === 0}
              className="btn-glass inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold disabled:opacity-50"
            >
              {allExpanded ? (
                <>
                  <ChevronUp className="h-3.5 w-3.5" />
                  Collapse All
                </>
              ) : (
                <>
                  <ChevronDown className="h-3.5 w-3.5" />
                  Expand All ({filteredBallots.length})
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => loadVoteAudit({ silent: !loading })}
              disabled={loading || refreshing}
              className="btn-glass inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold"
            >
              <RefreshCw
                className={cn(
                  "h-3.5 w-3.5",
                  (loading || refreshing) && "animate-spin text-gold-300"
                )}
              />
              Refresh
            </button>
          </div>

          <div className="flex items-center gap-2.5">
            {data?.generated_at && (
              <span className="font-mono text-[11px] tabular-nums text-zinc-500">
                Loaded {formatMytDateTime(data.generated_at)}
              </span>
            )}
            <span className="rounded-full border border-gold-400/35 bg-gold-500/12 px-3 py-1 font-mono text-[11px] font-semibold tabular-nums text-gold-200">
              {filteredBallots.length} / {ballots.length} ballots
            </span>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="btn-glass inline-flex h-7 items-center gap-1 rounded-full px-3 text-[11px] font-semibold"
              >
                Reset
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Main Content */}
      {loading ? (
        <div className="panel-card rounded-2xl p-6 space-y-3">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-20 rounded-xl bg-white/[0.04] skeleton-pulse"
            />
          ))}
        </div>
      ) : errorMsg ? (
        <div className="panel-card rounded-2xl border-rose-400/35 p-8 text-center space-y-3">
          <AlertTriangle className="mx-auto h-8 w-8 text-rose-300" />
          <div className="font-display text-lg font-bold text-white">
            Unable to Load Vote Ballots Audit
          </div>
          <p className="text-xs text-rose-200">{errorMsg}</p>
          <button
            type="button"
            onClick={() => loadVoteAudit()}
            className="btn-glass inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </button>
        </div>
      ) : ballots.length === 0 ? (
        <div className="panel-card rounded-2xl p-12 text-center space-y-2">
          <div className="font-display text-base font-bold text-white">
            No Ballots Submitted Yet
          </div>
          <p className="text-xs text-zinc-400">
            Completed 24-category ballots will appear here with full voter
            attribution and per-category selections.
          </p>
        </div>
      ) : filteredBallots.length === 0 ? (
        <div className="panel-card rounded-2xl p-10 text-center space-y-3">
          <p className="text-xs text-zinc-400">
            No ballots match your current filters.
          </p>
          <button
            type="button"
            onClick={resetFilters}
            className="btn-glass inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="space-y-3.5">
          {filteredBallots.map((ballot) => {
            const isExpanded = Boolean(expandedBallots[ballot.id]);
            const focusedSelection =
              categoryFilter !== "ALL"
                ? ballot.selections.find(
                    (s) => s.category_id === categoryFilter
                  )
                : undefined;

            return (
              <div
                key={ballot.id}
                className="panel-card rounded-2xl overflow-hidden"
              >
                {/* Ballot Header */}
                <div className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="flex items-start sm:items-center gap-3 min-w-0">
                    <MemberAvatar
                      src={ballot.voter_avatar_url}
                      discordId={ballot.voter_discord_id}
                      alt={ballot.voter_display_name}
                      size={128}
                      className="h-10 w-10 rounded-full border border-gold-400/40 shrink-0"
                    />

                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-display text-sm font-bold text-white truncate">
                          {ballot.voter_display_name}
                        </span>
                        {ballot.voter_username && (
                          <span className="text-xs text-zinc-400 truncate">
                            @{ballot.voter_username}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => handleCopyId(ballot.voter_discord_id)}
                          title="Copy voter Discord ID"
                          className="inline-flex items-center gap-1 rounded-md border border-white/[0.08] bg-white/[0.03] px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-gold-300 hover:bg-white/[0.07] pressable"
                        >
                          <span>{ballot.voter_discord_id}</span>
                          {copiedId === ballot.voter_discord_id ? (
                            <Check className="h-2.5 w-2.5 text-emerald-300" />
                          ) : (
                            <Copy className="h-2.5 w-2.5 text-zinc-500" />
                          )}
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-400">
                        <code className="font-mono text-gold-200 font-semibold">
                          {ballot.receipt_code}
                        </code>
                        <span>·</span>
                        <span className="font-mono tabular-nums">
                          {formatMytDateTime(ballot.created_at)}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {focusedSelection && (
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/35 bg-emerald-500/12 px-3 py-1 text-[11px] font-semibold text-emerald-200">
                        <span className="text-zinc-300">Pick:</span>
                        <span>{focusedSelection.nominee_display_name}</span>
                      </span>
                    )}

                    <span className="rounded-full border border-gold-400/30 bg-gold-500/12 px-2.5 py-0.5 font-mono text-[10px] font-bold text-gold-200">
                      Ballot #{ballot.ballot_number}
                    </span>
                    <span className="rounded-full border border-white/[0.1] bg-white/[0.04] px-2.5 py-0.5 font-mono text-[10px] text-zinc-300">
                      {ballot.tickets_spent} Ticket Used
                    </span>
                    <span className="rounded-full border border-white/[0.1] bg-white/[0.04] px-2.5 py-0.5 font-mono text-[10px] text-zinc-300">
                      {ballot.selections.length || ballot.categories_voted} Cats
                    </span>

                    <button
                      type="button"
                      onClick={() =>
                        setExpandedBallots((prev) => ({
                          ...prev,
                          [ballot.id]: !prev[ballot.id],
                        }))
                      }
                      className="btn-glass inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold"
                    >
                      {isExpanded ? (
                        <>
                          Hide 24 Picks <ChevronUp className="h-3.5 w-3.5" />
                        </>
                      ) : (
                        <>
                          Inspect 24 Picks{" "}
                          <ChevronDown className="h-3.5 w-3.5" />
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {/* Expanded 24-Category Picks Grid */}
                {isExpanded && (
                  <div className="border-t border-white/[0.07] bg-white/[0.015] p-4">
                    <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                      {ballot.selections.map((sel) => {
                        const q = search.trim().toLowerCase();
                        const matchesQuery =
                          Boolean(q) &&
                          `${sel.category_name} ${sel.nominee_display_name}`
                            .toLowerCase()
                            .includes(q);
                        const matchesCat =
                          categoryFilter !== "ALL" &&
                          sel.category_id === categoryFilter;

                        return (
                          <div
                            key={`${ballot.id}-${sel.category_id}`}
                            className={cn(
                              "rounded-xl border p-3 flex items-center justify-between gap-2.5",
                              matchesCat || matchesQuery
                                ? "border-gold-400/50 bg-gold-500/10"
                                : "border-white/[0.07] bg-[#12121A]"
                            )}
                          >
                            <div className="min-w-0 space-y-0.5">
                              <div className="flex items-center gap-1.5">
                                <span className="font-mono text-[10px] font-bold text-gold-300">
                                  #{String(sel.category_sort_order).padStart(2, "0")}
                                </span>
                                <span className="text-[11px] font-medium text-zinc-400 truncate">
                                  {sel.category_name}
                                </span>
                              </div>
                              <div className="text-xs font-bold text-white truncate">
                                {sel.nominee_display_name}
                              </div>
                              {sel.nominee_subtitle && (
                                <div className="text-[10px] text-zinc-500 truncate">
                                  {sel.nominee_subtitle}
                                </div>
                              )}
                            </div>

                            <MemberAvatar
                              src={sel.nominee_avatar_url}
                              discordId={null}
                              alt={sel.nominee_display_name}
                              size={128}
                              className="h-8 w-8 rounded-full border border-white/15 shrink-0"
                            />
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
