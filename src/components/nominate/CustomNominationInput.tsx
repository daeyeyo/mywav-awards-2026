"use client";

import { memo, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  Bot,
  Check,
  Hash,
  Loader2,
  MessageSquare,
  Plus,
  Radio,
  Search,
  Sparkles,
  Volume2,
} from "lucide-react";
import { normalizeCustomValue } from "@/lib/constants";
import { POPOVER_MOTION } from "@/lib/motion";
import { MemberAvatar } from "@/components/MemberAvatar";
import { cn } from "@/lib/utils";
import type {
  CustomSuggestion,
  DiscordOptionCategory,
  DiscordOptionItem,
} from "@/types/database";

const DISCORD_OPTIONS_CLIENT_TTL_MS = 120_000;
const discordOptionsCache = new Map<
  DiscordOptionCategory,
  { expiresAt: number; options: DiscordOptionItem[] }
>();
const discordOptionsInFlight = new Map<
  DiscordOptionCategory,
  Promise<DiscordOptionItem[]>
>();

async function fetchDiscordOptionsClientCached(
  category: DiscordOptionCategory
): Promise<DiscordOptionItem[]> {
  const cached = discordOptionsCache.get(category);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.options;
  }

  let pending = discordOptionsInFlight.get(category);
  if (!pending) {
    pending = fetch(`/api/discord/options?category=${category}`)
      .then(async (res) => {
        if (!res.ok) return [] as DiscordOptionItem[];
        const data = await res.json();
        const options = (data.options ?? []) as DiscordOptionItem[];
        discordOptionsCache.set(category, {
          expiresAt: Date.now() + DISCORD_OPTIONS_CLIENT_TTL_MS,
          options,
        });
        return options;
      })
      .finally(() => {
        discordOptionsInFlight.delete(category);
      });
    discordOptionsInFlight.set(category, pending);
  }

  return pending;
}

interface CustomNominationInputProps {
  categoryId: number;
  categorySlug?: string;
  value: string;
  onChange: (val: string) => void;
  existingNormalizedValues?: string[];
  suggestionsOverride?: CustomSuggestion[];
  disabled?: boolean;
}

function mapSlugToDiscordCategory(
  slug?: string
): DiscordOptionCategory | null {
  if (slug === "mywav-bot") return "bot";
  if (slug === "mywav-vc") return "vc";
  if (slug === "mywav-haus") return "haus";
  return null;
}

function OptionKindIcon({ kind }: { kind: DiscordOptionItem["kind"] }) {
  switch (kind) {
    case "bot":
      return <Bot className="h-4 w-4 text-sky-300 shrink-0" />;
    case "voice":
      return <Volume2 className="h-4 w-4 text-emerald-300 shrink-0" />;
    case "stage":
      return <Radio className="h-4 w-4 text-fuchsia-300 shrink-0" />;
    case "thread":
      return <MessageSquare className="h-4 w-4 text-amber-300 shrink-0" />;
    default:
      return <Hash className="h-4 w-4 text-zinc-300 shrink-0" />;
  }
}

