"use client";

import { memo, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, Loader2, Search, Sparkles, X } from "lucide-react";
import { POPOVER_MOTION } from "@/lib/motion";
import { MemberAvatar } from "@/components/MemberAvatar";
import { cn } from "@/lib/utils";
import type { ServerMember } from "@/types/database";

const MEMBER_SEARCH_TTL_MS = 30_000;
const memberSearchCache = new Map<
  string,
  { expiresAt: number; members: ServerMember[] }
>();
const memberSearchInFlight = new Map<string, Promise<ServerMember[]>>();

async function fetchMembersCached(
  trimmedQuery: string,
  signal: AbortSignal
): Promise<ServerMember[]> {
  const key = trimmedQuery.toLowerCase();
  const cached = memberSearchCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.members;
  }

  let pending = memberSearchInFlight.get(key);
  if (!pending) {
    const params = new URLSearchParams();
    if (trimmedQuery) params.set("q", trimmedQuery);
    params.set("limit", "20");

    pending = fetch(`/api/members/search?${params.toString()}`, { signal })
      .then(async (res) => {
        if (!res.ok) return [] as ServerMember[];
        const data = await res.json();
        const members = (data.members ?? []) as ServerMember[];
        memberSearchCache.set(key, {
          expiresAt: Date.now() + MEMBER_SEARCH_TTL_MS,
          members,
        });
        return members;
      })
      .finally(() => {
        memberSearchInFlight.delete(key);
      });

    memberSearchInFlight.set(key, pending);
  }

  return pending;
}

interface MemberSearchSelectProps {
  value: ServerMember | null;
  onSelect: (member: ServerMember | null) => void;
  placeholder?: string;
  highlight2026Rookie?: boolean;
  excludeDiscordId?: string | null;
  excludeDiscordIds?: string[];
  disabled?: boolean;
}

export const MemberSearchSelect = memo(function MemberSearchSelect({
  value,
  onSelect,
  placeholder = "Search display name, @username, or Discord ID...",
  highlight2026Rookie = false,
  excludeDiscordId = null,
  excludeDiscordIds,
  disabled = false,
}: MemberSearchSelectProps) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [rawResults, setRawResults] = useState<ServerMember[]>([]);
  const [isFetching, setIsFetching] = useState(false);
  const [hasCompletedFetch, setHasCompletedFetch] = useState(false);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const requestIdRef = useRef(0);

  // Close dropdown on outside click or Escape
  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onClickOutside);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onClickOutside);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  // Serialize exclusions into a primitive key so parent re-renders never re-trigger fetches
  const excludeKey = useMemo(() => {
    const ids = new Set<string>(excludeDiscordIds ?? []);
    if (excludeDiscordId) ids.add(excludeDiscordId);
    return Array.from(ids).sort().join(",");
  }, [excludeDiscordId, excludeDiscordIds]);

  // Filter exclusions purely on the client without triggering network requests
  const visibleResults = useMemo(() => {
    if (!excludeKey) return rawResults;
    const excludedSet = new Set(excludeKey.split(",").filter(Boolean));
    return rawResults.filter((m) => !excludedSet.has(m.discord_id));
  }, [rawResults, excludeKey]);

  // Debounced search with AbortController + shared client cache + monotonic requestIdRef
  useEffect(() => {
    if (!open || disabled) return;

    const trimmed = query.trim();
    const cached = memberSearchCache.get(trimmed.toLowerCase());
    if (cached && cached.expiresAt > Date.now()) {
      setRawResults(cached.members);
      setHasCompletedFetch(true);
      setIsFetching(false);
      return;
    }

    const reqId = ++requestIdRef.current;
    const controller = new AbortController();
    setIsFetching(true);

    const delayMs = trimmed === "" && rawResults.length === 0 ? 0 : 140;

    const timer = window.setTimeout(async () => {
      try {
        const members = await fetchMembersCached(trimmed, controller.signal);

        // Only apply results if this is still the latest active request
        if (reqId === requestIdRef.current) {
          setRawResults(members);
          setHasCompletedFetch(true);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
      } finally {
        if (reqId === requestIdRef.current) {
          setIsFetching(false);
          setHasCompletedFetch(true);
        }
      }
    }, delayMs);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, open, disabled]);

  if (value) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-2xl border border-gold-400/35 bg-gold-500/10 px-3.5 py-2.5">
        <div className="flex items-center gap-3 min-w-0">
          <MemberAvatar
            src={value.avatar_url}
            discordId={value.discord_id}
            alt={value.display_name}
            size={256}
            className="h-8 w-8 rounded-full border border-gold-400/50 shrink-0"
          />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-xs sm:text-sm text-white truncate">
                {value.display_name}
              </span>
              {highlight2026Rookie && value.joined_year === 2026 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 border border-emerald-400/40 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                  <Sparkles className="h-2.5 w-2.5" />
                  2026 Rookie
                </span>
              )}
            </div>
            <span className="text-xs text-zinc-400">@{value.username}</span>
          </div>
        </div>
        {!disabled && (
          <button
            type="button"
            onClick={() => {
              onSelect(null);
              setQuery("");
            }}
            className="rounded-full p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white pressable focus-ring"
            title="Change member"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
    );
  }

  return (
    <div ref={containerRef} className="relative">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
        <input
          type="text"
          disabled={disabled}
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            if (!open) setOpen(true);
          }}
          placeholder={placeholder}
          className="input-apple h-10 w-full pl-9 pr-9 text-xs sm:text-sm"
        />
        {isFetching && open && (
          <Loader2 className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-gold-300" />
        )}
      </div>

      <AnimatePresence>
        {open && !disabled && (
          <motion.div
            key="member-search-popover"
            initial={POPOVER_MOTION.initial}
            animate={POPOVER_MOTION.animate}
            exit={POPOVER_MOTION.exit}
            className="absolute left-0 right-0 z-30 mt-1.5 max-h-64 overflow-y-auto origin-top rounded-2xl border border-white/[0.12] bg-[#16161E]/95 backdrop-blur-xl p-1.5 shadow-2xl"
          >
            {visibleResults.length > 0 ? (
              visibleResults.map((member) => (
                <button
                  key={member.discord_id}
                  type="button"
                  onClick={() => {
                    onSelect(member);
                    setOpen(false);
                    setQuery("");
                  }}
                  className={cn(
                    "group flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left hover:bg-white/[0.07] pressable active:scale-[0.985]"
                  )}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <MemberAvatar
                      src={member.avatar_url}
                      discordId={member.discord_id}
                      alt={member.display_name}
                      size={256}
                      className="h-8 w-8 rounded-full border border-white/15 shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs sm:text-sm font-semibold text-white truncate">
                          {member.display_name}
                        </span>
                        {highlight2026Rookie && member.joined_year === 2026 && (
                          <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                            2026
                          </span>
                        )}
                      </div>
                      <span className="text-xs text-zinc-400">
                        @{member.username}
                      </span>
                    </div>
                  </div>
                  <Check className="h-4 w-4 text-gold-300 opacity-0 group-hover:opacity-100 transition-opacity duration-150" />
                </button>
              ))
            ) : isFetching || !hasCompletedFetch ? (
              <div className="flex items-center justify-center gap-2 px-3 py-4 text-xs text-zinc-400">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-gold-300" />
                <span>Searching MYWAV members...</span>
              </div>
            ) : (
              <div className="px-3 py-4 text-center text-xs text-zinc-400">
                No matching Discord members found.
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
});
