"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  Ban,
  BarChart3,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  ExternalLink,
  GitMerge,
  Loader2,
  MessageSquare,
  MessageSquareText,
  PauseCircle,
  Plus,
  Radio,
  RefreshCw,
  Rocket,
  Save,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Users,
  X,
} from "lucide-react";
import {
  MAX_APPROVED_NOMINEES_PER_CATEGORY,
  PHASE_META,
  getPredefinedCategoryConfig,
  normalizeCustomValue,
} from "@/lib/constants";
import { DURATIONS, MAC_EASE } from "@/lib/motion";
import {
  PHASE_SEQUENCE,
  formatMytDateTime,
  fromMytDatetimeLocalValue,
  toMytDatetimeLocalValue,
} from "@/lib/time";
import { MemberAvatar } from "@/components/MemberAvatar";
import { InterimResultsTab } from "@/components/admin/InterimResultsTab";
import { HostSpeechDeskClient } from "@/components/speech/HostSpeechDeskClient";
import { PageReveal } from "@/components/motion/PageReveal";
import { SegmentedControl } from "@/components/motion/SegmentedControl";
import { cn } from "@/lib/utils";
import type {
  Category,
  CategoryType,
  EligibilityStatus,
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
  eligibility_status: EligibilityStatus;
  eligibility_note: string | null;
}

interface CustomTallyItem {
  custom_normalized: string;
  sample_labels: string[];
  count: number;
  reasons: string[];
  cluster_id: number;
  already_promoted?: boolean;
  eligibility_status: EligibilityStatus;
  eligibility_note: string | null;
}

interface AdminOptionalNoteItem {
  id: string;
  category_id: number;
  category_name: string;
  category_sort_order: number;
  category_type: CategoryType;
  nominee_label: string;
  nominee_subtitle: string | null;
  reason: string;
  created_at: string;
  updated_at: string;
}

interface DeployReadiness {
  total_categories: number;
  categories_with_five: number;
  categories_partial: number;
  categories_empty: number;
  total_approved: number;
  incomplete_category_names: string[];
}

interface AdminDashboardClientProps {
  initialSettings: SiteSettings;
}