export const CustomNominationInput = memo(function CustomNominationInput({
  categoryId,
  categorySlug,
  value,
  onChange,
  existingNormalizedValues,
  suggestionsOverride,
  disabled = false,
}: CustomNominationInputProps) {
  const [fetchedSuggestions, setFetchedSuggestions] = useState<CustomSuggestion[]>([]);
  const [discordOptions, setDiscordOptions] = useState<DiscordOptionItem[]>([]);
  const [loadingDiscord, setLoadingDiscord] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const discordCategory = mapSlugToDiscordCategory(categorySlug);
  const suggestions = suggestionsOverride ?? fetchedSuggestions;

  // Close dropdown on outside click or Escape
  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setDropdownOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDropdownOpen(false);
    };
    document.addEventListener("mousedown", onClickOutside);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onClickOutside);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  // Fetch community suggestions only if not batched by parent + cached live Discord options
  useEffect(() => {
    let active = true;
    const controller = new AbortController();

    if (suggestionsOverride === undefined) {
      (async () => {
        try {
          const res = await fetch(
            `/api/nominations/suggestions?category_id=${categoryId}`,
            { signal: controller.signal }
          );
          if (res.ok && active) {
            const data = await res.json();
            setFetchedSuggestions(data.suggestions ?? []);
          }
        } catch {
          // ignore abort or network issues
        }
      })();
    }

    if (discordCategory) {
      const cached = discordOptionsCache.get(discordCategory);
      if (cached && cached.expiresAt > Date.now()) {
        setDiscordOptions(cached.options);
        setLoadingDiscord(false);
      } else {
        setLoadingDiscord(true);
        void fetchDiscordOptionsClientCached(discordCategory)
          .then((options) => {
            if (active) setDiscordOptions(options);
          })
          .catch(() => undefined)
          .finally(() => {
            if (active) setLoadingDiscord(false);
          });
      }
    } else {
      setDiscordOptions([]);
      setLoadingDiscord(false);
    }

    return () => {
      active = false;
      controller.abort();
    };
  }, [categoryId, discordCategory, suggestionsOverride]);

  const existingSet = useMemo(() => {
    return new Set(existingNormalizedValues ?? []);
  }, [existingNormalizedValues]);

  const currentNorm = normalizeCustomValue(value);
  const isDuplicateTyped = Boolean(currentNorm && existingSet.has(currentNorm));

  const filteredDiscordOptions = useMemo(() => {
    const q = value.trim().toLowerCase();
    if (!q) return discordOptions.slice(0, 40);
    return discordOptions
      .filter(
        (opt) =>
          opt.label.toLowerCase().includes(q) ||
          (opt.subtitle && opt.subtitle.toLowerCase().includes(q))
      )
      .slice(0, 40);
  }, [discordOptions, value]);

  const filteredSuggestions = useMemo(() => {
    const q = value.trim().toLowerCase();
    if (!q) return suggestions;
    return suggestions.filter((s) => s.label.toLowerCase().includes(q));
  }, [suggestions, value]);

  const hasExactDiscordMatch = useMemo(() => {
    if (!currentNorm) return false;
    return discordOptions.some(
      (opt) => normalizeCustomValue(opt.label) === currentNorm
    );
  }, [discordOptions, currentNorm]);

  const placeholderText =
    discordCategory === "bot"
      ? "Search MYWAV Discord bots or type custom bot..."
      : discordCategory === "vc"
        ? "Search MYWAV voice channels or type custom VC..."
        : discordCategory === "haus"
          ? "Search MYWAV channels / threads or type custom Haus..."
          : "Type your nomination or click an existing chip below...";

  const showDiscordCombobox =
    Boolean(discordCategory) && (loadingDiscord || discordOptions.length > 0);

  return (
    <div ref={containerRef} className="space-y-2.5">
      <div className="relative">
        {discordCategory && (
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
        )}
        <input
          type="text"
          maxLength={100}
          disabled={disabled}
          value={value}
          onFocus={() => {
            if (showDiscordCombobox) setDropdownOpen(true);
          }}
          onChange={(e) => {
            onChange(e.target.value);
            if (showDiscordCombobox && !dropdownOpen) {
              setDropdownOpen(true);
            }
          }}
          placeholder={placeholderText}
          className={cn(
            "input-apple h-10 w-full text-xs sm:text-sm",
            discordCategory ? "pl-9 pr-9" : "px-3.5"
          )}
        />
        {loadingDiscord && (
          <Loader2 className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-gold-300" />
        )}

        {/* Live Discord Guild Options Dropdown */}
        <AnimatePresence>
          {dropdownOpen && !disabled && showDiscordCombobox && (
            <motion.div
              key="custom-discord-popover"
              initial={POPOVER_MOTION.initial}
              animate={POPOVER_MOTION.animate}
              exit={POPOVER_MOTION.exit}
              className="absolute left-0 right-0 z-30 mt-1.5 max-h-64 overflow-y-auto origin-top rounded-2xl border border-white/[0.12] bg-[#16161E]/95 backdrop-blur-xl p-1.5 shadow-2xl"
            >
              <div className="flex items-center justify-between px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                <span>
                  {discordCategory === "bot"
                    ? "MYWAV Server Bots"
                    : discordCategory === "vc"
                      ? "Public Voice & Stage Channels"
                      : "Public Channels & Active Threads"}
                </span>
                {discordOptions.length > 0 && (
                  <span className="font-mono tabular-nums text-gold-300">
                    {discordOptions.length} live
                  </span>
                )}
              </div>

              {loadingDiscord && discordOptions.length === 0 ? (
                <div className="flex items-center justify-center gap-2 px-3 py-4 text-xs text-slate-400">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-gold-300" />
                  <span>Fetching live MYWAV server options...</span>
                </div>
              ) : filteredDiscordOptions.length === 0 ? (
                <div className="px-3 py-3 text-xs text-slate-400">
                  No matching Discord{" "}
                  {discordCategory === "bot"
                    ? "bots"
                    : discordCategory === "vc"
                      ? "voice channels"
                      : "channels/threads"}{" "}
                  found — you can still submit your typed entry below.
                </div>
              ) : (
                filteredDiscordOptions.map((opt) => {
                  const norm = normalizeCustomValue(opt.label);
                  const alreadyAdded = existingSet.has(norm);
                  const selected = currentNorm === norm;

                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={alreadyAdded}
                      onClick={() => {
                        onChange(opt.label);
                        setDropdownOpen(false);
                      }}
                      className={cn(
                        "flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left pressable active:scale-[0.985]",
                        alreadyAdded
                          ? "opacity-55 cursor-not-allowed"
                          : selected
                            ? "bg-gold-500/15 text-gold-200"
                            : "hover:bg-white/[0.08]"
                      )}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {opt.kind === "bot" ? (
                          <MemberAvatar
                            src={opt.avatar_url}
                            discordId={opt.id}
                            alt={opt.label}
                            size={256}
                            className="h-8 w-8 rounded-full border border-sky-400/40 shrink-0"
                          />
                        ) : (
                          <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] shrink-0">
                            <OptionKindIcon kind={opt.kind} />
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-semibold text-white truncate">
                              {opt.label}
                            </span>
                            {opt.kind === "bot" && (
                              <span className="rounded bg-sky-500/20 border border-sky-400/30 px-1.5 py-0.2 text-[9px] font-bold uppercase text-sky-300">
                                BOT
                              </span>
                            )}
                          </div>
                          {opt.subtitle && (
                            <div className="text-xs text-slate-400 truncate">
                              {opt.subtitle}
                            </div>
                          )}
                        </div>
                      </div>

                      {alreadyAdded ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-300 shrink-0">
                          <Check className="h-3 w-3" />
                          Added
                        </span>
                      ) : selected ? (
                        <Check className="h-4 w-4 text-gold-300 shrink-0" />
                      ) : null}
                    </button>
                  );
                })
              )}

              {value.trim().length > 0 &&
                !hasExactDiscordMatch &&
                !isDuplicateTyped && (
                  <button
                    type="button"
                    onClick={() => setDropdownOpen(false)}
                    className="mt-1 flex w-full items-center gap-2 rounded-lg border border-dashed border-gold-400/35 bg-gold-500/10 px-3 py-2 text-left text-xs text-gold-200 hover:bg-gold-500/20 pressable"
                  >
                    <Plus className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">
                      Use custom entry: <strong>&ldquo;{value.trim()}&rdquo;</strong>
                    </span>
                  </button>
                )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {isDuplicateTyped && (
        <div className="inline-flex items-center gap-1.5 text-xs text-rose-300">
          <AlertCircle className="h-3.5 w-3.5" />
          <span>Already in your nominations for this category.</span>
        </div>
      )}

      {filteredSuggestions.length > 0 && (
        <div className="space-y-1.5">
              <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
            <Sparkles className="h-3 w-3 text-gold-300" />
            <span>Already suggested in MYWAV (click to match):</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {filteredSuggestions.slice(0, 12).map((s) => {
              const alreadyAdded = existingSet.has(s.custom_normalized);
              const selected = currentNorm === s.custom_normalized;
              return (
                <button
                  key={s.custom_normalized}
                  type="button"
                  disabled={disabled || alreadyAdded}
                  onClick={() => {
                    onChange(s.label);
                    setDropdownOpen(false);
                  }}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs pressable",
                    alreadyAdded
                      ? "border-emerald-400/35 bg-emerald-500/10 text-emerald-300/80 cursor-not-allowed"
                      : selected
                        ? "border-gold-400 bg-gold-500/20 text-gold-200 font-semibold"
                        : "border-white/[0.1] bg-[#14141C] text-zinc-300 hover:border-gold-400/40 hover:text-white"
                  )}
                >
                  {alreadyAdded && <Check className="h-3 w-3" />}
                  <span>{s.label}</span>
                  <span className="rounded-full bg-white/10 px-1.5 py-0.2 font-mono text-[10px] tabular-nums text-zinc-400">
                    {s.count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
});
