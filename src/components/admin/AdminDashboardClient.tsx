"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Check,
  Download,
  GitMerge,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Settings,
  ShieldCheck,
  Sparkles,
  Trash2,
  Tv,
  Upload,
  Users,
} from "lucide-react";
import { PHASE_META } from "@/lib/constants";
import {
  PHASE_SEQUENCE,
  fromMytDatetimeLocalValue,
  toMytDatetimeLocalValue,
} from "@/lib/time";
import { cn, resolveAvatarUrl } from "@/lib/utils";
import type {
  Category,
  EventPhase,
  OfficialNominee,
  SiteSettings,
} from "@/types/database";

interface MemberTallyItem {
  key: string;
  nominee_type: "MEMBER" | "DUO";
  target_discord_id: string | null;
  duo_member_1_id: string | null;
  duo_member_2_id: string | null;
  duo_pair_key: string | null;
  display_name: string;
  subtitle: string;
  avatar_url: string | null;
  secondary_avatar_url: string | null;
  count: number;
  reasons: string[];
  already_promoted: boolean;
}

interface CustomTallyItem {
  custom_normalized: string;
  sample_labels: string[];
  count: number;
  reasons: string[];
  cluster_id: number;
}

interface AdminDashboardClientProps {
  initialSettings: SiteSettings;
}

type AdminTab = "TALLY" | "MERGE" | "POLISH";