type AdminTab = "TALLY" | "MERGE" | "POLISH" | "NOTES" | "RESULTS" | "SPEECH";
type PolishFilter = "ALL" | "NEEDS_TOP_5" | "READY" | "HAS_INELIGIBLE";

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
  const [polishFilter, setPolishFilter] = useState<PolishFilter>("ALL");
  const [loadingMod, setLoadingMod] = useState(true);
  const [refreshingMod, setRefreshingMod] = useState(false);
  const [migrationNeeded, setMigrationNeeded] = useState(false);
  const [stats, setStats] = useState({
    total_members: 0,
    total_nominations: 0,
    total_optional_notes: 0,
    total_official_nominees: 0,
    total_votes: 0,
    total_ballots: 0,
    today_tickets_claimed: 0,
  });
  const [categories, setCategories] = useState<Category[]>([]);
  const [memberTallies, setMemberTallies] = useState<
    Record<number, MemberTallyItem[]>
  >({});
  const [customTallies, setCustomTallies] = useState<
    Record<number, CustomTallyItem[]>
  >({});
  const [optionalNotes, setOptionalNotes] = useState<AdminOptionalNoteItem[]>(
    []
  );
  const [notesCategoryFilter, setNotesCategoryFilter] = useState<
    number | "ALL"
  >("ALL");
  const [notesSearch, setNotesSearch] = useState("");
  const [expandedReasonKeys, setExpandedReasonKeys] = useState<
    Record<string, boolean>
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

  // Polish & Approval state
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
  const [candidateNotes, setCandidateNotes] = useState<Record<string, string>>(
    {}
  );
  const [nomineeNotes, setNomineeNotes] = useState<Record<string, string>>({});
  const [busyEligibilityKey, setBusyEligibilityKey] = useState<string | null>(
    null
  );
  const [savingNomineeId, setSavingNomineeId] = useState<string | null>(null);
  const [approvingCatId, setApprovingCatId] = useState<number | null>(null);
  const [approvingAllTop5, setApprovingAllTop5] = useState(false);
  const [syncingTop5All, setSyncingTop5All] = useState(false);
  const [syncingTop5CatId, setSyncingTop5CatId] = useState<number | null>(null);
  const [openingVoting, setOpeningVoting] = useState(false);
  const [deployConfirm, setDeployConfirm] = useState<{
    error: string;
    readiness: DeployReadiness;
  } | null>(null);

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

  const loadModeration = useCallback(async (options?: { silent?: boolean }) => {
    if (options?.silent) {
      setRefreshingMod(true);
    } else {
      setLoadingMod(true);
    }
    try {
      const res = await fetch("/api/admin/moderation", { cache: "no-store" });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data) {
        notify(
          "err",
          (data && typeof data.error === "string" && data.error) ||
            `Failed to refresh admin data (${res.status}).`
        );
        return;
      }
      setStats({
        total_members: data.stats?.total_members ?? 0,
        total_nominations: data.stats?.total_nominations ?? 0,
        total_optional_notes: data.stats?.total_optional_notes ?? 0,
        total_official_nominees: data.stats?.total_official_nominees ?? 0,
        total_votes: data.stats?.total_votes ?? 0,
        total_ballots: data.stats?.total_ballots ?? 0,
        today_tickets_claimed: data.stats?.today_tickets_claimed ?? 0,
      });
      setMigrationNeeded(Boolean(data.migration_needed));
      const cats = (data.categories ?? []) as Category[];
      setCategories(cats);
      const mTallies = (data.member_tallies ?? {}) as Record<
        number,
        MemberTallyItem[]
      >;
      const cTallies = (data.custom_tallies ?? {}) as Record<
        number,
        CustomTallyItem[]
      >;
      setMemberTallies(mTallies);
      setCustomTallies(cTallies);
      setOptionalNotes(
        (data.optional_notes ?? []) as AdminOptionalNoteItem[]
      );

      const nextCandidateNotes: Record<string, string> = {};
      for (const [catIdStr, list] of Object.entries(mTallies)) {
        for (const item of list) {
          nextCandidateNotes[`${catIdStr}:${item.key}`] =
            item.eligibility_note ?? "";
        }
      }
      for (const [catIdStr, list] of Object.entries(cTallies)) {
        for (const item of list) {
          nextCandidateNotes[`${catIdStr}:${item.custom_normalized}`] =
            item.eligibility_note ?? "";
        }
      }
      setCandidateNotes(nextCandidateNotes);

      const offList = (data.official_nominees ?? []) as OfficialNominee[];
      setOfficialNominees(offList);

      const drafts: typeof polishDrafts = {};
      const nextNomNotes: Record<string, string> = {};
      for (const n of offList) {
        drafts[n.id] = {
          display_name: n.display_name,
          subtitle: n.subtitle ?? "",
          avatar_url: n.avatar_url ?? "",
          campaign_quote: n.campaign_quote ?? "",
          sort_order: n.sort_order,
        };
        nextNomNotes[n.id] = n.eligibility_note ?? "";
      }
      setPolishDrafts(drafts);
      setNomineeNotes(nextNomNotes);

      const firstCustom = cats.find((c) => c.category_type === "CUSTOM");
      if (firstCustom) {
        setSelectedCustomCatId((prev) =>
          cats.some((c) => c.id === prev && c.category_type === "CUSTOM")
            ? prev
            : firstCustom.id
        );
      }
    } finally {
      if (options?.silent) {
        setRefreshingMod(false);
      } else {
        setLoadingMod(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadModeration();
  }, [loadModeration]);

  const notify = (type: "ok" | "err", text: string) => {
    setBannerMsg({ type, text });
  };

  const approvalSummary = useMemo(() => {
    let approved = 0;
    let eligiblePending = 0;
    let ineligible = 0;
    const approvedCountByCat = new Map<number, number>();

    for (const n of officialNominees) {
      if (n.eligibility_status === "INELIGIBLE") {
        ineligible++;
      } else if (n.is_approved === true) {
        approved++;
        approvedCountByCat.set(
          n.category_id,
          (approvedCountByCat.get(n.category_id) ?? 0) + 1
        );
      } else {
        eligiblePending++;
      }
    }

    let categoriesWithFive = 0;
    let categoriesPartial = 0;
    let categoriesEmpty = 0;

    for (const cat of categories) {
      const count = approvedCountByCat.get(cat.id) ?? 0;
      if (count >= MAX_APPROVED_NOMINEES_PER_CATEGORY) {
        categoriesWithFive++;
      } else if (count > 0) {
        categoriesPartial++;
      } else {
        categoriesEmpty++;
      }
    }

    return {
      approved,
      eligiblePending,
      ineligible,
      categoriesWithFive,
      categoriesPartial,
      categoriesEmpty,
      categoriesReady: categoriesWithFive + categoriesPartial,
    };
  }, [officialNominees, categories]);

  const officialByCatAndKey = useMemo(() => {
    const map = new Map<string, OfficialNominee>();
    for (const off of officialNominees) {
      if (off.target_discord_id) {
        map.set(`${off.category_id}:${off.target_discord_id}`, off);
      }
      if (off.duo_pair_key) {
        map.set(`${off.category_id}:${off.duo_pair_key}`, off);
      }
      if (off.nominee_type === "CUSTOM") {
        map.set(
          `${off.category_id}:custom:${normalizeCustomValue(off.display_name)}`,
          off
        );
      }
    }
    return map;
  }, [officialNominees]);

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
          `Synced ${json.synced_count} Malaysian WAV Discord members into server_members.`
        );
        await loadModeration({ silent: true });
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
        await loadModeration({ silent: true });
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

  const handleSetCandidateEligibility = async (
    categoryId: number,
    candidateKey: string,
    nextStatus: EligibilityStatus
  ) => {
    const mapKey = `${categoryId}:${candidateKey}`;
    const noteText = candidateNotes[mapKey] ?? "";
    const prevMemberList = memberTallies[categoryId];
    const prevCustomList = customTallies[categoryId];

    // Optimistic update for instant feedback
    if (prevMemberList) {
      setMemberTallies((prev) => ({
        ...prev,
        [categoryId]: (prev[categoryId] ?? []).map((item) =>
          item.key === candidateKey
            ? {
                ...item,
                eligibility_status: nextStatus,
                eligibility_note: noteText || null,
              }
            : item
        ),
      }));
    }
    if (prevCustomList) {
      setCustomTallies((prev) => ({
        ...prev,
        [categoryId]: (prev[categoryId] ?? []).map((item) =>
          item.custom_normalized === candidateKey
            ? {
                ...item,
                eligibility_status: nextStatus,
                eligibility_note: noteText || null,
              }
            : item
        ),
      }));
    }

    setBusyEligibilityKey(mapKey);
    try {
      const res = await fetch("/api/admin/eligibility", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          target: "candidate",
          category_id: categoryId,
          candidate_key: candidateKey,
          eligibility_status: nextStatus,
          eligibility_note: noteText,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        if (prevMemberList) {
          setMemberTallies((prev) => ({ ...prev, [categoryId]: prevMemberList }));
        }
        if (prevCustomList) {
          setCustomTallies((prev) => ({ ...prev, [categoryId]: prevCustomList }));
        }
        notify("err", json.error || "Failed to update candidate eligibility.");
      } else {
        notify(
          "ok",
          nextStatus === "INELIGIBLE"
            ? "Candidate marked Ineligible (excluded from Top 5 promotion & voting)."
            : "Candidate marked Eligible."
        );
        await loadModeration({ silent: true });
      }
    } catch {
      if (prevMemberList) {
        setMemberTallies((prev) => ({ ...prev, [categoryId]: prevMemberList }));
      }
      if (prevCustomList) {
        setCustomTallies((prev) => ({ ...prev, [categoryId]: prevCustomList }));
      }
      notify("err", "Failed to update candidate eligibility.");
    } finally {
      setBusyEligibilityKey(null);
    }
  };

  const handleSetNomineeEligibility = async (
    nomineeId: string,
    nextStatus: EligibilityStatus
  ) => {
    const prevNominees = officialNominees;
    const noteText = nomineeNotes[nomineeId] ?? "";

    // Optimistic update
    setOfficialNominees((prev) =>
      prev.map((n) =>
        n.id === nomineeId
          ? {
              ...n,
              eligibility_status: nextStatus,
              eligibility_note: noteText || null,
              is_approved: nextStatus === "INELIGIBLE" ? false : n.is_approved,
            }
          : n
      )
    );

    setSavingNomineeId(nomineeId);
    try {
      const res = await fetch("/api/admin/eligibility", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          target: "nominee",
          nominee_id: nomineeId,
          eligibility_status: nextStatus,
          eligibility_note: noteText,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setOfficialNominees(prevNominees);
        notify("err", json.error || "Failed to update nominee eligibility.");
      } else {
        notify(
          "ok",
          nextStatus === "INELIGIBLE"
            ? "Nominee marked Ineligible and removed from Top 5 approval."
            : "Nominee marked Eligible."
        );
        await loadModeration({ silent: true });
      }
    } catch {
      setOfficialNominees(prevNominees);
      notify("err", "Failed to update nominee eligibility.");
    } finally {
      setSavingNomineeId(null);
    }
  };

  const handlePromoteCategory = async (categoryId: number) => {
    setPromotingKey(`cat-${categoryId}`);
    try {
      const res = await fetch("/api/admin/promote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ category_id: categoryId, top_n: 5 }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json || json.ok === false) {
        notify(
          "err",
          (json && typeof json.error === "string" && json.error) ||
            `Promotion failed (HTTP ${res.status}).`
        );
      } else if (Number(json.promoted_count ?? 0) === 0) {
        notify(
          "err",
          `No eligible Phase 1 nominations found to promote in this category (skipped ${json.skipped_ineligible ?? 0} ineligible).`
        );
        await loadModeration({ silent: true });
      } else {
        notify(
          "ok",
          `Promoted Top ${json.promoted_count} eligible candidates (skipped ${json.skipped_ineligible ?? 0} ineligible). Select & approve final Top 5 in Tab 3.`
        );
        await loadModeration({ silent: true });
      }
    } catch (err) {
      notify(
        "err",
        err instanceof Error
          ? err.message
          : "Network error while promoting category finalists."
      );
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
      const json = await res.json().catch(() => null);
      if (!res.ok || !json || json.ok === false) {
        notify(
          "err",
          (json && typeof json.error === "string" && json.error) ||
            `Auto-promotion failed (HTTP ${res.status}).`
        );
      } else if (Number(json.promoted_count ?? 0) === 0) {
        notify(
          "err",
          `No eligible Member & Duo nominations found to promote (skipped ${json.skipped_ineligible ?? 0} ineligible).`
        );
        await loadModeration({ silent: true });
      } else {
        notify(
          "ok",
          `Promoted ${json.promoted_count} eligible finalists across ${json.categories_processed} Member & Duo categories (skipped ${json.skipped_ineligible ?? 0} ineligible).`
        );
        await loadModeration({ silent: true });
      }
    } catch (err) {
      notify(
        "err",
        err instanceof Error
          ? err.message
          : "Network error while auto-promoting finalists."
      );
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
          `Merged ${json.merged_rows} nominations into "${mergeTitle.trim()}" (${json.total_count} total) — queued for Top 5 Approval in Tab 3!`
        );
        setSelectedRawKeys([]);
        setMergeTitle("");
        setMergeIconUrl("");
        setMergeQuote("");
        await loadModeration({ silent: true });
      }
    } finally {
      setMerging(false);
    }
  };

  const handleToggleNomineeApproval = async (
    nomineeId: string,
    nextApproved: boolean
  ) => {
    const prevNominees = officialNominees;

    // Optimistic toggle
    setOfficialNominees((prev) =>
      prev.map((n) =>
        n.id === nomineeId ? { ...n, is_approved: nextApproved } : n
      )
    );

    setSavingNomineeId(nomineeId);
    try {
      const res = await fetch("/api/admin/approve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "toggle_nominee",
          nominee_id: nomineeId,
          is_approved: nextApproved,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setOfficialNominees(prevNominees);
        notify("err", json.error || "Failed to update approval status.");
      } else {
        notify(
          "ok",
          nextApproved
            ? "Finalist approved into category Top 5!"
            : "Finalist removed from Top 5 approval."
        );
        await loadModeration({ silent: true });
      }
    } catch {
      setOfficialNominees(prevNominees);
      notify("err", "Failed to update approval status.");
    } finally {
      setSavingNomineeId(null);
    }
  };

  const handleApproveCategory = async (
    categoryId: number,
    isApproved: boolean
  ) => {
    setApprovingCatId(categoryId);
    try {
      const res = await fetch("/api/admin/approve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "approve_category",
          category_id: categoryId,
          is_approved: isApproved,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json) {
        notify(
          "err",
          (json && typeof json.error === "string" && json.error) ||
            `Category approval failed (HTTP ${res.status}).`
        );
      } else {
        notify(
          "ok",
          isApproved
            ? `Approved Top ${json.updated_count} eligible finalists in category!`
            : `Unapproved ${json.updated_count} finalists in category.`
        );
        await loadModeration({ silent: true });
      }
    } catch (err) {
      notify(
        "err",
        err instanceof Error
          ? err.message
          : "Network error while updating category approval."
      );
    } finally {
      setApprovingCatId(null);
    }
  };

  const handleApproveTop5All = async () => {
    setApprovingAllTop5(true);
    try {
      const res = await fetch("/api/admin/approve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "approve_top_5_all" }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json) {
        notify(
          "err",
          (json && typeof json.error === "string" && json.error) ||
            `Failed to approve Top 5 across categories (HTTP ${res.status}).`
        );
      } else {
        notify(
          "ok",
          `Approved ${json.approved_count} eligible Top 5 finalists across ${json.categories_ready} categories.`
        );
        await loadModeration({ silent: true });
      }
    } catch (err) {
      notify(
        "err",
        err instanceof Error
          ? err.message
          : "Network error while approving Top 5 finalists."
      );
    } finally {
      setApprovingAllTop5(false);
    }
  };

  const handleSyncAndLockTop5All = async () => {
    setSyncingTop5All(true);
    try {
      const res = await fetch("/api/admin/promote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          auto_promote_all_categories: true,
          top_n: 5,
          lock_top5: true,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json || json.ok === false) {
        notify(
          "err",
          (json && typeof json.error === "string" && json.error) ||
            `Failed to generate and lock Top 5 eligible finalists (HTTP ${res.status}).`
        );
      } else {
        const approved = Number(json.approved_count ?? json.approvedCount ?? 0);
        const promoted = Number(json.promoted_count ?? json.promotedCount ?? 0);
        const updatedCats = Number(
          json.categories_updated ?? json.categoriesUpdated ?? 0
        );
        if (approved === 0 && promoted === 0) {
          notify(
            "err",
            `No eligible Phase 1 nominations or existing eligible finalists found to lock across ${json.categories_processed ?? 24} categories (skipped ${json.skipped_ineligible ?? 0} ineligible).`
          );
        } else {
          notify(
            "ok",
            `Synced & locked ${approved} eligible Top 5 finalists across ${updatedCats} updated categories (${json.categories_with_five ?? 0}/${json.categories_processed ?? 24} full Top 5, skipped ${json.skipped_ineligible ?? 0} ineligible).`
          );
        }
        await loadModeration({ silent: true });
      }
    } catch (err) {
      notify(
        "err",
        err instanceof Error
          ? err.message
          : "Network error while generating and locking Top 5 finalists."
      );
    } finally {
      setSyncingTop5All(false);
    }
  };

  const handleSyncAndLockCategoryTop5 = async (categoryId: number) => {
    setSyncingTop5CatId(categoryId);
    try {
      const res = await fetch("/api/admin/promote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category_id: categoryId,
          top_n: 5,
          lock_top5: true,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json || json.ok === false) {
        notify(
          "err",
          (json && typeof json.error === "string" && json.error) ||
            `Failed to sync and lock Top 5 eligible finalists (HTTP ${res.status}).`
        );
      } else {
        const approved = Number(json.approved_count ?? json.approvedCount ?? 0);
        const promoted = Number(json.promoted_count ?? json.promotedCount ?? 0);
        if (approved === 0 && promoted === 0) {
          notify(
            "err",
            `No eligible finalists available to lock in this category (skipped ${json.skipped_ineligible ?? 0} ineligible).`
          );
        } else {
          notify(
            "ok",
            `Synced & locked ${approved} eligible Top 5 finalists for category (skipped ${json.skipped_ineligible ?? 0} ineligible).`
          );
        }
        await loadModeration({ silent: true });
      }
    } catch (err) {
      notify(
        "err",
        err instanceof Error
          ? err.message
          : "Network error while syncing and locking category Top 5."
      );
    } finally {
      setSyncingTop5CatId(null);
    }
  };

  const handleDeployVoting = async (allowPartial = false) => {
    setOpeningVoting(true);
    try {
      const res = await fetch("/api/admin/approve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "deploy_voting",
          allow_partial: allowPartial,
          phase_end_at: fromMytDatetimeLocalValue(phaseEndInput),
          show_live_percentages: settings.show_live_percentages,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        if (json.requires_confirmation && json.readiness) {
          setDeployConfirm({
            error: json.error,
            readiness: json.readiness as DeployReadiness,
          });
        } else {
          notify("err", json.error || "Could not deploy Voting.");
        }
      } else {
        setDeployConfirm(null);
        setSettings(json.settings);
        notify(
          "ok",
          `Voting is now DEPLOYED & LIVE with ${json.approved_count} admin-approved finalists (${json.categories_with_five}/${json.total_categories} categories with full Top 5)!`
        );
        await loadModeration({ silent: true });
      }
    } finally {
      setOpeningVoting(false);
    }
  };

  const handleUndeployVoting = async () => {
    setOpeningVoting(true);
    try {
      const res = await fetch("/api/admin/approve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "undeploy_voting" }),
      });
      const json = await res.json();
      if (!res.ok) {
        notify("err", json.error || "Could not pause Voting.");
      } else {
        setSettings(json.settings);
        setDeployConfirm(null);
        notify(
          "ok",
          "Voting paused and returned to Nomination Review. /vote now shows Voting Coming Soon."
        );
        await loadModeration({ silent: true });
      }
    } finally {
      setOpeningVoting(false);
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
        await loadModeration({ silent: true });
      }
    } finally {
      setSavingNomineeId(null);
    }
  };

  const handleDeleteNominee = async (nomId: string) => {
    const prevNominees = officialNominees;

    // Optimistic removal
    setOfficialNominees((prev) => prev.filter((n) => n.id !== nomId));
    setSavingNomineeId(nomId);
    try {
      const res = await fetch(`/api/admin/nominees/${nomId}`, {
        method: "DELETE",
      });
      if (res.ok) {
        notify("ok", "Removed official nominee.");
        await loadModeration({ silent: true });
      } else {
        setOfficialNominees(prevNominees);
        notify("err", "Failed to remove official nominee.");
      }
    } catch {
      setOfficialNominees(prevNominees);
      notify("err", "Failed to remove official nominee.");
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
        notify(
          "ok",
          `Added "${manualTitle.trim()}" as Eligible · Pending Top 5 Approval.`
        );
        setManualTitle("");
        setManualSubtitle("");
        setManualAvatar("");
        setManualQuote("");
        await loadModeration({ silent: true });
      }
    } finally {
      setAddingManual(false);
    }
  };

  const memberAndDuoCats = useMemo(
    () =>
      categories.filter(
        (c) => c.category_type === "MEMBER" || c.category_type === "DUO"
      ),
    [categories]
  );
  const customCats = useMemo(
    () => categories.filter((c) => c.category_type === "CUSTOM"),
    [categories]
  );
  const officialNomineesByCat = useMemo(() => {
    const map = new Map<number, OfficialNominee[]>();
    for (const n of officialNominees) {
      const arr = map.get(n.category_id);
      if (arr) arr.push(n);
      else map.set(n.category_id, [n]);
    }
    return map;
  }, [officialNominees]);

  const filteredPolishCategories = useMemo(() => {
    return categories
      .map((cat) => {
        const catNoms = officialNomineesByCat.get(cat.id) ?? [];
        const eligibleNoms = catNoms
          .filter((n) => n.eligibility_status !== "INELIGIBLE")
          .sort((a, b) => {
            const aApp = a.is_approved === true ? 0 : 1;
            const bApp = b.is_approved === true ? 0 : 1;
            if (aApp !== bApp) return aApp - bApp;
            return (
              a.sort_order - b.sort_order ||
              b.nomination_count - a.nomination_count ||
              a.display_name.localeCompare(b.display_name)
            );
          });
        const ineligibleNoms = catNoms.filter(
          (n) => n.eligibility_status === "INELIGIBLE"
        );

        const mList = memberTallies[cat.id] ?? [];
        const cList = customTallies[cat.id] ?? [];
        const isMemberOrDuo =
          cat.category_type === "MEMBER" || cat.category_type === "DUO";

        const phase1EligibleTop5 = isMemberOrDuo
          ? mList
              .filter((item) => item.eligibility_status !== "INELIGIBLE")
              .sort(
                (a, b) =>
                  b.count - a.count ||
                  a.display_name.localeCompare(b.display_name)
              )
              .slice(0, MAX_APPROVED_NOMINEES_PER_CATEGORY)
              .map((item) => ({
                key: item.key,
                label: item.display_name,
                subtitle: item.subtitle,
                count: item.count,
              }))
          : cList
              .filter((item) => item.eligibility_status !== "INELIGIBLE")
              .sort(
                (a, b) =>
                  b.count - a.count ||
                  (a.sample_labels[0] ?? a.custom_normalized).localeCompare(
                    b.sample_labels[0] ?? b.custom_normalized
                  )
              )
              .slice(0, MAX_APPROVED_NOMINEES_PER_CATEGORY)
              .map((item) => ({
                key: item.custom_normalized,
                label: item.sample_labels[0] ?? item.custom_normalized,
                subtitle: "Community Nominee",
                count: item.count,
              }));

        const officialIneligibleKeySet = new Set<string>();
        for (const n of ineligibleNoms) {
          const k =
            n.target_discord_id ??
            n.duo_pair_key ??
            (n.nominee_type === "CUSTOM"
              ? normalizeCustomValue(n.display_name)
              : null);
          if (k) officialIneligibleKeySet.add(k);
        }

        const phase1Ineligible = isMemberOrDuo
          ? mList
              .filter(
                (item) =>
                  item.eligibility_status === "INELIGIBLE" &&
                  !officialIneligibleKeySet.has(item.key)
              )
              .map((item) => ({
                key: item.key,
                label: item.display_name,
                subtitle: item.subtitle,
                count: item.count,
                note: item.eligibility_note,
              }))
          : cList
              .filter(
                (item) =>
                  item.eligibility_status === "INELIGIBLE" &&
                  !officialIneligibleKeySet.has(item.custom_normalized)
              )
              .map((item) => ({
                key: item.custom_normalized,
                label: item.sample_labels[0] ?? item.custom_normalized,
                subtitle: "Custom Submission",
                count: item.count,
                note: item.eligibility_note,
              }));

        const catApprovedCount = eligibleNoms.filter(
          (n) => n.is_approved === true
        ).length;
        const totalIneligibleCount =
          ineligibleNoms.length + phase1Ineligible.length;

        if (
          polishFilter === "NEEDS_TOP_5" &&
          catApprovedCount >= MAX_APPROVED_NOMINEES_PER_CATEGORY
        ) {
          return null;
        }
        if (
          polishFilter === "READY" &&
          catApprovedCount < MAX_APPROVED_NOMINEES_PER_CATEGORY
        ) {
          return null;
        }
        if (polishFilter === "HAS_INELIGIBLE" && totalIneligibleCount === 0) {
          return null;
        }

        return {
          cat,
          catNoms,
          eligibleNoms,
          ineligibleNoms,
          phase1EligibleTop5,
          phase1Ineligible,
          catApprovedCount,
          totalIneligibleCount,
          isTop5Ready:
            catApprovedCount === MAX_APPROVED_NOMINEES_PER_CATEGORY,
        };
      })
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null);
  }, [
    categories,
    officialNomineesByCat,
    memberTallies,
    customTallies,
    polishFilter,
  ]);

  const currentCustomItems = customTallies[selectedCustomCatId] ?? [];
  const selectedCustomCat = useMemo(
    () => categories.find((c) => c.id === selectedCustomCatId) ?? null,
    [categories, selectedCustomCatId]
  );
  const selectedCustomPredefined = useMemo(
    () =>
      selectedCustomCat
        ? getPredefinedCategoryConfig(selectedCustomCat)
        : null,
    [selectedCustomCat]
  );
  const selectedManualCat = useMemo(
    () => categories.find((c) => c.id === manualCatId) ?? null,
    [categories, manualCatId]
  );
  const selectedManualPredefined = useMemo(
    () =>
      selectedManualCat
        ? getPredefinedCategoryConfig(selectedManualCat)
        : null,
    [selectedManualCat]
  );
  const filteredOptionalNotes = useMemo(() => {
    const q = notesSearch.trim().toLowerCase();
    return optionalNotes.filter((item) => {
      if (
        notesCategoryFilter !== "ALL" &&
        item.category_id !== notesCategoryFilter
      ) {
        return false;
      }
      if (!q) return true;
      const hay = [
        item.reason,
        item.nominee_label,
        item.nominee_subtitle ?? "",
        item.category_name,
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [optionalNotes, notesCategoryFilter, notesSearch]);

  const toggleExpandedReason = (key: string) => {
    setExpandedReasonKeys((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const votingDeployed = settings.voting_deployed === true;

  return (
    <PageReveal className="mx-auto max-w-[1380px] px-4 py-8 sm:py-10 space-y-6">
      {/* Top Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-white/[0.08] pb-5">
        <div>
          <div className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.18em] text-gold-300">
            <ShieldCheck className="h-4 w-4" />
            MYWAV Awards 2026 · Control Center
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-white mt-1">
            Admin Eligibility Review &amp; Voting Deployment
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/speech/host"
            className="btn-glass inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold focus-ring"
          >
            <MessageSquareText className="h-4 w-4 text-gold-300" />
            Host Speech Desk
          </Link>
          <Link
            href="/speech/live"
            target="_blank"
            rel="noopener noreferrer"
            className="btn-glass inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold focus-ring"
          >
            <ExternalLink className="h-3.5 w-3.5 text-zinc-300" />
            Live Speech Tab
          </Link>
          <Link
            href="/live"
            className="inline-flex items-center gap-2 rounded-full border border-gold-400/40 bg-gold-500/15 px-4 py-2 text-xs font-bold text-gold-300 hover:bg-gold-500/25 pressable focus-ring"
          >
            <Radio className="h-4 w-4" />
            Open /live Presenter Stage
          </Link>
          <button
            type="button"
            onClick={() => loadModeration({ silent: !loadingMod })}
            className="btn-glass inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold focus-ring"
          >
            <RefreshCw
              className={cn(
                "h-3.5 w-3.5",
                refreshingMod && "animate-spin text-gold-300"
              )}
            />
            Refresh
          </button>
        </div>
      </div>

      {migrationNeeded && (
        <div className="rounded-2xl border border-amber-400/40 bg-amber-500/10 px-4 py-3 text-xs sm:text-sm text-amber-200 flex items-start gap-2.5">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-300" />
          <span>
            Run{" "}
            <code className="rounded-lg bg-black/35 px-1.5 py-0.5 font-mono text-xs text-gold-200">
              supabase/migrations/2026_checkin_streak_wallet_and_full_ballot.sql
            </code>{" "}
            in Supabase SQL Editor to enable 7-day check-in streaks, ticket
            wallets, and atomic 24-category voting.
          </span>
        </div>
      )}

      <AnimatePresence>
        {bannerMsg && (
          <>
            <motion.div
              key="admin-banner-msg"
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: DURATIONS.micro, ease: MAC_EASE }}
              className={cn(
                "rounded-2xl border px-4 py-3 text-xs sm:text-sm flex items-center justify-between gap-3",
                bannerMsg.type === "ok"
                  ? "border-emerald-400/40 bg-emerald-500/10 text-emerald-200"
                  : "border-rose-400/40 bg-rose-500/10 text-rose-200"
              )}
            >
              <span>{bannerMsg.text}</span>
              <button
                type="button"
                onClick={() => setBannerMsg(null)}
                className="text-xs underline opacity-80 hover:opacity-100 pressable shrink-0"
              >
                Dismiss
              </button>
            </motion.div>

            {/* Fixed viewport toast so feedback is always visible while scrolled down in Tab 3 */}
            <motion.div
              key="admin-floating-toast"
              role="status"
              aria-live="polite"
              initial={{ opacity: 0, y: 12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.98 }}
              transition={{ duration: DURATIONS.micro, ease: MAC_EASE }}
              className={cn(
                "fixed bottom-20 lg:bottom-6 right-4 z-50 max-w-md rounded-2xl border px-4 py-3 text-xs sm:text-sm shadow-[0_18px_50px_rgba(0,0,0,0.75)] backdrop-blur-xl flex items-start justify-between gap-3",
                bannerMsg.type === "ok"
                  ? "border-emerald-400/50 bg-[#0C1915]/95 text-emerald-100"
                  : "border-rose-400/50 bg-[#1B0D12]/95 text-rose-100"
              )}
            >
              <div className="flex items-start gap-2 min-w-0">
                {bannerMsg.type === "ok" ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-300" />
                ) : (
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-rose-300" />
                )}
                <span className="leading-snug break-words">{bannerMsg.text}</span>
              </div>
              <button
                type="button"
                onClick={() => setBannerMsg(null)}
                aria-label="Dismiss notification"
                className="rounded-full p-1 text-zinc-400 hover:bg-white/[0.08] hover:text-white shrink-0"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            label: "Verified MYWAV Members",
            val: stats.total_members,
            sub: "Synced Discord guild roster",
          },
          {
            label: "Phase 1 Nominations",
            val: stats.total_nominations,
            sub: `Equal-weight picks · ${stats.total_optional_notes} optional notes`,
          },
          {
            label: "Top 5 Readiness",
            val: `${approvalSummary.categoriesWithFive} / ${categories.length || 24}`,
            sub: `${approvalSummary.approved} approved · ${approvalSummary.ineligible} ineligible`,
          },
          {
            label: "Ballots & Votes Cast",
            val: stats.total_ballots,
            sub: `${stats.total_votes} category votes · ${stats.today_tickets_claimed} check-ins today (MYT)`,
          },
        ].map((kpi) => (
          <div key={kpi.label} className="panel-card rounded-2xl p-5 space-y-1.5">
            <div className="text-xs font-medium text-zinc-400">{kpi.label}</div>
            <div className="font-mono text-2xl sm:text-3xl font-extrabold tabular-nums text-gold-300">
              {kpi.val}
            </div>
            <div className="text-[11px] text-zinc-500">{kpi.sub}</div>
          </div>
        ))}
      </div>

      {/* Explicit Admin Voting Deployment Gate */}
      <div className="glass-card-gold rounded-3xl p-6 sm:p-7 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.16em] text-gold-300">
                <Rocket className="h-4 w-4" />
                Explicit Voting Deployment Gate
              </span>
              <span
                className={cn(
                  "rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider",
                  votingDeployed
                    ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-300"
                    : "border-amber-400/40 bg-amber-500/15 text-amber-200"
                )}
              >
                {votingDeployed
                  ? "Voting Deployed & Live"
                  : "Nomination Review · Voting Not Deployed"}
              </span>
            </div>

            <h2 className="font-display text-lg sm:text-xl font-bold text-white">
              {votingDeployed
                ? "Top 5 Finalists Deployed to Public Voting"
                : "Approve Top 5 Eligible Finalists & Deploy Voting"}
            </h2>

            <p className="text-xs text-zinc-300 max-w-3xl leading-relaxed">
              Voting never opens automatically on a timer. Review nominee
              eligibility, approve up to{" "}
              <strong className="text-white">5 finalists per category</strong>,
              then click <strong className="text-gold-200">Deploy Voting</strong>.{" "}
              <span className="font-mono text-gold-300 font-semibold tabular-nums">
                {approvalSummary.categoriesWithFive}/{categories.length || 24} Top-5 ready
              </span>{" "}
              ·{" "}
              <span className="font-mono text-emerald-300 font-semibold tabular-nums">
                {approvalSummary.approved} approved
              </span>{" "}
              ·{" "}
              <span className="font-mono text-amber-300 font-semibold tabular-nums">
                {approvalSummary.eligiblePending} eligible pending
              </span>{" "}
              ·{" "}
              <span className="font-mono text-rose-300 font-semibold tabular-nums">
                {approvalSummary.ineligible} ineligible
              </span>
              .
            </p>

            {votingDeployed && settings.voting_deployed_at && (
              <p className="text-[11px] font-mono tabular-nums text-emerald-300/90">
                Deployed at {formatMytDateTime(settings.voting_deployed_at)}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              disabled={syncingTop5All || approvingAllTop5 || openingVoting}
              onClick={handleSyncAndLockTop5All}
              className="btn-glass inline-flex items-center gap-2 rounded-full border-gold-400/40 bg-gold-500/12 px-4 py-2.5 text-xs font-semibold text-gold-200 hover:bg-gold-500/20 focus-ring"
            >
              {syncingTop5All ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Sparkles className="h-4 w-4 text-gold-300" />
              )}
              Generate &amp; Lock Top 5 Eligible (All 24)
            </button>

            {approvalSummary.eligiblePending > 0 && (
              <button
                type="button"
                disabled={approvingAllTop5 || syncingTop5All || openingVoting}
                onClick={handleApproveTop5All}
                className="btn-glass inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-xs font-semibold focus-ring"
              >
                {approvingAllTop5 ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-4 w-4 text-emerald-300" />
                )}
                Approve Top 5 Eligible (All)
              </button>
            )}

            {votingDeployed ? (
              <>
                <button
                  type="button"
                  disabled={openingVoting || syncingTop5All}
                  onClick={() => handleDeployVoting(false)}
                  className="btn-glass inline-flex items-center gap-1.5 rounded-full border-emerald-400/35 bg-emerald-500/12 px-4 py-2.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/20 pressable"
                >
                  {openingVoting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" />
                  )}
                  Re-Deploy / Refresh Voting
                </button>
                <Link
                  href="/vote"
                  className="inline-flex items-center gap-1.5 rounded-full border border-gold-400/40 bg-gold-500/15 px-4 py-2.5 text-xs font-semibold text-gold-200 hover:bg-gold-500/25 pressable"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  View /vote
                </Link>
                <button
                  type="button"
                  disabled={openingVoting}
                  onClick={handleUndeployVoting}
                  className="inline-flex items-center gap-2 rounded-full border border-rose-400/40 bg-rose-500/15 px-4 py-2.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/25 disabled:opacity-50 pressable"
                >
                  {openingVoting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <PauseCircle className="h-4 w-4" />
                  )}
                  Pause Voting (Return to Review)
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={openingVoting || approvalSummary.approved === 0}
                onClick={() => handleDeployVoting(false)}
                className="btn-gold inline-flex items-center gap-2 rounded-full px-6 py-2.5 text-xs sm:text-sm"
              >
                {openingVoting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Rocket className="h-4 w-4" />
                )}
                Deploy Voting
              </button>
            )}
          </div>
        </div>

        {/* Inline confirmation when deploying with <5 approved finalists in some categories */}
        <AnimatePresence>
          {deployConfirm && (
            <motion.div
              key="deploy-confirm-panel"
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: DURATIONS.micro, ease: MAC_EASE }}
              className="rounded-2xl border border-amber-400/40 bg-amber-500/10 p-4 space-y-3"
            >
            <div className="flex items-start gap-2.5 text-xs text-amber-100">
              <AlertTriangle className="h-4 w-4 text-amber-300 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="font-bold text-amber-200">
                  Partial Top-5 Readiness Confirmation
                </div>
                <p>{deployConfirm.error}</p>
                {deployConfirm.readiness.incomplete_category_names.length > 0 && (
                  <p className="text-[11px] text-amber-200/80 font-mono">
                    Incomplete:{" "}
                    {deployConfirm.readiness.incomplete_category_names
                      .slice(0, 8)
                      .join(", ")}
                    {deployConfirm.readiness.incomplete_category_names.length > 8
                      ? ` +${deployConfirm.readiness.incomplete_category_names.length - 8} more`
                      : ""}
                  </p>
                )}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={openingVoting}
                onClick={() => handleDeployVoting(true)}
                className="btn-gold inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs"
              >
                {openingVoting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Confirm &amp; Deploy Voting Anyway
              </button>
              <button
                type="button"
                onClick={() => setDeployConfirm(null)}
                className="btn-glass rounded-full px-4 py-2 text-xs"
              >
                Cancel &amp; Finish Top 5
              </button>
            </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Global Event Controls & Discord Member Sync */}
      <div className="grid gap-5 lg:grid-cols-2">
        {/* Global State Machine */}
        <div className="panel-card rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2 text-sm font-bold text-white border-b border-white/[0.07] pb-3">
            <Settings className="h-4 w-4 text-gold-300" />
            Event Phase &amp; Schedule (MYT / UTC+8)
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label className="text-xs text-zinc-400">Current Phase</label>
              <select
                value={settings.current_phase}
                onChange={(e) =>
                  setSettings((prev) => ({
                    ...prev,
                    current_phase: e.target.value as EventPhase,
                  }))
                }
                className="input-apple h-10 w-full bg-[#121218] px-3 text-xs sm:text-sm"
              >
                {PHASE_SEQUENCE.map((p) => {
                  const requiresDeploy =
                    (p === "PHASE_3_VOTING" || p === "PHASE_4_BLIND") &&
                    !votingDeployed;
                  return (
                    <option key={p} value={p} disabled={requiresDeploy} className="bg-[#121218]">
                      {PHASE_META[p].label}
                      {requiresDeploy ? " (Deploy Voting first)" : ""}
                    </option>
                  );
                })}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs text-zinc-400">
                Phase End Time (MYT UTC+8)
              </label>
              <input
                type="datetime-local"
                value={phaseEndInput}
                onChange={(e) => setPhaseEndInput(e.target.value)}
                className="input-apple h-10 w-full px-3 text-xs sm:text-sm"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs text-zinc-400">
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
              className="input-apple h-10 w-full px-3.5 text-xs sm:text-sm"
            />
          </div>

          <div className="flex flex-col gap-2.5 pt-1">
            <label className="inline-flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.auto_transition}
                onChange={(e) =>
                  setSettings((prev) => ({
                    ...prev,
                    auto_transition: e.target.checked,
                  }))
                }
                className="rounded border-white/20 bg-[#0E0E14] accent-[#D4AF37]"
              />
              Auto-close Phase 1 Nominations when timer ends (Voting still
              requires Deploy Voting)
            </label>

            <label className="inline-flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.show_live_percentages}
                onChange={(e) =>
                  setSettings((prev) => ({
                    ...prev,
                    show_live_percentages: e.target.checked,
                  }))
                }
                className="rounded border-white/20 bg-[#0E0E14] accent-[#D4AF37]"
              />
              Show live % bars in Phase 2 Voting (hidden in Blind Finale)
            </label>
          </div>

          <button
            type="button"
            onClick={handleSaveSettings}
            disabled={savingSettings}
            className="btn-gold inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-xs"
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
        <div className="panel-card rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2 text-sm font-bold text-white border-b border-white/[0.07] pb-3">
            <Users className="h-4 w-4 text-gold-300" />
            Malaysian WAV Server Member Sync
          </div>
          <p className="text-xs text-zinc-300 leading-relaxed">
            Sync all members from the MYWAV Discord guild into{" "}
            <code className="text-gold-300">server_members</code> via Discord
            Bot API (high-resolution 512px avatars), or upload a JSON member
            export if your bot token is not configured yet.
          </p>

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={handleDiscordSync}
              disabled={syncingDiscord}
              className="btn-gold inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-xs"
            >
              {syncingDiscord ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              Sync via Discord Bot API
            </button>

            <label className="btn-glass inline-flex cursor-pointer items-center gap-2 rounded-full px-4 py-2.5 text-xs font-semibold">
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
              className="btn-glass inline-flex items-center gap-1.5 rounded-full px-3.5 py-2.5 text-xs text-zinc-300"
            >
              <Download className="h-3.5 w-3.5" />
              Sample JSON
            </button>
          </div>
        </div>
      </div>

      {/* Phase 1 -> Phase 2 Workbench Tabs */}
      <div className="space-y-5">
        <div className="segmented-track rounded-2xl p-1.5">
          <SegmentedControl
            layoutId="admin-main-tabs"
            value={activeTab}
            onChange={(val) => setActiveTab(val)}
            options={[
              {
                value: "TALLY",
                label: "Tab 1 · Member & Duo Eligibility Review",
                icon: Users,
              },
              {
                value: "MERGE",
                label: "Tab 2 · Custom Category Review & Merge",
                icon: GitMerge,
              },
              {
                value: "POLISH",
                label: `Tab 3 · Finalists & Top 5 Management (${approvalSummary.categoriesWithFive}/${categories.length || 24} Ready)`,
                icon: Sparkles,
              },
              {
                value: "NOTES",
                label: `Tab 4 · Optional Notes (${optionalNotes.length})`,
                icon: MessageSquare,
              },
              {
                value: "RESULTS",
                label: "Tab 5 · Interim Voting Results",
                icon: BarChart3,
              },
              {
                value: "SPEECH",
                label: "Tab 6 · Winner Speech Desk",
                icon: MessageSquareText,
              },
            ]}
          />
        </div>

        {activeTab === "SPEECH" ? (
          <motion.div
            key="SPEECH"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: DURATIONS.fast, ease: MAC_EASE }}
          >
            <HostSpeechDeskClient
              embedded
              categories={categories.map((c) => ({
                id: c.id,
                name: c.name,
                tier: c.tier,
              }))}
            />
          </motion.div>
        ) : loadingMod ? (
          <div className="grid gap-4 md:grid-cols-2">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="panel-card rounded-2xl p-5 h-56 skeleton-pulse space-y-3"
              >
                <div className="h-5 w-48 rounded-lg bg-white/[0.08]" />
                <div className="h-32 rounded-xl bg-white/[0.04]" />
              </div>
            ))}
          </div>
        ) : (
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: DURATIONS.fast, ease: MAC_EASE }}
          >
            {activeTab === "TALLY" ? (
          /* TAB 1: MEMBER & DUO ELIGIBILITY REVIEW & AUTO-TALLY */
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-gold-400/35 bg-gold-500/[0.08] p-4">
              <div>
                <h2 className="font-display text-base font-bold text-white">
                  Incoming Nominations &amp; Eligibility Review (Member &amp; Duo)
                </h2>
                <p className="text-xs text-zinc-300">
                  Mark ineligible nominees before promoting.{" "}
                  <strong>Promote Top 5 Eligible</strong> skips ineligible entries
                  and queues candidates for final Top 5 approval in Tab 3.
                </p>
              </div>
              <button
                type="button"
                onClick={handleAutoPromoteAll}
                disabled={promotingKey !== null}
                className="btn-gold inline-flex items-center gap-2 rounded-full px-4.5 py-2.5 text-xs"
              >
                {promotingKey === "all" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                Auto-Promote Top 5 Eligible (All)
              </button>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              {memberAndDuoCats.map((cat) => {
                const list = memberTallies[cat.id] ?? [];
                return (
                  <div
                    key={cat.id}
                    className="panel-card rounded-2xl p-5 space-y-3.5"
                  >
                    <div className="flex items-start justify-between gap-3 border-b border-white/[0.07] pb-3">
                      <div>
                        <span className="font-mono text-[11px] tabular-nums text-gold-300">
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
                        className="rounded-full border border-gold-400/40 bg-gold-500/15 px-3.5 py-1.5 text-xs font-semibold text-gold-300 hover:bg-gold-500/25 disabled:opacity-40 pressable shrink-0"
                      >
                        {promotingKey === `cat-${cat.id}`
                          ? "Promoting..."
                          : "Promote Top 5 Eligible"}
                      </button>
                    </div>

                    {list.length === 0 ? (
                      <p className="text-xs text-zinc-500 py-3">
                        No nominations submitted yet.
                      </p>
                    ) : (
                      <div className="divide-y divide-white/[0.06] max-h-80 overflow-y-auto rounded-2xl border border-white/[0.07] bg-white/[0.02]">
                        {list.map((item, idx) => {
                          const promoted = officialByCatAndKey.get(
                            `${cat.id}:${item.key}`
                          );
                          const isApproved = promoted?.is_approved === true;
                          const isIneligible =
                            item.eligibility_status === "INELIGIBLE";
                          const noteKey = `${cat.id}:${item.key}`;
                          const noteVal = candidateNotes[noteKey] ?? "";
                          const noteDirty =
                            noteVal.trim() !==
                            (item.eligibility_note ?? "").trim();
                          const busy = busyEligibilityKey === noteKey;

                          return (
                            <div key={item.key} className="px-3 py-2.5 space-y-2">
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <span className="font-mono text-xs font-bold tabular-nums text-zinc-500 w-5">
                                    {idx + 1}.
                                  </span>
                                  <MemberAvatar
                                    src={item.avatar_url}
                                    discordId={
                                      item.target_discord_id ??
                                      item.duo_member_1_id
                                    }
                                    alt={item.display_name}
                                    size={256}
                                    className={cn(
                                      "h-7 w-7 rounded-full border border-white/15 shrink-0",
                                      isIneligible && "opacity-45 grayscale"
                                    )}
                                  />
                                  <div className="min-w-0">
                                    <div
                                      className={cn(
                                        "text-xs font-semibold truncate",
                                        isIneligible
                                          ? "text-zinc-500 line-through"
                                          : "text-white"
                                      )}
                                    >
                                      {item.display_name}
                                    </div>
                                    <div className="text-[10px] text-zinc-400 truncate">
                                      {item.subtitle}
                                    </div>
                                  </div>
                                </div>

                                <div className="flex items-center gap-1.5 shrink-0">
                                  {promoted && !isIneligible && (
                                    <span
                                      className={cn(
                                        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold",
                                        isApproved
                                          ? "bg-emerald-500/15 border-emerald-400/35 text-emerald-300"
                                          : "bg-amber-500/15 border-amber-400/35 text-amber-300"
                                      )}
                                    >
                                      {isApproved ? (
                                        <>
                                          <Check className="h-2.5 w-2.5" />
                                          Top 5
                                        </>
                                      ) : (
                                        <>
                                          <Clock className="h-2.5 w-2.5" />
                                          Queued
                                        </>
                                      )}
                                    </span>
                                  )}

                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() =>
                                      handleSetCandidateEligibility(
                                        cat.id,
                                        item.key,
                                        isIneligible ? "ELIGIBLE" : "INELIGIBLE"
                                      )
                                    }
                                    className={cn(
                                      "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-bold transition",
                                      isIneligible
                                        ? "border-rose-400/40 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25"
                                        : "border-emerald-400/30 bg-emerald-500/10 text-emerald-300 hover:border-rose-400/40 hover:bg-rose-500/10 hover:text-rose-200"
                                    )}
                                    title={
                                      isIneligible
                                        ? "Marked Ineligible — click to restore Eligible"
                                        : "Eligible — click to mark Ineligible"
                                    }
                                  >
                                    {busy ? (
                                      <Loader2 className="h-2.5 w-2.5 animate-spin" />
                                    ) : isIneligible ? (
                                      <Ban className="h-2.5 w-2.5" />
                                    ) : (
                                      <Check className="h-2.5 w-2.5" />
                                    )}
                                    {isIneligible ? "Ineligible" : "Eligible"}
                                  </button>

                                  <span className="rounded bg-white/[0.08] px-2 py-0.5 font-mono text-xs font-bold tabular-nums text-gold-300">
                                    {item.count}
                                  </span>
                                </div>
                              </div>

                              {item.reasons.length > 0 && (
                                <div className="pl-7 space-y-1.5">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      toggleExpandedReason(
                                        `member:${cat.id}:${item.key}`
                                      )
                                    }
                                    className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.1] bg-white/[0.04] px-2.5 py-0.5 text-[10px] font-semibold text-zinc-300 hover:border-gold-400/40 hover:text-gold-200 pressable"
                                  >
                                    <MessageSquare className="h-2.5 w-2.5 text-gold-300" />
                                    <span>
                                      {item.reasons.length} voter note
                                      {item.reasons.length === 1 ? "" : "s"}
                                    </span>
                                    {expandedReasonKeys[
                                      `member:${cat.id}:${item.key}`
                                    ] ? (
                                      <ChevronUp className="h-3 w-3" />
                                    ) : (
                                      <ChevronDown className="h-3 w-3" />
                                    )}
                                  </button>
                                  {expandedReasonKeys[
                                    `member:${cat.id}:${item.key}`
                                  ] && (
                                    <ul className="space-y-1 rounded-xl border border-white/[0.08] bg-[#14141C] p-2.5">
                                      {item.reasons.map((r, rIdx) => (
                                        <li
                                          key={`${rIdx}-${r.slice(0, 16)}`}
                                          className="text-[11px] text-zinc-200 break-words whitespace-pre-wrap leading-relaxed"
                                        >
                                          <span className="font-mono text-[10px] text-gold-300/80 mr-1.5">
                                            #{rIdx + 1}
                                          </span>
                                          &ldquo;{r}&rdquo;
                                        </li>
                                      ))}
                                    </ul>
                                  )}
                                </div>
                              )}

                              <div className="flex items-center gap-1.5 pl-7">
                                <input
                                  type="text"
                                  maxLength={280}
                                  value={noteVal}
                                  onChange={(e) =>
                                    setCandidateNotes((prev) => ({
                                      ...prev,
                                      [noteKey]: e.target.value,
                                    }))
                                  }
                                  placeholder="Optional eligibility note / reason..."
                                  className="h-7 flex-1 rounded border border-white/[0.08] bg-[#14141C] px-2 text-[11px] text-zinc-300 placeholder:text-zinc-600 focus:border-gold-400/50 focus:outline-none"
                                />
                                {noteDirty && (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() =>
                                      handleSetCandidateEligibility(
                                        cat.id,
                                        item.key,
                                        item.eligibility_status
                                      )
                                    }
                                    className="inline-flex items-center gap-1 rounded border border-gold-400/40 bg-gold-500/15 px-2 py-1 text-[10px] font-semibold text-gold-300 hover:bg-gold-500/25"
                                  >
                                    <Save className="h-2.5 w-2.5" />
                                    Save Note
                                  </button>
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
          </div>
        ) : activeTab === "MERGE" ? (
          /* TAB 2: CUSTOM CATEGORY REVIEW & MERGE WORKBENCH */
          <div className="grid gap-5 lg:grid-cols-[1.2fr_0.8fr]">
            <div className="panel-card rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] pb-3">
                <h2 className="font-display text-base font-bold text-white">
                  Raw Submissions (Eligibility &amp; Similarity Grouping)
                </h2>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={selectedCustomCatId}
                    onChange={(e) => {
                      setSelectedCustomCatId(Number(e.target.value));
                      setSelectedRawKeys([]);
                    }}
                    className="input-apple h-9 bg-[#121218] px-3 text-xs font-semibold"
                  >
                    {customCats.map((c) => (
                      <option key={c.id} value={c.id} className="bg-[#121218]">
                        #{c.sort_order} · {c.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={
                      currentCustomItems.length === 0 || promotingKey !== null
                    }
                    onClick={() => handlePromoteCategory(selectedCustomCatId)}
                    className="rounded-full border border-gold-400/40 bg-gold-500/15 px-3.5 py-1.5 text-xs font-semibold text-gold-300 hover:bg-gold-500/25 disabled:opacity-40 pressable shrink-0"
                  >
                    {promotingKey === `cat-${selectedCustomCatId}`
                      ? "Promoting..."
                      : "Promote Top 5 Eligible"}
                  </button>
                </div>
              </div>

              {selectedCustomPredefined && (
                <div className="rounded-xl border border-gold-400/30 bg-gold-500/[0.08] px-3.5 py-2.5 text-xs text-gold-100">
                  {selectedCustomPredefined.adminBannerLabel} Review eligibility
                  below and click <strong>Promote Top 5 Eligible</strong> (or
                  merge any legacy entries on the right).
                </div>
              )}

              {currentCustomItems.length === 0 ? (
                <p className="py-10 text-center text-xs text-zinc-500">
                  No custom submissions in this category yet.
                </p>
              ) : (
                <div className="divide-y divide-white/[0.06] max-h-[520px] overflow-y-auto rounded-2xl border border-white/[0.08] bg-white/[0.02]">
                  {currentCustomItems.map((item) => {
                    const checked = selectedRawKeys.includes(
                      item.custom_normalized
                    );
                    const isIneligible =
                      item.eligibility_status === "INELIGIBLE";
                    const promoted = officialByCatAndKey.get(
                      `${selectedCustomCatId}:custom:${item.custom_normalized}`
                    );
                    const isApproved = promoted?.is_approved === true;
                    const noteKey = `${selectedCustomCatId}:${item.custom_normalized}`;
                    const noteVal = candidateNotes[noteKey] ?? "";
                    const noteDirty =
                      noteVal.trim() !== (item.eligibility_note ?? "").trim();
                    const busy = busyEligibilityKey === noteKey;

                    return (
                      <div
                        key={item.custom_normalized}
                        className={cn(
                          "px-3.5 py-2.5 space-y-2 transition",
                          checked
                            ? "bg-gold-500/15"
                            : isIneligible
                              ? "bg-rose-500/[0.04]"
                              : "hover:bg-white/[0.04]"
                        )}
                      >
                        <div className="flex items-center justify-between gap-3">
                          <label className="flex cursor-pointer items-center gap-3 min-w-0 flex-1">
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
                                <span
                                  className={cn(
                                    "text-sm font-semibold",
                                    isIneligible
                                      ? "text-zinc-500 line-through"
                                      : "text-white"
                                  )}
                                >
                                  {item.sample_labels.join(" / ")}
                                </span>
                                <span className="rounded bg-white/[0.08] px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-zinc-400">
                                  Cluster #{item.cluster_id}
                                </span>
                              </div>
                            </div>
                          </label>

                          <div className="flex items-center gap-2 shrink-0">
                            {promoted && !isIneligible && (
                              <span
                                className={cn(
                                  "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold",
                                  isApproved
                                    ? "bg-emerald-500/15 border-emerald-400/35 text-emerald-300"
                                    : "bg-amber-500/15 border-amber-400/35 text-amber-300"
                                )}
                              >
                                {isApproved ? (
                                  <>
                                    <Check className="h-2.5 w-2.5" />
                                    Top 5
                                  </>
                                ) : (
                                  <>
                                    <Clock className="h-2.5 w-2.5" />
                                    Queued
                                  </>
                                )}
                              </span>
                            )}
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                handleSetCandidateEligibility(
                                  selectedCustomCatId,
                                  item.custom_normalized,
                                  isIneligible ? "ELIGIBLE" : "INELIGIBLE"
                                )
                              }
                              className={cn(
                                "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-bold transition",
                                isIneligible
                                  ? "border-rose-400/40 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25"
                                  : "border-emerald-400/30 bg-emerald-500/10 text-emerald-300 hover:border-rose-400/40 hover:bg-rose-500/10 hover:text-rose-200"
                              )}
                            >
                              {busy ? (
                                <Loader2 className="h-2.5 w-2.5 animate-spin" />
                              ) : isIneligible ? (
                                <Ban className="h-2.5 w-2.5" />
                              ) : (
                                <Check className="h-2.5 w-2.5" />
                              )}
                              {isIneligible ? "Ineligible" : "Eligible"}
                            </button>

                            <span className="rounded bg-white/[0.08] px-2 py-0.5 font-mono text-xs font-bold tabular-nums text-gold-300">
                              {item.count}
                            </span>
                          </div>
                        </div>

                        {item.reasons.length > 0 && (
                          <div className="pl-6 space-y-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                toggleExpandedReason(
                                  `custom:${selectedCustomCatId}:${item.custom_normalized}`
                                )
                              }
                              className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.1] bg-white/[0.04] px-2.5 py-0.5 text-[10px] font-semibold text-zinc-300 hover:border-gold-400/40 hover:text-gold-200 pressable"
                            >
                              <MessageSquare className="h-2.5 w-2.5 text-gold-300" />
                              <span>
                                {item.reasons.length} voter note
                                {item.reasons.length === 1 ? "" : "s"}
                              </span>
                              {expandedReasonKeys[
                                `custom:${selectedCustomCatId}:${item.custom_normalized}`
                              ] ? (
                                <ChevronUp className="h-3 w-3" />
                              ) : (
                                <ChevronDown className="h-3 w-3" />
                              )}
                            </button>
                            {expandedReasonKeys[
                              `custom:${selectedCustomCatId}:${item.custom_normalized}`
                            ] && (
                              <ul className="space-y-1 rounded-xl border border-white/[0.08] bg-[#14141C] p-2.5">
                                {item.reasons.map((r, rIdx) => (
                                  <li
                                    key={`${rIdx}-${r.slice(0, 16)}`}
                                    className="text-[11px] text-zinc-200 break-words whitespace-pre-wrap leading-relaxed"
                                  >
                                    <span className="font-mono text-[10px] text-gold-300/80 mr-1.5">
                                      #{rIdx + 1}
                                    </span>
                                    &ldquo;{r}&rdquo;
                                  </li>
                                ))}
                              </ul>
                            )}
                          </div>
                        )}

                        <div className="flex items-center gap-1.5 pl-6">
                          <input
                            type="text"
                            maxLength={280}
                            value={noteVal}
                            onChange={(e) =>
                              setCandidateNotes((prev) => ({
                                ...prev,
                                [noteKey]: e.target.value,
                              }))
                            }
                            placeholder="Optional eligibility note / reason..."
                            className="h-7 flex-1 rounded border border-white/[0.08] bg-[#14141C] px-2 text-[11px] text-zinc-300 placeholder:text-zinc-600 focus:border-gold-400/50 focus:outline-none"
                          />
                          {noteDirty && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                handleSetCandidateEligibility(
                                  selectedCustomCatId,
                                  item.custom_normalized,
                                  item.eligibility_status
                                )
                              }
                              className="inline-flex items-center gap-1 rounded border border-gold-400/40 bg-gold-500/15 px-2 py-1 text-[10px] font-semibold text-gold-300 hover:bg-gold-500/25"
                            >
                              <Save className="h-2.5 w-2.5" />
                              Save Note
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Right Merge & Queue Panel */}
            <div className="glass-card-gold rounded-2xl p-5 space-y-4 h-fit">
              <div className="flex items-center gap-2 font-display text-base font-bold text-white border-b border-white/[0.07] pb-3">
                <GitMerge className="h-4 w-4 text-gold-300" />
                Merge &amp; Queue for Top 5 Approval
              </div>
              <p className="text-xs text-zinc-300">
                Selected raw entries:{" "}
                <strong className="font-mono tabular-nums text-gold-300">
                  {selectedRawKeys.length}
                </strong>
              </p>

              <div className="space-y-1.5">
                <label className="text-xs text-zinc-300">
                  Clean Official Title *
                </label>
                <input
                  type="text"
                  value={mergeTitle}
                  onChange={(e) => setMergeTitle(e.target.value)}
                  placeholder='e.g. "Kotone Bot"'
                  className="input-apple h-10 w-full px-3.5 text-sm"
                />
                {selectedCustomPredefined && (
                  <div className="pt-1 space-y-1.5">
                    <div className="text-[11px] text-zinc-400">
                      {selectedCustomPredefined.adminQuickPickLabel}
                    </div>
                    <div
                      className={cn(
                        "flex flex-wrap gap-1.5",
                        selectedCustomPredefined.options.length > 10 &&
                          "max-h-40 overflow-y-auto pr-1"
                      )}
                    >
                      {selectedCustomPredefined.options.map((title) => (
                        <button
                          key={title}
                          type="button"
                          onClick={() => setMergeTitle(title)}
                          className={cn(
                            "rounded-full border px-2.5 py-1 text-[11px] transition pressable text-left",
                            mergeTitle === title
                              ? "border-gold-400 bg-gold-500/20 text-gold-200 font-semibold"
                              : "border-white/[0.1] bg-[#14141C] text-zinc-300 hover:border-gold-400/40 hover:text-white"
                          )}
                        >
                          {title}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="text-xs text-zinc-300">
                  Icon / Cover Image URL (optional)
                </label>
                <input
                  type="url"
                  value={mergeIconUrl}
                  onChange={(e) => setMergeIconUrl(e.target.value)}
                  placeholder="https://..."
                  className="input-apple h-10 w-full px-3.5 text-sm"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs text-zinc-300">
                  1-Line Campaign Quote (optional)
                </label>
                <input
                  type="text"
                  maxLength={140}
                  value={mergeQuote}
                  onChange={(e) => setMergeQuote(e.target.value)}
                  placeholder="Short hype line for the voting card..."
                  className="input-apple h-10 w-full px-3.5 text-sm"
                />
              </div>

              <button
                type="button"
                disabled={merging || selectedRawKeys.length === 0}
                onClick={handleMergeAndPromote}
                className="btn-gold w-full inline-flex items-center justify-center gap-2 rounded-full px-4 py-3 text-xs"
              >
                {merging ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <GitMerge className="h-4 w-4" />
                )}
                Merge &amp; Queue for Top 5 Review
              </button>
            </div>
          </div>
        ) : activeTab === "POLISH" ? (
          /* TAB 3: FINALISTS & TOP 5 MANAGEMENT */
          <div className="space-y-5">
            {/* Top 5 Eligibility Filtering & Sync Banner */}
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-gold-400/35 bg-gold-500/[0.08] p-4">
              <div className="space-y-1">
                <h2 className="font-display text-base font-bold text-white">
                  Finalists &amp; Top 5 Management (All 24 Categories)
                </h2>
                <p className="text-xs text-zinc-300 max-w-3xl">
                  Strict eligibility filtering is enforced automatically: any
                  nominee marked{" "}
                  <strong className="text-rose-300">Ineligible</strong> in
                  moderation is excluded from Top 5 finalist selection and
                  cannot be deployed to voting unless explicitly restored to
                  Eligible.
                </p>
              </div>
              <button
                type="button"
                disabled={syncingTop5All || approvingAllTop5}
                onClick={handleSyncAndLockTop5All}
                className="btn-gold inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-xs shrink-0"
              >
                {syncingTop5All ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4" />
                )}
                Generate &amp; Lock Top 5 Eligible (All 24 Categories)
              </button>
            </div>

            {/* Manual Add Box */}
            <div className="panel-card rounded-2xl p-5 space-y-4">
              <div className="flex items-center gap-2 text-sm font-bold text-white">
                <Plus className="h-4 w-4 text-gold-300" />
                Add Official Nominee Manually (Starts Eligible · Pending Top 5)
              </div>
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
                <select
                  value={manualCatId}
                  onChange={(e) => {
                    const nextCatId = Number(e.target.value);
                    setManualCatId(nextCatId);
                    const nextCat = categories.find((c) => c.id === nextCatId);
                    const nextPredefined = nextCat
                      ? getPredefinedCategoryConfig(nextCat)
                      : null;
                    if (nextPredefined && !nextPredefined.allowCustomOther) {
                      setManualTitle((prev) =>
                        nextPredefined.options.some((opt) => opt === prev)
                          ? prev
                          : ""
                      );
                    }
                  }}
                  className="input-apple h-9 bg-[#121218] px-3 text-xs"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id} className="bg-[#121218]">
                      #{c.sort_order} · {c.name}
                    </option>
                  ))}
                </select>
                {selectedManualPredefined &&
                !selectedManualPredefined.allowCustomOther ? (
                  <select
                    value={manualTitle}
                    onChange={(e) => setManualTitle(e.target.value)}
                    className="input-apple h-9 bg-[#121218] px-3 text-xs"
                  >
                    <option value="" className="bg-[#121218]">
                      {selectedManualPredefined.adminManualPlaceholder}
                    </option>
                    {selectedManualPredefined.options.map((title) => (
                      <option
                        key={title}
                        value={title}
                        className="bg-[#121218]"
                      >
                        {title}
                      </option>
                    ))}
                  </select>
                ) : (
                  <>
                    <input
                      type="text"
                      list={
                        selectedManualPredefined
                          ? `manual-predefined-options-${selectedManualPredefined.key}`
                          : undefined
                      }
                      value={manualTitle}
                      onChange={(e) => setManualTitle(e.target.value)}
                      placeholder={
                        selectedManualPredefined?.adminManualPlaceholder ??
                        "Display Name *"
                      }
                      className="input-apple h-9 px-3 text-xs"
                    />
                    {selectedManualPredefined && (
                      <datalist
                        id={`manual-predefined-options-${selectedManualPredefined.key}`}
                      >
                        {selectedManualPredefined.options.map((title) => (
                          <option key={title} value={title} />
                        ))}
                      </datalist>
                    )}
                  </>
                )}
                <input
                  type="text"
                  value={manualSubtitle}
                  onChange={(e) => setManualSubtitle(e.target.value)}
                  placeholder="Subtitle / @handle"
                  className="input-apple h-9 px-3 text-xs"
                />
                <input
                  type="url"
                  value={manualAvatar}
                  onChange={(e) => setManualAvatar(e.target.value)}
                  placeholder="Avatar / Icon URL"
                  className="input-apple h-9 px-3 text-xs"
                />
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={manualQuote}
                    onChange={(e) => setManualQuote(e.target.value)}
                    placeholder="Campaign Quote"
                    className="input-apple h-9 flex-1 px-3 text-xs"
                  />
                  <button
                    type="button"
                    disabled={addingManual || !manualTitle.trim()}
                    onClick={handleAddManualNominee}
                    className="btn-gold h-9 rounded-full px-4 text-xs shrink-0"
                  >
                    Add
                  </button>
                </div>
              </div>
            </div>

            {/* Category Review Filter Toolbar */}
            <div className="segmented-track flex flex-wrap items-center justify-between gap-2 rounded-2xl p-2">
              <SegmentedControl
                layoutId="admin-polish-filter"
                value={polishFilter}
                onChange={(val) => setPolishFilter(val)}
                options={[
                  { value: "ALL", label: "All Categories" },
                  { value: "NEEDS_TOP_5", label: "Needs Top 5 (<5)" },
                  { value: "READY", label: "Ready (5/5)" },
                  { value: "HAS_INELIGIBLE", label: "Has Ineligible" },
                ]}
              />
              <span className="px-3 font-mono text-[11px] tabular-nums text-zinc-400">
                Max {MAX_APPROVED_NOMINEES_PER_CATEGORY} approved per category
              </span>
            </div>

            {/* Existing Official Nominees + Phase 1 Eligible Preview grouped by category */}
            <div className="space-y-4">
              {filteredPolishCategories.map(
                ({
                  cat,
                  eligibleNoms,
                  ineligibleNoms,
                  phase1EligibleTop5,
                  phase1Ineligible,
                  catApprovedCount,
                  totalIneligibleCount,
                  isTop5Ready,
                }) => {
                  return (
                  <div
                    key={cat.id}
                    className="panel-card rounded-2xl p-5 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] pb-3">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <h3 className="font-display text-base font-bold text-white">
                          <span className="font-mono tabular-nums text-gold-300 mr-2">
                            #{cat.sort_order}
                          </span>
                          {cat.name}
                        </h3>
                        <span
                          className={cn(
                            "rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums",
                            isTop5Ready
                              ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-300"
                              : "border-amber-400/40 bg-amber-500/15 text-amber-300"
                          )}
                        >
                          {catApprovedCount}/{MAX_APPROVED_NOMINEES_PER_CATEGORY} Approved
                        </span>
                        {totalIneligibleCount > 0 && (
                          <span className="rounded-full border border-rose-400/35 bg-rose-500/12 px-2.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-rose-200">
                            {totalIneligibleCount} Excluded (Ineligible)
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={syncingTop5CatId === cat.id}
                          onClick={() => handleSyncAndLockCategoryTop5(cat.id)}
                          className="inline-flex items-center gap-1.5 rounded-full border border-gold-400/40 bg-gold-500/15 px-3.5 py-1.5 text-xs font-semibold text-gold-200 hover:bg-gold-500/25 pressable"
                        >
                          {syncingTop5CatId === cat.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Sparkles className="h-3.5 w-3.5" />
                          )}
                          Sync &amp; Lock Top 5 Eligible
                        </button>
                        {eligibleNoms.length > 0 && (
                          <button
                            type="button"
                            disabled={approvingCatId === cat.id}
                            onClick={() => handleApproveCategory(cat.id, true)}
                            className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-3.5 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25 pressable"
                          >
                            {approvingCatId === cat.id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <CheckCircle2 className="h-3.5 w-3.5" />
                            )}
                            Approve Existing Top 5
                          </button>
                        )}
                        {catApprovedCount > 0 && (
                          <button
                            type="button"
                            disabled={approvingCatId === cat.id}
                            onClick={() => handleApproveCategory(cat.id, false)}
                            className="btn-glass inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold"
                          >
                            Unapprove All
                          </button>
                        )}
                      </div>
                    </div>

                    {eligibleNoms.length === 0 ? (
                      <div className="rounded-2xl border border-dashed border-white/[0.12] bg-white/[0.02] p-4 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-amber-200">
                            Phase 1 Eligible Top 5 Preview (Not Promoted Yet)
                          </span>
                          <span className="text-[11px] text-zinc-400">
                            Click &ldquo;Sync &amp; Lock Top 5 Eligible&rdquo;
                            above to lock these finalists for voting.
                          </span>
                        </div>
                        {phase1EligibleTop5.length === 0 ? (
                          <p className="text-xs text-zinc-500">
                            No eligible Phase 1 nominations recorded for this
                            category yet.
                          </p>
                        ) : (
                          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
                            {phase1EligibleTop5.map((cand, idx) => (
                              <div
                                key={cand.key}
                                className="rounded-xl border border-white/[0.08] bg-[#12121A] px-3 py-2 flex items-center justify-between gap-2"
                              >
                                <div className="min-w-0">
                                  <div className="font-mono text-[10px] font-bold text-gold-300">
                                    #{idx + 1} Eligible
                                  </div>
                                  <div className="text-xs font-semibold text-white truncate">
                                    {cand.label}
                                  </div>
                                  <div className="text-[10px] text-zinc-400 truncate">
                                    {cand.subtitle}
                                  </div>
                                </div>
                                <span className="rounded bg-white/[0.08] px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums text-gold-300 shrink-0">
                                  {cand.count}n
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ) : (
                    <div className="space-y-2.5">
                      {eligibleNoms.map((nom) => {
                        const d = polishDrafts[nom.id] ?? {
                          display_name: nom.display_name,
                          subtitle: nom.subtitle ?? "",
                          avatar_url: nom.avatar_url ?? "",
                          campaign_quote: nom.campaign_quote ?? "",
                          sort_order: nom.sort_order,
                        };
                        const busy = savingNomineeId === nom.id;
                        const isApproved = nom.is_approved === true;
                        const atCap =
                          !isApproved &&
                          catApprovedCount >= MAX_APPROVED_NOMINEES_PER_CATEGORY;
                        const noteVal = nomineeNotes[nom.id] ?? "";
                        const noteDirty =
                          noteVal.trim() !== (nom.eligibility_note ?? "").trim();

                        return (
                          <div
                            key={nom.id}
                            className={cn(
                              "rounded-2xl border p-3.5 space-y-2.5",
                              isApproved
                                ? "border-emerald-400/30 bg-white/[0.025]"
                                : "border-amber-400/30 bg-amber-500/[0.04]"
                            )}
                          >
                            <div className="grid gap-2.5 lg:grid-cols-[auto_1fr_1fr_1fr_1.1fr_auto] lg:items-center">
                              <div className="flex items-center gap-2">
                                <MemberAvatar
                                  src={d.avatar_url}
                                  discordId={
                                    nom.target_discord_id ?? nom.duo_member_1_id
                                  }
                                  alt={d.display_name}
                                  size={256}
                                  className="h-9 w-9 rounded-full border border-gold-400/40"
                                />
                                <span className="rounded bg-white/[0.07] px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums text-gold-300">
                                  {nom.nomination_count}n
                                </span>
                              </div>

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
                                className="input-apple h-8 px-2.5 text-xs text-white"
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
                                className="input-apple h-8 px-2.5 text-xs text-zinc-300"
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
                                className="input-apple h-8 px-2.5 text-xs text-zinc-300"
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
                                className="input-apple h-8 px-2.5 text-xs text-gold-200"
                              />

                              <div className="flex flex-wrap items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    handleSetNomineeEligibility(
                                      nom.id,
                                      "INELIGIBLE"
                                    )
                                  }
                                  className="inline-flex items-center gap-1 rounded-full border border-white/[0.12] bg-white/[0.05] px-3 py-1.5 text-[11px] font-bold text-zinc-300 hover:border-rose-400/40 hover:text-rose-200 pressable"
                                  title="Eligible — click to mark Ineligible"
                                >
                                  <Check className="h-3 w-3 text-emerald-300" />
                                  Eligible
                                </button>

                                <button
                                  type="button"
                                  disabled={busy || atCap}
                                  onClick={() =>
                                    handleToggleNomineeApproval(
                                      nom.id,
                                      !isApproved
                                    )
                                  }
                                  className={cn(
                                    "inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-[11px] font-bold pressable disabled:opacity-40",
                                    isApproved
                                      ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25"
                                      : "border-amber-400/40 bg-amber-500/15 text-amber-200 hover:bg-emerald-500/20 hover:text-emerald-200 hover:border-emerald-400/40"
                                  )}
                                  title={
                                    atCap
                                      ? "Top 5 slots full for this category"
                                      : isApproved
                                        ? "Approved in Top 5 — click to remove"
                                        : "Click to approve into Top 5"
                                  }
                                >
                                  {isApproved ? (
                                    <>
                                      <Check className="h-3 w-3" />
                                      Top 5 Approved
                                    </>
                                  ) : (
                                    <>
                                      <Clock className="h-3 w-3" />
                                      Approve Top 5
                                    </>
                                  )}
                                </button>

                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleSaveNomineePolish(nom.id)}
                                  className="rounded-full border border-gold-400/40 bg-gold-500/15 p-2 text-gold-300 hover:bg-gold-500/30 pressable"
                                  title="Save Details"
                                >
                                  <Save className="h-3.5 w-3.5" />
                                </button>

                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleDeleteNominee(nom.id)}
                                  className="btn-glass rounded-full p-2 text-zinc-400 hover:border-rose-400/40 hover:text-rose-300"
                                  title="Delete"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>

                            {/* Optional Eligibility Note Row */}
                            <div className="flex items-center gap-2 pl-1">
                              <input
                                type="text"
                                maxLength={280}
                                value={noteVal}
                                onChange={(e) =>
                                  setNomineeNotes((prev) => ({
                                    ...prev,
                                    [nom.id]: e.target.value,
                                  }))
                                }
                                placeholder="Optional admin eligibility note / disqualification reason..."
                                className="input-apple h-7 flex-1 px-2.5 text-[11px]"
                              />
                              {noteDirty && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    handleSetNomineeEligibility(
                                      nom.id,
                                      nom.eligibility_status ?? "ELIGIBLE"
                                    )
                                  }
                                  className="inline-flex items-center gap-1 rounded-full border border-gold-400/40 bg-gold-500/15 px-3 py-1 text-[10px] font-semibold text-gold-300 hover:bg-gold-500/25"
                                >
                                  <Save className="h-2.5 w-2.5" />
                                  Save Note
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                    )}

                    {(ineligibleNoms.length > 0 || phase1Ineligible.length > 0) && (
                      <div className="rounded-2xl border border-rose-400/25 bg-rose-500/[0.04] p-3.5 space-y-2">
                        <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-rose-300">
                          <Ban className="h-3.5 w-3.5" />
                          Excluded / Ineligible Nominees (Blocked from Top 5 &amp; Voting)
                        </div>
                        <div className="space-y-1.5">
                          {ineligibleNoms.map((nom) => {
                            const busy = savingNomineeId === nom.id;
                            return (
                              <div
                                key={nom.id}
                                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-400/20 bg-black/25 px-3 py-2 text-xs"
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <span className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-zinc-400">
                                    {nom.nomination_count}n
                                  </span>
                                  <span className="font-semibold text-zinc-400 line-through truncate">
                                    {nom.display_name}
                                  </span>
                                  {nom.eligibility_note && (
                                    <span className="text-[11px] text-rose-200/80 truncate">
                                      ({nom.eligibility_note})
                                    </span>
                                  )}
                                </div>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    handleSetNomineeEligibility(
                                      nom.id,
                                      "ELIGIBLE"
                                    )
                                  }
                                  className="inline-flex items-center gap-1 rounded-full border border-emerald-400/35 bg-emerald-500/12 px-3 py-1 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/22 pressable shrink-0"
                                >
                                  {busy ? (
                                    <Loader2 className="h-3 w-3 animate-spin" />
                                  ) : (
                                    <Check className="h-3 w-3" />
                                  )}
                                  Restore Eligible
                                </button>
                              </div>
                            );
                          })}
                          {phase1Ineligible.map((item) => {
                            const busy =
                              busyEligibilityKey === `${cat.id}:${item.key}`;
                            return (
                              <div
                                key={`p1-inelig-${item.key}`}
                                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-400/20 bg-black/25 px-3 py-2 text-xs"
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <span className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-zinc-400">
                                    {item.count}n
                                  </span>
                                  <span className="font-semibold text-zinc-400 line-through truncate">
                                    {item.label}
                                  </span>
                                  {item.note && (
                                    <span className="text-[11px] text-rose-200/80 truncate">
                                      ({item.note})
                                    </span>
                                  )}
                                </div>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    handleSetCandidateEligibility(
                                      cat.id,
                                      item.key,
                                      "ELIGIBLE"
                                    )
                                  }
                                  className="inline-flex items-center gap-1 rounded-full border border-emerald-400/35 bg-emerald-500/12 px-3 py-1 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/22 pressable shrink-0"
                                >
                                  {busy ? (
                                    <Loader2 className="h-3 w-3 animate-spin" />
                                  ) : (
                                    <Check className="h-3 w-3" />
                                  )}
                                  Restore Eligible
                                </button>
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
          </div>
        ) : activeTab === "RESULTS" ? (
          /* TAB 5: ANONYMOUS INTERIM VOTING RESULTS */
          <InterimResultsTab />
        ) : (
          /* TAB 4: ALL SUBMITTED OPTIONAL NOTES / REASONS */
          <div className="panel-card rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] pb-3.5">
              <div>
                <h2 className="font-display text-base font-bold text-white">
                  All Submitted Optional Notes / Reasons
                </h2>
                <p className="text-xs text-zinc-400">
                  Every non-empty voter note submitted on Phase 1 nominations
                  across all categories.
                </p>
              </div>
              <span className="rounded-full border border-gold-400/35 bg-gold-500/12 px-3 py-1 font-mono text-xs font-semibold tabular-nums text-gold-200">
                {filteredOptionalNotes.length} / {optionalNotes.length} notes
              </span>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
              <select
                value={notesCategoryFilter}
                onChange={(e) =>
                  setNotesCategoryFilter(
                    e.target.value === "ALL" ? "ALL" : Number(e.target.value)
                  )
                }
                className="input-apple h-9 bg-[#121218] px-3 text-xs font-semibold sm:w-72"
              >
                <option value="ALL" className="bg-[#121218]">
                  All Categories ({optionalNotes.length})
                </option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id} className="bg-[#121218]">
                    #{c.sort_order} · {c.name}
                  </option>
                ))}
              </select>

              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
                <input
                  type="text"
                  value={notesSearch}
                  onChange={(e) => setNotesSearch(e.target.value)}
                  placeholder="Search note text, nominee, or category..."
                  className="input-apple h-9 w-full pl-8 pr-8 text-xs"
                />
                {notesSearch && (
                  <button
                    type="button"
                    onClick={() => setNotesSearch("")}
                    aria-label="Clear search"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white pressable"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>

            {optionalNotes.length === 0 ? (
              <div className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-10 text-center text-xs text-zinc-400">
                No optional notes have been submitted with nominations yet.
              </div>
            ) : filteredOptionalNotes.length === 0 ? (
              <div className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-8 text-center space-y-2.5">
                <p className="text-xs text-zinc-400">
                  No optional notes match your current filter.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setNotesCategoryFilter("ALL");
                    setNotesSearch("");
                  }}
                  className="btn-glass inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold"
                >
                  Reset Filters
                </button>
              </div>
            ) : (
              <div className="grid gap-3 md:grid-cols-2">
                {filteredOptionalNotes.map((note) => (
                  <div
                    key={note.id}
                    className="rounded-2xl border border-white/[0.08] bg-white/[0.025] p-4 space-y-3 flex flex-col justify-between"
                  >
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-gold-400/30 bg-gold-500/10 px-2.5 py-0.5 text-[10px] font-semibold text-gold-200">
                          <span className="font-mono tabular-nums">
                            #{String(note.category_sort_order).padStart(2, "0")}
                          </span>
                          <span>{note.category_name}</span>
                        </span>
                        <span className="rounded border border-white/[0.08] bg-[#171720] px-1.5 py-0.5 text-[10px] font-medium text-zinc-400">
                          {note.category_type}
                        </span>
                      </div>

                      <div>
                        <div className="text-xs font-bold text-white break-words leading-snug">
                          {note.nominee_label}
                        </div>
                        {note.nominee_subtitle && (
                          <div className="text-[11px] text-zinc-400 break-words">
                            {note.nominee_subtitle}
                          </div>
                        )}
                      </div>

                      <div className="rounded-xl border border-white/[0.07] bg-[#121218] px-3 py-2.5 text-xs text-zinc-100 break-words whitespace-pre-wrap leading-relaxed">
                        &ldquo;{note.reason}&rdquo;
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 border-t border-white/[0.06] pt-2.5">
                      <div className="flex items-center gap-2 min-w-0">
                        <MessageSquare className="h-3.5 w-3.5 text-zinc-500 shrink-0" />
                        <span className="text-[11px] font-medium text-zinc-400 truncate">
                          Anonymous Malaysian WAV Member
                        </span>
                      </div>
                      <span className="font-mono text-[10px] tabular-nums text-zinc-500 shrink-0">
                        {formatMytDateTime(note.updated_at || note.created_at)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
            )}
          </motion.div>
        )}
      </div>
    </PageReveal>
  );
}
