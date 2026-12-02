"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Check,
  Copy,
  ListChecks,
  Lock,
  MessageSquare,
  RefreshCw,
  Search,
  Sparkles,
  Users,
  Vote,
  X,
} from "lucide-react";
import { MemberAvatar } from "@/components/MemberAvatar";
import { VoteBallotAuditSection } from "@/components/admin/VoteBallotAuditSection";
import { PageReveal } from "@/components/motion/PageReveal";
import { SegmentedControl } from "@/components/motion/SegmentedControl";
import { formatMytDateTime } from "@/lib/time";
import { cn } from "@/lib/utils";
import type {
  Category,
  CategoryType,
  NominationAuditEntry,
  NominationAuditResponse,
} from "@/types/database";

interface NominationAuditClientProps {
  viewerDiscordId: string;
  viewerDisplayName: string;
}

type TypeFilter = "ALL" | CategoryType;
type AuditSectionTab = "NOMINATIONS" | "VOTES";

const SELECTION_BADGE_META: Record<
  NominationAuditEntry["selection_kind"],
  { label: string; className: string }
> = {
  MEMBER: {
    label: "Member",
    className: "border-sky-400/30 bg-sky-500/12 text-sky-200",
  },
  DUO: {
    label: "Duo",
    className: "border-fuchsia-400/30 bg-fuchsia-500/12 text-fuchsia-200",
  },
  PREDEFINED: {
    label: "Official List",
    className: "border-gold-400/35 bg-gold-500/12 text-gold-200",
  },
  CUSTOM: {
    label: "Custom",
    className: "border-emerald-400/30 bg-emerald-500/12 text-emerald-200",
  },
};

