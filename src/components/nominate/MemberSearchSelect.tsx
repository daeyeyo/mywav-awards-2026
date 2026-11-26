"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Search, Sparkles, X } from "lucide-react";
import { MemberAvatar } from "@/components/MemberAvatar";
import { cn } from "@/lib/utils";
import type { ServerMember } from "@/types/database";

interface MemberSearchSelectProps {
  value: ServerMember | null;
  onSelect: (member: ServerMember | null) => void;
  placeholder?: string;
  highlight2026Rookie?: boolean;
  excludeDiscordId?: string | null;
  excludeDiscordIds?: string[];
  disabled?: boolean;
}

export function MemberSearchSelect({
  value,
  onSelect,
  placeholder = "Search display name or @username...",
  highlight2026Rookie = false,
  excludeDiscordId = null,
  excludeDiscordIds = [],
  disabled = false,
}: MemberSearchSelectProps) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState<ServerMember[]>([]);
  const [loading, setLoading] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, []);

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const params = new URLSearchParams();
        if (query.trim()) params.set("q", query.trim());
        params.set("limit", "20");
        const res = await fetch(`/api/members/search?${params.toString()}`);
        if (res.ok) {
          const data = await res.json();
          const list = (data.members ?? []) as ServerMember[];
          const excluded = new Set<string>(excludeDiscordIds);
          if (excludeDiscordId) excluded.add(excludeDiscordId);
          setResults(
            excluded.size > 0
              ? list.filter((m) => !excluded.has(m.discord_id))
              : list
          );
        }
      } finally {
        setLoading(false);
      }
    }, 180);
    return () => window.clearTimeout(timer);
  }, [query, open, excludeDiscordId, excludeDiscordIds]);

  if (value) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-xl border border-gold-400/40 bg-gold-500/10 px-3.5 py-2.5">
        <div className="flex items-center gap-3 min-w-0">
          <MemberAvatar
            src={value.avatar_url}
            discordId={value.discord_id}
            alt={value.display_name}
            size={256}
            className="h-9 w-9 rounded-full border border-gold-400/50 shrink-0"
          />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-sm text-white truncate">
                {value.display_name}
              </span>
              {highlight2026Rookie && value.joined_year === 2026 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 border border-emerald-400/40 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                  <Sparkles className="h-2.5 w-2.5" />
                  2026 Rookie
                </span>
              )}
            </div>
            <span className="text-xs text-slate-400">@{value.username}</span>
          </div>
        </div>
        {!disabled && (
          <button
            type="button"
            onClick={() => {
              onSelect(null);
              setQuery("");
            }}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white transition"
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
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          type="text"
          disabled={disabled}
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          placeholder={placeholder}
          className="w-full rounded-xl border border-white/15 bg-black/40 pl-10 pr-4 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-gold-400/60 focus:outline-none focus:ring-1 focus:ring-gold-400/40 disabled:opacity-50"
        />
      </div>

      {open && !disabled && (
        <div className="absolute left-0 right-0 z-30 mt-2 max-h-64 overflow-y-auto rounded-xl border border-white/15 bg-[#12121D] p-1.5 shadow-2xl">
          {loading ? (
            <div className="px-3 py-4 text-center text-xs text-slate-400">
              Searching MYWAV members...
            </div>
          ) : results.length === 0 ? (
            <div className="px-3 py-4 text-center text-xs text-slate-400">
              No matching Discord members found.
            </div>
          ) : (
            results.map((member) => (
              <button
                key={member.discord_id}
                type="button"
                onClick={() => {
                  onSelect(member);
                  setOpen(false);
                }}
                className={cn(
                  "flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left hover:bg-white/[0.08] transition"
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
                      <span className="text-sm font-semibold text-white truncate">
                        {member.display_name}
                      </span>
                      {highlight2026Rookie && member.joined_year === 2026 && (
                        <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                          2026
                        </span>
                      )}
                    </div>
                    <span className="text-xs text-slate-400">
                      @{member.username}
                    </span>
                  </div>
                </div>
                <Check className="h-4 w-4 text-gold-300 opacity-0 group-hover:opacity-100" />
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