export function AdminDashboardClient({
  initialSettings,
}: AdminDashboardClientProps) {
  const [settings, setSettings] = useState<SiteSettings>(initialSettings);
  const [phaseEndInput, setPhaseEndInput] = useState<string>(
    toMytDatetimeLocalValue(initialSettings.phase_end_at)
  );
  const [savingSettings, setSavingSettings] = useState(false);

  const [syncingDiscord, setSyncingDiscord] = useState(false);
  const [uploadingJson, setUploadingJson] = useState(false);

  const [activeTab, setActiveTab] = useState<AdminTab>("TALLY");
  const [loadingMod, setLoadingMod] = useState(true);
  const [stats, setStats] = useState({
    total_members: 0,
    total_nominations: 0,
    total_official_nominees: 0,
    total_votes: 0,
  });
  const [categories, setCategories] = useState<Category[]>([]);
  const [memberTallies, setMemberTallies] = useState<
    Record<number, MemberTallyItem[]>
  >({});
  const [customTallies, setCustomTallies] = useState<
    Record<number, CustomTallyItem[]>
  >({});
  const [officialNominees, setOfficialNominees] = useState<OfficialNominee[]>(
    []
  );

  // Merge Workbench state
  const [selectedCustomCatId, setSelectedCustomCatId] = useState<number>(9);
  const [selectedRawKeys, setSelectedRawKeys] = useState<string[]>([]);
  const [mergeTitle, setMergeTitle] = useState("");
  const [mergeIconUrl, setMergeIconUrl] = useState("");
  const [mergeQuote, setMergeQuote] = useState("");
  const [merging, setMerging] = useState(false);

  // Polish state
  const [polishDrafts, setPolishDrafts] = useState<
    Record<
      string,
      {
        display_name: string;
        subtitle: string;
        avatar_url: string;
        campaign_quote: string;
        sort_order: number;
      }
    >
  >({});
  const [savingNomineeId, setSavingNomineeId] = useState<string | null>(null);
  const [manualCatId, setManualCatId] = useState<number>(9);
  const [manualTitle, setManualTitle] = useState("");
  const [manualSubtitle, setManualSubtitle] = useState("");
  const [manualAvatar, setManualAvatar] = useState("");
  const [manualQuote, setManualQuote] = useState("");
  const [addingManual, setAddingManual] = useState(false);

  const [promotingKey, setPromotingKey] = useState<string | null>(null);
  const [bannerMsg, setBannerMsg] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  const loadModeration = useCallback(async () => {
    setLoadingMod(true);
    try {
      const res = await fetch("/api/admin/moderation");
      if (!res.ok) return;
      const data = await res.json();
      setStats(data.stats);
      const cats = (data.categories ?? []) as Category[];
      setCategories(cats);
      setMemberTallies(data.member_tallies ?? {});
      setCustomTallies(data.custom_tallies ?? {});
      const offList = (data.official_nominees ?? []) as OfficialNominee[];
      setOfficialNominees(offList);

      const drafts: typeof polishDrafts = {};
      for (const n of offList) {
        drafts[n.id] = {
          display_name: n.display_name,
          subtitle: n.subtitle ?? "",
          avatar_url: n.avatar_url ?? "",
          campaign_quote: n.campaign_quote ?? "",
          sort_order: n.sort_order,
        };
      }
      setPolishDrafts(drafts);

      const firstCustom = cats.find((c) => c.category_type === "CUSTOM");
      if (firstCustom) {
        setSelectedCustomCatId((prev) =>
          cats.some((c) => c.id === prev && c.category_type === "CUSTOM")
            ? prev
            : firstCustom.id
        );
      }
    } finally {
      setLoadingMod(false);
    }
  }, []);

  useEffect(() => {
    void loadModeration();
  }, [loadModeration]);

  const notify = (type: "ok" | "err", text: string) => {
    setBannerMsg({ type, text });
  };

  const handleSaveSettings = async () => {
    setSavingSettings(true);
    try {
      const res = await fetch("/api/admin/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          current_phase: settings.current_phase,
          phase_end_at: fromMytDatetimeLocalValue(phaseEndInput),
          auto_transition: settings.auto_transition,
          show_live_percentages: settings.show_live_percentages,
          announcement_banner: settings.announcement_banner,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        notify("err", json.error || "Failed to save settings.");
      } else {
        setSettings(json.settings);
        notify("ok", "Global event settings updated (MYT UTC+8).");
      }
    } finally {
      setSavingSettings(false);
    }
  };

  const handleDiscordSync = async () => {
    setSyncingDiscord(true);
    try {
      const res = await fetch("/api/admin/sync-members", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "discord" }),
      });
      const json = await res.json();
      if (!res.ok) {
        notify("err", json.error || "Discord sync failed.");
      } else {
        notify(
          "ok",
          `Synced ${json.synced_count} MYWAV Discord members into server_members.`
        );
        await loadModeration();
      }
    } finally {
      setSyncingDiscord(false);
    }
  };

  const handleJsonUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingJson(true);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const membersArray = Array.isArray(parsed) ? parsed : parsed.members;
      const res = await fetch("/api/admin/sync-members", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "json", members: membersArray }),
      });
      const json = await res.json();
      if (!res.ok) {
        notify("err", json.error || "JSON import failed.");
      } else {
        notify(
          "ok",
          `Imported ${json.synced_count} members from JSON fallback!`
        );
        await loadModeration();
      }
    } catch {
      notify("err", "Invalid JSON file format.");
    } finally {
      setUploadingJson(false);
      e.target.value = "";
    }
  };

  const downloadSampleJson = () => {
    const sample = [
      {
        discord_id: "123456789012345678",
        username: "tonebit",
        display_name: "dae",
        avatar_url: "https://cdn.discordapp.com/embed/avatars/0.png",
        joined_year: 2026,
      },
      {
        discord_id: "234567890123456789",
        username: "seoyeonwav",
        display_name: "S1 Seoyeon",
        avatar_url: "https://cdn.discordapp.com/embed/avatars/1.png",
        joined_year: 2024,
      },
    ];
    const blob = new Blob([JSON.stringify(sample, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "mywav-members-sample.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handlePromoteCategory = async (categoryId: number) => {
    setPromotingKey(`cat-${categoryId}`);
    try {
      const res = await fetch("/api/admin/promote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ category_id: categoryId, top_n: 5 }),
      });
      const json = await res.json();
      if (!res.ok) {
        notify("err", json.error || "Promotion failed.");
      } else {
        notify("ok", `Promoted top ${json.promoted_count} candidates.`);
        await loadModeration();
      }
    } finally {
      setPromotingKey(null);
    }
  };

  const handleAutoPromoteAll = async () => {
    setPromotingKey("all");
    try {
      const res = await fetch("/api/admin/promote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ auto_promote_all_members: true, top_n: 5 }),
      });
      const json = await res.json();
      if (!res.ok) {
        notify("err", json.error || "Auto-promotion failed.");
      } else {
        notify(
          "ok",
          `Auto-promoted ${json.promoted_count} finalists across ${json.categories_processed} Member & Duo categories!`
        );
        await loadModeration();
      }
    } finally {
      setPromotingKey(null);
    }
  };

  const handleMergeAndPromote = async () => {
    if (selectedRawKeys.length === 0 || !mergeTitle.trim()) {
      notify("err", "Select raw submissions and enter an official title.");
      return;
    }
    setMerging(true);
    try {
      const res = await fetch("/api/admin/merge-custom", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category_id: selectedCustomCatId,
          raw_normalized_values: selectedRawKeys,
          official_title: mergeTitle.trim(),
          icon_url: mergeIconUrl.trim() || null,
          campaign_quote: mergeQuote.trim() || null,
          promote: true,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        notify("err", json.error || "Merge failed.");
      } else {
        notify(
          "ok",
          `Merged ${json.merged_rows} nominations into "${mergeTitle.trim()}" (${json.total_count} total) and promoted to Official Nominees!`
        );
        setSelectedRawKeys([]);
        setMergeTitle("");
        setMergeIconUrl("");
        setMergeQuote("");
        await loadModeration();
      }
    } finally {
      setMerging(false);
    }
  };

  const handleSaveNomineePolish = async (nomId: string) => {
    const draft = polishDrafts[nomId];
    if (!draft) return;
    setSavingNomineeId(nomId);
    try {
      const res = await fetch(`/api/admin/nominees/${nomId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(draft),
      });
      if (!res.ok) {
        const json = await res.json();
        notify("err", json.error || "Failed to update nominee.");
      } else {
        notify("ok", `Updated "${draft.display_name}".`);
        await loadModeration();
      }
    } finally {
      setSavingNomineeId(null);
    }
  };

  const handleDeleteNominee = async (nomId: string) => {
    setSavingNomineeId(nomId);
    try {
      const res = await fetch(`/api/admin/nominees/${nomId}`, {
        method: "DELETE",
      });
      if (res.ok) {
        notify("ok", "Removed official nominee.");
        await loadModeration();
      }
    } finally {
      setSavingNomineeId(null);
    }
  };

  const handleAddManualNominee = async () => {
    if (!manualTitle.trim()) return;
    setAddingManual(true);
    try {
      const cat = categories.find((c) => c.id === manualCatId);
      const res = await fetch("/api/admin/nominees", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category_id: manualCatId,
          nominee_type: cat?.category_type ?? "CUSTOM",
          display_name: manualTitle.trim(),
          subtitle: manualSubtitle.trim() || null,
          avatar_url: manualAvatar.trim() || null,
          campaign_quote: manualQuote.trim() || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        notify("err", json.error || "Failed to add nominee.");
      } else {
        notify("ok", `Added "${manualTitle.trim()}" to official nominees.`);
        setManualTitle("");
        setManualSubtitle("");
        setManualAvatar("");
        setManualQuote("");
        await loadModeration();
      }
    } finally {
      setAddingManual(false);
    }
  };

  const memberAndDuoCats = categories.filter(
    (c) => c.category_type === "MEMBER" || c.category_type === "DUO"
  );
  const customCats = categories.filter((c) => c.category_type === "CUSTOM");
  const currentCustomItems = customTallies[selectedCustomCatId] ?? [];

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 space-y-8">
      {/* Top Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.22em] text-gold-300">
            <ShieldCheck className="h-4 w-4" />
            MYWAV Awards 2026 · Control Center
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-white mt-1">
            Admin Moderation & Stage Control
          </h1>
        </div>
        <div className="flex items-center gap-2.5">
          <Link
            href="/live"
            className="inline-flex items-center gap-2 rounded-xl border border-gold-400/40 bg-gold-500/15 px-4 py-2.5 text-xs font-bold text-gold-300 hover:bg-gold-500/25 transition"
          >
            <Tv className="h-4 w-4" />
            Open /live Presenter Stage
          </Link>
          <button
            type="button"
            onClick={() => loadModeration()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-xs font-semibold text-slate-200 hover:bg-white/10 transition"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>
      </div>

      {bannerMsg && (
        <div
          className={cn(
            "rounded-2xl border px-4 py-3 text-sm flex items-center justify-between gap-3",
            bannerMsg.type === "ok"
              ? "border-emerald-400/40 bg-emerald-500/10 text-emerald-200"
              : "border-rose-400/40 bg-rose-500/10 text-rose-200"
          )}
        >
          <span>{bannerMsg.text}</span>
          <button
            type="button"
            onClick={() => setBannerMsg(null)}
            className="text-xs underline opacity-80 hover:opacity-100"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: "Verified MYWAV Members", val: stats.total_members },
          { label: "Phase 1 Nominations", val: stats.total_nominations },
          { label: "Official Finalists", val: stats.total_official_nominees },
          { label: "Total Cast Votes", val: stats.total_votes },
        ].map((kpi) => (
          <div key={kpi.label} className="glass-card rounded-2xl p-5">
            <div className="text-xs text-slate-400">{kpi.label}</div>
            <div className="mt-1 font-mono text-2xl font-extrabold text-gold-300">
              {kpi.val}
            </div>
          </div>
        ))}
      </div>

      {/* Global Event Controls & Discord Member Sync */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Global State Machine */}
        <div className="glass-card rounded-2xl p-6 space-y-4">
          <div className="flex items-center gap-2 text-sm font-bold text-white">
            <Settings className="h-4 w-4 text-gold-300" />
            Event Phase & Schedule (MYT / UTC+8)
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label className="text-xs text-slate-400">Current Phase</label>
              <select
                value={settings.current_phase}
                onChange={(e) =>
                  setSettings((prev) => ({
                    ...prev,
                    current_phase: e.target.value as EventPhase,
                  }))
                }
                className="w-full rounded-xl border border-white/15 bg-black/50 px-3 py-2.5 text-sm text-white focus:border-gold-400/60 focus:outline-none"
              >
                {PHASE_SEQUENCE.map((p) => (
                  <option key={p} value={p}>
                    {PHASE_META[p].label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs text-slate-400">
                Phase End Time (MYT UTC+8)
              </label>
              <input
                type="datetime-local"
                value={phaseEndInput}
                onChange={(e) => setPhaseEndInput(e.target.value)}
                className="w-full rounded-xl border border-white/15 bg-black/50 px-3 py-2 text-sm text-white focus:border-gold-400/60 focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs text-slate-400">
              Header Announcement Banner
            </label>
            <input
              type="text"
              value={settings.announcement_banner ?? ""}
              onChange={(e) =>
                setSettings((prev) => ({
                  ...prev,
                  announcement_banner: e.target.value,
                }))
              }
              placeholder="Optional banner message..."
              className="w-full rounded-xl border border-white/15 bg-black/50 px-3.5 py-2 text-sm text-white focus:border-gold-400/60 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-6 pt-1">
            <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.auto_transition}
                onChange={(e) =>
                  setSettings((prev) => ({
                    ...prev,
                    auto_transition: e.target.checked,
                  }))
                }
                className="rounded border-white/20 bg-black/40 accent-[#D4AF37]"
              />
              Auto-transition when phase_end_at passes
            </label>

            <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.show_live_percentages}
                onChange={(e) =>
                  setSettings((prev) => ({
                    ...prev,
                    show_live_percentages: e.target.checked,
                  }))
                }
                className="rounded border-white/20 bg-black/40 accent-[#D4AF37]"
              />
              Show live % bars in Phase 3 (always hidden in Phase 4)
            </label>
          </div>

          <button
            type="button"
            onClick={handleSaveSettings}
            disabled={savingSettings}
            className="btn-gold inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs"
          >
            {savingSettings ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Save className="h-3.5 w-3.5" />
            )}
            Save Event Settings
          </button>
        </div>

        {/* Discord Member Sync + JSON Fallback */}
        <div className="glass-card rounded-2xl p-6 space-y-4">
          <div className="flex items-center gap-2 text-sm font-bold text-white">
            <Users className="h-4 w-4 text-gold-300" />
            MYWAV Server Member Verification Sync
          </div>
          <p className="text-xs text-slate-300 leading-relaxed">
            Sync all members from the MYWAV Discord guild into{" "}
            <code className="text-gold-300">server_members</code> via Discord
            Bot API, or upload a JSON member export if your bot token is not
            configured yet.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={handleDiscordSync}
              disabled={syncingDiscord}
              className="btn-gold inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs"
            >
              {syncingDiscord ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              Sync via Discord Bot API
            </button>

            <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-white/15 bg-white/[0.05] px-4 py-2.5 text-xs font-semibold text-white hover:bg-white/10 transition">
              {uploadingJson ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Upload className="h-3.5 w-3.5 text-gold-300" />
              )}
              <span>Upload Fallback JSON</span>
              <input
                type="file"
                accept=".json,application/json"
                onChange={handleJsonUpload}
                className="hidden"
              />
            </label>

            <button
              type="button"
              onClick={downloadSampleJson}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 px-3 py-2.5 text-xs text-slate-300 hover:text-white transition"
            >
              <Download className="h-3.5 w-3.5" />
              Sample JSON
            </button>
          </div>
        </div>
      </div>

      {/* Phase 2 Workbench Tabs */}
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-2 border-b border-white/10 pb-3">
          {[
            {
              key: "TALLY" as const,
              label: "Tab 1 · Member & Duo Auto-Tally",
              icon: Users,
            },
            {
              key: "MERGE" as const,
              label: "Tab 2 · Custom Category Merge Workbench",
              icon: GitMerge,
            },
            {
              key: "POLISH" as const,
              label: "Tab 3 · Nominee Polish & Quotes",
              icon: Sparkles,
            },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setActiveTab(t.key)}
                className={cn(
                  "inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs sm:text-sm font-semibold transition",
                  activeTab === t.key
                    ? "border-gold-400/60 bg-gold-500/15 text-gold-300"
                    : "border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/[0.08]"
                )}
              >
                <Icon className="h-4 w-4" />
                {t.label}
              </button>
            );
          })}
        </div>

        {loadingMod ? (
          <div className="flex items-center justify-center py-16 text-slate-400 gap-2">
            <Loader2 className="h-5 w-5 animate-spin text-gold-300" />
            <span>Loading moderation data...</span>
          </div>
        ) : activeTab === "TALLY" ? (
          /* TAB 1: MEMBER & DUO AUTO-TALLY */
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-gold-400/35 bg-gold-500/10 p-4">
              <div>
                <h2 className="font-display text-base font-bold text-white">
                  Auto-Tally Rankings (Member & Normalized Duo Pairs)
                </h2>
                <p className="text-xs text-slate-300">
                  Promotes Top 5 highest-nominated candidates per category into{" "}
                  <code className="text-gold-300">official_nominees</code>.
                </p>
              </div>
              <button
                type="button"
                onClick={handleAutoPromoteAll}
                disabled={promotingKey !== null}
                className="btn-gold inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs"
              >
                {promotingKey === "all" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                Auto-Promote Top 5 Across All Member Categories
              </button>
            </div>

            <div className="grid gap-5 md:grid-cols-2">
              {memberAndDuoCats.map((cat) => {
                const list = memberTallies[cat.id] ?? [];
                return (
                  <div
                    key={cat.id}
                    className="glass-card rounded-2xl p-5 space-y-3.5"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <span className="font-mono text-xs text-gold-300">
                          #{cat.sort_order} · {cat.category_type}
                        </span>
                        <h3 className="font-display text-base font-bold text-white">
                          {cat.name}
                        </h3>
                      </div>
                      <button
                        type="button"
                        disabled={list.length === 0 || promotingKey !== null}
                        onClick={() => handlePromoteCategory(cat.id)}
                        className="rounded-xl border border-gold-400/40 bg-gold-500/15 px-3 py-1.5 text-xs font-semibold text-gold-300 hover:bg-gold-500/25 disabled:opacity-40 transition shrink-0"
                      >
                        {promotingKey === `cat-${cat.id}`
                          ? "Promoting..."
                          : "Promote Top 5"}
                      </button>
                    </div>

                    {list.length === 0 ? (
                      <p className="text-xs text-slate-500 py-3">
                        No nominations submitted yet.
                      </p>
                    ) : (
                      <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                        {list.slice(0, 8).map((item, idx) => (
                          <div
                            key={item.key}
                            className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-black/30 px-3 py-2"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span className="font-mono text-xs font-bold text-slate-400 w-5">
                                {idx + 1}.
                              </span>
                              <img
                                src={resolveAvatarUrl(
                                  item.avatar_url,
                                  item.target_discord_id ?? item.duo_member_1_id
                                )}
                                alt={item.display_name}
                                className="h-7 w-7 rounded-full object-cover border border-white/15 shrink-0"
                              />
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-white truncate">
                                  {item.display_name}
                                </div>
                                <div className="text-[10px] text-slate-400 truncate">
                                  {item.subtitle}
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              {item.already_promoted && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-400/35 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                                  <Check className="h-2.5 w-2.5" />
                                  Finalist
                                </span>
                              )}
                              <span className="rounded-lg bg-white/10 px-2 py-1 font-mono text-xs font-bold text-gold-300">
                                {item.count}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ) : activeTab === "MERGE" ? (
          /* TAB 2: CUSTOM CATEGORY MERGE WORKBENCH */
          <div className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
            <div className="glass-card rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-base font-bold text-white">
                  Raw Submissions (Grouped by Similarity)
                </h2>
                <select
                  value={selectedCustomCatId}
                  onChange={(e) => {
                    setSelectedCustomCatId(Number(e.target.value));
                    setSelectedRawKeys([]);
                  }}
                  className="rounded-xl border border-white/15 bg-black/50 px-3 py-2 text-xs font-semibold text-white focus:border-gold-400/60 focus:outline-none"
                >
                  {customCats.map((c) => (
                    <option key={c.id} value={c.id}>
                      #{c.sort_order} · {c.name}
                    </option>
                  ))}
                </select>
              </div>

              {currentCustomItems.length === 0 ? (
                <p className="py-10 text-center text-xs text-slate-500">
                  No custom submissions in this category yet.
                </p>
              ) : (
                <div className="space-y-2 max-h-[480px] overflow-y-auto pr-1">
                  {currentCustomItems.map((item) => {
                    const checked = selectedRawKeys.includes(
                      item.custom_normalized
                    );
                    return (
                      <label
                        key={item.custom_normalized}
                        className={cn(
                          "flex cursor-pointer items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 transition",
                          checked
                            ? "border-gold-400/60 bg-gold-500/15"
                            : "border-white/10 bg-black/30 hover:bg-white/[0.04]"
                        )}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              setSelectedRawKeys((prev) =>
                                e.target.checked
                                  ? [...prev, item.custom_normalized]
                                  : prev.filter(
                                      (k) => k !== item.custom_normalized
                                    )
                              );
                              if (!mergeTitle && item.sample_labels[0]) {
                                setMergeTitle(item.sample_labels[0]);
                              }
                            }}
                            className="accent-[#D4AF37]"
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-sm font-semibold text-white">
                                {item.sample_labels.join(" / ")}
                              </span>
                              <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-slate-400">
                                Cluster #{item.cluster_id}
                              </span>
                            </div>
                            {item.reasons.length > 0 && (
                              <div className="text-[11px] text-slate-400 truncate">
                                Note: &ldquo;{item.reasons[0]}&rdquo;
                              </div>
                            )}
                          </div>
                        </div>
                        <span className="rounded-lg bg-white/10 px-2.5 py-1 font-mono text-xs font-bold text-gold-300 shrink-0">
                          {item.count}
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Right Merge & Promote Panel */}
            <div className="glass-card-gold rounded-2xl p-5 space-y-4 h-fit">
              <div className="flex items-center gap-2 font-display text-base font-bold text-white">
                <GitMerge className="h-4 w-4 text-gold-300" />
                Merge & Normalize
              </div>
              <p className="text-xs text-slate-300">
                Selected raw entries:{" "}
                <strong className="text-gold-300">
                  {selectedRawKeys.length}
                </strong>
              </p>

              <div className="space-y-1.5">
                <label className="text-xs text-slate-300">
                  Clean Official Title *
                </label>
                <input
                  type="text"
                  value={mergeTitle}
                  onChange={(e) => setMergeTitle(e.target.value)}
                  placeholder='e.g. "Kotone Bot"'
                  className="w-full rounded-xl border border-white/15 bg-black/50 px-3.5 py-2.5 text-sm text-white focus:border-gold-400/60 focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs text-slate-300">
                  Icon / Cover Image URL (optional)
                </label>
                <input
                  type="url"
                  value={mergeIconUrl}
                  onChange={(e) => setMergeIconUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full rounded-xl border border-white/15 bg-black/50 px-3.5 py-2.5 text-sm text-white focus:border-gold-400/60 focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs text-slate-300">
                  1-Line Campaign Quote (optional)
                </label>
                <input
                  type="text"
                  maxLength={140}
                  value={mergeQuote}
                  onChange={(e) => setMergeQuote(e.target.value)}
                  placeholder="Short hype line for the voting card..."
                  className="w-full rounded-xl border border-white/15 bg-black/50 px-3.5 py-2.5 text-sm text-white focus:border-gold-400/60 focus:outline-none"
                />
              </div>

              <button
                type="button"
                disabled={merging || selectedRawKeys.length === 0}
                onClick={handleMergeAndPromote}
                className="btn-gold w-full inline-flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-xs"
              >
                {merging ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <GitMerge className="h-4 w-4" />
                )}
                Merge & Promote to Official Nominees
              </button>
            </div>
          </div>
        ) : (
          /* TAB 3: NOMINEE POLISH */
          <div className="space-y-6">
            {/* Manual Add Box */}
            <div className="glass-card rounded-2xl p-5 space-y-4">
              <div className="flex items-center gap-2 text-sm font-bold text-white">
                <Plus className="h-4 w-4 text-gold-300" />
                Add Official Nominee Manually
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <select
                  value={manualCatId}
                  onChange={(e) => setManualCatId(Number(e.target.value))}
                  className="rounded-xl border border-white/15 bg-black/50 px-3 py-2 text-xs text-white"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      #{c.sort_order} · {c.name}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={manualTitle}
                  onChange={(e) => setManualTitle(e.target.value)}
                  placeholder="Display Name *"
                  className="rounded-xl border border-white/15 bg-black/50 px-3 py-2 text-xs text-white"
                />
                <input
                  type="text"
                  value={manualSubtitle}
                  onChange={(e) => setManualSubtitle(e.target.value)}
                  placeholder="Subtitle / @handle"
                  className="rounded-xl border border-white/15 bg-black/50 px-3 py-2 text-xs text-white"
                />
                <input
                  type="url"
                  value={manualAvatar}
                  onChange={(e) => setManualAvatar(e.target.value)}
                  placeholder="Avatar / Icon URL"
                  className="rounded-xl border border-white/15 bg-black/50 px-3 py-2 text-xs text-white"
                />
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={manualQuote}
                    onChange={(e) => setManualQuote(e.target.value)}
                    placeholder="Campaign Quote"
                    className="flex-1 rounded-xl border border-white/15 bg-black/50 px-3 py-2 text-xs text-white"
                  />
                  <button
                    type="button"
                    disabled={addingManual || !manualTitle.trim()}
                    onClick={handleAddManualNominee}
                    className="btn-gold rounded-xl px-4 py-2 text-xs shrink-0"
                  >
                    Add
                  </button>
                </div>
              </div>
            </div>

            {/* Existing Official Nominees grouped by category */}
            <div className="space-y-4">
              {categories.map((cat) => {
                const catNoms = officialNominees.filter(
                  (n) => n.category_id === cat.id
                );
                if (catNoms.length === 0) return null;

                return (
                  <div key={cat.id} className="glass-card rounded-2xl p-5 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="font-display text-base font-bold text-white">
                        <span className="font-mono text-gold-300 mr-2">
                          #{cat.sort_order}
                        </span>
                        {cat.name}
                      </h3>
                      <span className="text-xs text-slate-400">
                        {catNoms.length} finalists
                      </span>
                    </div>

                    <div className="space-y-2.5">
                      {catNoms.map((nom) => {
                        const d = polishDrafts[nom.id] ?? {
                          display_name: nom.display_name,
                          subtitle: nom.subtitle ?? "",
                          avatar_url: nom.avatar_url ?? "",
                          campaign_quote: nom.campaign_quote ?? "",
                          sort_order: nom.sort_order,
                        };
                        const busy = savingNomineeId === nom.id;

                        return (
                          <div
                            key={nom.id}
                            className="grid gap-2.5 rounded-xl border border-white/10 bg-black/35 p-3 lg:grid-cols-[auto_1fr_1fr_1.2fr_1.4fr_auto] lg:items-center"
                          >
                            <img
                              src={resolveAvatarUrl(
                                d.avatar_url,
                                nom.target_discord_id ?? nom.duo_member_1_id
                              )}
                              alt={d.display_name}
                              className="h-9 w-9 rounded-full object-cover border border-gold-400/40"
                            />
                            <input
                              type="text"
                              value={d.display_name}
                              onChange={(e) =>
                                setPolishDrafts((prev) => ({
                                  ...prev,
                                  [nom.id]: {
                                    ...d,
                                    display_name: e.target.value,
                                  },
                                }))
                              }
                              placeholder="Name"
                              className="rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-xs text-white"
                            />
                            <input
                              type="text"
                              value={d.subtitle}
                              onChange={(e) =>
                                setPolishDrafts((prev) => ({
                                  ...prev,
                                  [nom.id]: { ...d, subtitle: e.target.value },
                                }))
                              }
                              placeholder="@username / Subtitle"
                              className="rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-xs text-slate-300"
                            />
                            <input
                              type="text"
                              value={d.avatar_url}
                              onChange={(e) =>
                                setPolishDrafts((prev) => ({
                                  ...prev,
                                  [nom.id]: {
                                    ...d,
                                    avatar_url: e.target.value,
                                  },
                                }))
                              }
                              placeholder="Avatar / Icon URL"
                              className="rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-xs text-slate-300"
                            />
                            <input
                              type="text"
                              maxLength={140}
                              value={d.campaign_quote}
                              onChange={(e) =>
                                setPolishDrafts((prev) => ({
                                  ...prev,
                                  [nom.id]: {
                                    ...d,
                                    campaign_quote: e.target.value,
                                  },
                                }))
                              }
                              placeholder="1-line Campaign Quote..."
                              className="rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-xs text-gold-200"
                            />
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleSaveNomineePolish(nom.id)}
                                className="rounded-lg border border-gold-400/40 bg-gold-500/15 p-2 text-gold-300 hover:bg-gold-500/30 transition"
                                title="Save"
                              >
                                <Save className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleDeleteNominee(nom.id)}
                                className="rounded-lg border border-white/10 bg-white/[0.04] p-2 text-slate-400 hover:border-rose-400/40 hover:text-rose-300 transition"
                                title="Delete"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