export function NominationAuditClient({
  viewerDiscordId,
  viewerDisplayName,
}: NominationAuditClientProps) {
  const [auditTab, setAuditTab] = useState<AuditSectionTab>("VOTES");
  const [data, setData] = useState<NominationAuditResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [categoryFilter, setCategoryFilter] = useState<number | "ALL">("ALL");
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("ALL");
  const [notesOnly, setNotesOnly] = useState(false);
  const [search, setSearch] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const loadAudit = useCallback(async (options?: { silent?: boolean }) => {
    if (options?.silent) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setErrorMsg(null);

    try {
      const res = await fetch("/api/admin/audit/nominations", {
        cache: "no-store",
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json) {
        setErrorMsg(
          (json && typeof json.error === "string" && json.error) ||
            `Request failed (${res.status})`
        );
        return;
      }
      setData(json as NominationAuditResponse);
    } catch {
      setErrorMsg("Network error while loading nomination audit log.");
    } finally {
      if (options?.silent) {
        setRefreshing(false);
      } else {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadAudit();
  }, [loadAudit]);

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

  const categories = useMemo<Category[]>(
    () => data?.categories ?? [],
    [data]
  );
  const entries = useMemo<NominationAuditEntry[]>(
    () => data?.entries ?? [],
    [data]
  );

  const countsByCategory = useMemo(() => {
    const map = new Map<number, number>();
    for (const entry of entries) {
      map.set(entry.category_id, (map.get(entry.category_id) ?? 0) + 1);
    }
    return map;
  }, [entries]);

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries.filter((entry) => {
      if (categoryFilter !== "ALL" && entry.category_id !== categoryFilter) {
        return false;
      }
      if (typeFilter !== "ALL" && entry.category_type !== typeFilter) {
        return false;
      }
      if (notesOnly && !entry.reason) {
        return false;
      }
      if (!q) return true;

      const hay = [
        entry.category_name,
        entry.category_slug,
        `#${entry.category_sort_order}`,
        entry.nominee_label,
        entry.nominee_subtitle ?? "",
        entry.nominee_discord_ids.join(" "),
        entry.custom_value ?? "",
        entry.reason ?? "",
        entry.nominator_display_name,
        entry.nominator_username ?? "",
        entry.nominator_discord_id,
      ]
        .join(" ")
        .toLowerCase();

      return hay.includes(q);
    });
  }, [entries, categoryFilter, typeFilter, notesOnly, search]);

  const hasActiveFilters =
    categoryFilter !== "ALL" ||
    typeFilter !== "ALL" ||
    notesOnly ||
    search.trim().length > 0;

  const resetFilters = () => {
    setCategoryFilter("ALL");
    setTypeFilter("ALL");
    setNotesOnly(false);
    setSearch("");
  };

  const totalCategories = categories.length || 24;
  const summary = data?.summary ?? {
    total_entries: 0,
    unique_nominators: 0,
    categories_with_entries: 0,
    entries_with_notes: 0,
  };

  return (
    <PageReveal className="mx-auto max-w-[1380px] px-4 py-8 sm:py-10 space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-white/[0.08] pb-5">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-2 rounded-full border border-gold-400/35 bg-gold-500/12 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-gold-300">
            <Lock className="h-3 w-3" />
            Private Test-Only · Owner Audit
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-white">
            Private Owner Audit Log
          </h1>
          <p className="text-xs sm:text-sm text-zinc-400">
            Malaysian WAV Community · Full nominator-to-nominee and
            voter-to-ballot attribution for owner verification only.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center gap-2 rounded-full border border-white/[0.09] bg-white/[0.04] px-3.5 py-1.5 text-xs text-zinc-300">
            <span className="h-2 w-2 rounded-full bg-emerald-400" />
            <span className="font-semibold text-white">
              {viewerDisplayName}
            </span>
            <span className="font-mono text-[11px] tabular-nums text-gold-300">
              {viewerDiscordId}
            </span>
          </div>

          {auditTab === "NOMINATIONS" && (
            <button
              type="button"
              onClick={() => loadAudit({ silent: !loading })}
              disabled={loading || refreshing}
              className="btn-glass inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-semibold focus-ring"
            >
              <RefreshCw
                className={cn(
                  "h-3.5 w-3.5",
                  (refreshing || loading) && "animate-spin text-gold-300"
                )}
              />
              Refresh
            </button>
          )}
        </div>
      </div>

      {/* Top-Level Audit Section Tabs */}
      <div className="segmented-track rounded-2xl p-1.5">
        <SegmentedControl
          layoutId="owner-audit-section-tabs"
          value={auditTab}
          onChange={(val) => setAuditTab(val)}
          options={[
            {
              value: "VOTES",
              label: "Vote Ballots Audit (Who Voted For Whom)",
              icon: Vote,
            },
            {
              value: "NOMINATIONS",
              label: "Nominations Audit",
              icon: ListChecks,
            },
          ]}
        />
      </div>

      {auditTab === "VOTES" ? (
        <VoteBallotAuditSection />
      ) : (
        <>

      {/* KPI Strip */}
      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            label: "Total Nominations",
            value: summary.total_entries,
            sub: `${filteredEntries.length} matching current filters`,
            icon: ListChecks,
          },
          {
            label: "Unique Nominators",
            value: summary.unique_nominators,
            sub: "Distinct Discord accounts",
            icon: Users,
          },
          {
            label: "Categories Covered",
            value: `${summary.categories_with_entries} / ${totalCategories}`,
            sub: "Across Tier 1, 2 & 3",
            icon: Sparkles,
          },
          {
            label: "With Optional Notes",
            value: summary.entries_with_notes,
            sub: "Submitted reason strings",
            icon: MessageSquare,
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

      {/* Filter Bar */}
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
            className="input-apple h-9 bg-[#121218] px-3 text-xs font-semibold lg:w-72"
          >
            <option value="ALL" className="bg-[#121218]">
              All Categories ({entries.length})
            </option>
            {categories.map((cat) => (
              <option key={cat.id} value={cat.id} className="bg-[#121218]">
                #{String(cat.sort_order).padStart(2, "0")} · {cat.name} (
                {countsByCategory.get(cat.id) ?? 0})
              </option>
            ))}
          </select>

          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search nominator name, @handle, Discord ID, nominee, note, or category..."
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
          <div className="flex flex-wrap items-center gap-2">
            <div className="segmented-track rounded-full p-1">
              <SegmentedControl
                layoutId="audit-type-filter"
                size="sm"
                value={typeFilter}
                onChange={(val) => setTypeFilter(val)}
                options={[
                  { value: "ALL", label: "All Types" },
                  { value: "MEMBER", label: "Member" },
                  { value: "DUO", label: "Duo" },
                  { value: "CUSTOM", label: "Custom" },
                ]}
              />
            </div>

            <button
              type="button"
              onClick={() => setNotesOnly((prev) => !prev)}
              aria-pressed={notesOnly}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold pressable",
                notesOnly
                  ? "border-gold-400/45 bg-gold-500/20 text-gold-200"
                  : "border-white/[0.09] bg-white/[0.04] text-zinc-400 hover:text-zinc-100"
              )}
            >
              <MessageSquare className="h-3.5 w-3.5" />
              Notes Only
            </button>
          </div>

          <div className="flex items-center gap-2.5">
            {data?.generated_at && (
              <span className="font-mono text-[11px] tabular-nums text-zinc-500">
                Loaded {formatMytDateTime(data.generated_at)}
              </span>
            )}
            <span className="rounded-full border border-gold-400/35 bg-gold-500/12 px-3 py-1 font-mono text-[11px] font-semibold tabular-nums text-gold-200">
              {filteredEntries.length} / {entries.length} rows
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
          {[0, 1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-14 rounded-xl bg-white/[0.04] skeleton-pulse"
            />
          ))}
        </div>
      ) : errorMsg ? (
        <div className="panel-card rounded-2xl border-rose-400/35 p-8 text-center space-y-3">
          <AlertTriangle className="mx-auto h-8 w-8 text-rose-300" />
          <div className="font-display text-lg font-bold text-white">
            Unable to Load Audit Log
          </div>
          <p className="text-xs text-rose-200">{errorMsg}</p>
          <button
            type="button"
            onClick={() => loadAudit()}
            className="btn-glass inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </button>
        </div>
      ) : entries.length === 0 ? (
        <div className="panel-card rounded-2xl p-12 text-center space-y-2">
          <div className="font-display text-base font-bold text-white">
            No Nominations Recorded Yet
          </div>
          <p className="text-xs text-zinc-400">
            Submitted nominations will appear here with full nominator
            attribution as soon as members submit entries.
          </p>
        </div>
      ) : filteredEntries.length === 0 ? (
        <div className="panel-card rounded-2xl p-10 text-center space-y-3">
          <p className="text-xs text-zinc-400">
            No nomination entries match your current filters.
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
        <>
          {/* Desktop Table View */}
          <div className="hidden lg:block panel-card rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-white/[0.08] bg-white/[0.03] text-[10px] font-bold uppercase tracking-[0.14em] text-zinc-400">
                    <th className="py-3 px-4">Category</th>
                    <th className="py-3 px-4">Selected Nominee / Option</th>
                    <th className="py-3 px-4">Optional Note</th>
                    <th className="py-3 px-4">Submitted By (Nominator)</th>
                    <th className="py-3 px-4 whitespace-nowrap">Timestamp (MYT)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06] text-xs">
                  {filteredEntries.map((entry) => {
                    const badge = SELECTION_BADGE_META[entry.selection_kind];
                    const timestamp = entry.updated_at || entry.created_at;
                    const wasEdited =
                      entry.updated_at &&
                      entry.created_at &&
                      entry.updated_at !== entry.created_at;

                    return (
                      <tr
                        key={entry.id}
                        className="hover:bg-white/[0.025] transition-colors align-top"
                      >
                        <td className="py-3.5 px-4 max-w-[230px]">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono text-[11px] font-bold tabular-nums text-gold-300">
                              #{String(entry.category_sort_order).padStart(2, "0")}
                            </span>
                            <span
                              className={cn(
                                "rounded-full border px-2 py-0.5 text-[10px] font-semibold",
                                badge.className
                              )}
                            >
                              {badge.label}
                            </span>
                          </div>
                          <div className="mt-1 font-semibold text-white leading-snug">
                            {entry.category_name}
                          </div>
                        </td>

                        <td className="py-3.5 px-4 max-w-[290px]">
                          <div className="flex items-start gap-2.5">
                            {entry.selection_kind === "DUO" ? (
                              <div className="flex -space-x-2 shrink-0 pt-0.5">
                                <MemberAvatar
                                  src={entry.nominee_avatar_url}
                                  discordId={entry.nominee_discord_ids[0]}
                                  alt={entry.nominee_label}
                                  size={128}
                                  className="h-8 w-8 rounded-full border border-gold-400/40"
                                />
                                <MemberAvatar
                                  src={entry.nominee_secondary_avatar_url}
                                  discordId={entry.nominee_discord_ids[1]}
                                  alt={entry.nominee_label}
                                  size={128}
                                  className="h-8 w-8 rounded-full border border-gold-400/40"
                                />
                              </div>
                            ) : entry.selection_kind === "MEMBER" ? (
                              <MemberAvatar
                                src={entry.nominee_avatar_url}
                                discordId={entry.nominee_discord_ids[0]}
                                alt={entry.nominee_label}
                                size={128}
                                className="h-8 w-8 rounded-full border border-gold-400/40 shrink-0 mt-0.5"
                              />
                            ) : null}

                            <div className="min-w-0 space-y-0.5">
                              <div className="font-bold text-white break-words leading-snug">
                                {entry.nominee_label}
                              </div>
                              {entry.nominee_subtitle && (
                                <div className="text-[11px] text-zinc-400 break-words">
                                  {entry.nominee_subtitle}
                                </div>
                              )}
                              {entry.nominee_discord_ids.length > 0 && (
                                <div className="font-mono text-[10px] tabular-nums text-zinc-500 break-all">
                                  ID: {entry.nominee_discord_ids.join(" · ")}
                                </div>
                              )}
                            </div>
                          </div>
                        </td>

                        <td className="py-3.5 px-4 max-w-[300px]">
                          {entry.reason ? (
                            <div className="rounded-xl border border-white/[0.07] bg-[#121218] px-3 py-2 text-xs text-zinc-100 break-words whitespace-pre-wrap leading-relaxed">
                              &ldquo;{entry.reason}&rdquo;
                            </div>
                          ) : (
                            <span className="text-[11px] text-zinc-600 italic">
                              No note
                            </span>
                          )}
                        </td>

                        <td className="py-3.5 px-4 min-w-[230px]">
                          <div className="flex items-start gap-2.5">
                            <MemberAvatar
                              src={entry.nominator_avatar_url}
                              discordId={entry.nominator_discord_id}
                              alt={entry.nominator_display_name}
                              size={128}
                              className="h-8 w-8 rounded-full border border-white/15 shrink-0 mt-0.5"
                            />
                            <div className="min-w-0 space-y-0.5">
                              <div className="font-semibold text-zinc-100 truncate max-w-[190px]">
                                {entry.nominator_display_name}
                              </div>
                              {entry.nominator_username && (
                                <div className="text-[11px] text-zinc-400 truncate max-w-[190px]">
                                  @{entry.nominator_username}
                                </div>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  handleCopyId(entry.nominator_discord_id)
                                }
                                title="Copy nominator Discord ID"
                                className="inline-flex items-center gap-1 rounded-md border border-white/[0.08] bg-white/[0.03] px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-gold-300 hover:bg-white/[0.07] pressable"
                              >
                                <span>{entry.nominator_discord_id}</span>
                                {copiedId === entry.nominator_discord_id ? (
                                  <Check className="h-2.5 w-2.5 text-emerald-300" />
                                ) : (
                                  <Copy className="h-2.5 w-2.5 text-zinc-500" />
                                )}
                              </button>
                            </div>
                          </div>
                        </td>

                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <div className="font-mono text-[11px] tabular-nums text-zinc-300">
                            {formatMytDateTime(timestamp)}
                          </div>
                          {wasEdited && (
                            <div className="mt-0.5 text-[10px] text-zinc-500">
                              Edited · created{" "}
                              {formatMytDateTime(entry.created_at)}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile / Tablet Card View */}
          <div className="grid gap-3 lg:hidden">
            {filteredEntries.map((entry) => {
              const badge = SELECTION_BADGE_META[entry.selection_kind];
              const timestamp = entry.updated_at || entry.created_at;
              const wasEdited =
                entry.updated_at &&
                entry.created_at &&
                entry.updated_at !== entry.created_at;

              return (
                <div
                  key={entry.id}
                  className="panel-card rounded-2xl p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] pb-2.5">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono text-[11px] font-bold tabular-nums text-gold-300 shrink-0">
                        #{String(entry.category_sort_order).padStart(2, "0")}
                      </span>
                      <span className="text-xs font-bold text-white truncate">
                        {entry.category_name}
                      </span>
                    </div>
                    <span
                      className={cn(
                        "rounded-full border px-2 py-0.5 text-[10px] font-semibold shrink-0",
                        badge.className
                      )}
                    >
                      {badge.label}
                    </span>
                  </div>

                  {/* Selected Nominee */}
                  <div className="flex items-start gap-2.5">
                    {entry.selection_kind === "DUO" ? (
                      <div className="flex -space-x-2 shrink-0">
                        <MemberAvatar
                          src={entry.nominee_avatar_url}
                          discordId={entry.nominee_discord_ids[0]}
                          alt={entry.nominee_label}
                          size={128}
                          className="h-8 w-8 rounded-full border border-gold-400/40"
                        />
                        <MemberAvatar
                          src={entry.nominee_secondary_avatar_url}
                          discordId={entry.nominee_discord_ids[1]}
                          alt={entry.nominee_label}
                          size={128}
                          className="h-8 w-8 rounded-full border border-gold-400/40"
                        />
                      </div>
                    ) : entry.selection_kind === "MEMBER" ? (
                      <MemberAvatar
                        src={entry.nominee_avatar_url}
                        discordId={entry.nominee_discord_ids[0]}
                        alt={entry.nominee_label}
                        size={128}
                        className="h-8 w-8 rounded-full border border-gold-400/40 shrink-0"
                      />
                    ) : null}

                    <div className="min-w-0 space-y-0.5">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                        Nominated
                      </div>
                      <div className="text-sm font-bold text-white break-words">
                        {entry.nominee_label}
                      </div>
                      {entry.nominee_subtitle && (
                        <div className="text-[11px] text-zinc-400 break-words">
                          {entry.nominee_subtitle}
                        </div>
                      )}
                      {entry.nominee_discord_ids.length > 0 && (
                        <div className="font-mono text-[10px] tabular-nums text-zinc-500 break-all">
                          ID: {entry.nominee_discord_ids.join(" · ")}
                        </div>
                      )}
                    </div>
                  </div>

                  {entry.reason && (
                    <div className="rounded-xl border border-white/[0.07] bg-[#121218] px-3 py-2 text-xs text-zinc-100 break-words whitespace-pre-wrap leading-relaxed">
                      &ldquo;{entry.reason}&rdquo;
                    </div>
                  )}

                  {/* Nominator + Timestamp Footer */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-2.5">
                    <div className="flex items-center gap-2 min-w-0">
                      <MemberAvatar
                        src={entry.nominator_avatar_url}
                        discordId={entry.nominator_discord_id}
                        alt={entry.nominator_display_name}
                        size={128}
                        className="h-7 w-7 rounded-full border border-white/15 shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-zinc-100 truncate">
                          {entry.nominator_display_name}
                          {entry.nominator_username
                            ? ` (@${entry.nominator_username})`
                            : ""}
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            handleCopyId(entry.nominator_discord_id)
                          }
                          className="inline-flex items-center gap-1 font-mono text-[10px] tabular-nums text-gold-300"
                        >
                          <span>{entry.nominator_discord_id}</span>
                          {copiedId === entry.nominator_discord_id ? (
                            <Check className="h-2.5 w-2.5 text-emerald-300" />
                          ) : (
                            <Copy className="h-2.5 w-2.5 text-zinc-500" />
                          )}
                        </button>
                      </div>
                    </div>

                    <div className="text-right">
                      <div className="font-mono text-[10px] tabular-nums text-zinc-400">
                        {formatMytDateTime(timestamp)}
                      </div>
                      {wasEdited && (
                        <div className="text-[10px] text-zinc-500">Edited</div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
        </>
      )}
    </PageReveal>
  );
}
