"use client";

import { memo } from "react";
import { motion } from "framer-motion";
import { Check, Crown, Ban, Sparkles } from "lucide-react";
import { DURATIONS, MAC_EASE } from "@/lib/motion";
import { MemberAvatar } from "@/components/MemberAvatar";
import { cn } from "@/lib/utils";
import type { OfficialNominee } from "@/types/database";

interface FinalistCardProps {
  categoryId: number;
  nominee: OfficialNominee;
  index: number;
  selected: boolean;
  disabled?: boolean;
  isSelf?: boolean;
  showPercentage: boolean;
  onSelect: (categoryId: number, nomineeId: string) => void;
  onSelfBlocked?: (categoryId: number, nominee: OfficialNominee) => void;
}

export const FinalistCard = memo(function FinalistCard({
  categoryId,
  nominee,
  index,
  selected,
  disabled = false,
  isSelf = false,
  showPercentage,
  onSelect,
  onSelfBlocked,
}: FinalistCardProps) {
  const isDuo = nominee.nominee_type === "DUO";
  const primaryId = nominee.target_discord_id ?? nominee.duo_member_1_id;
  const blocked = disabled || isSelf;

  return (
    <button
      type="button"
      disabled={disabled}
      aria-disabled={blocked}
      onClick={() => {
        if (isSelf) {
          onSelfBlocked?.(categoryId, nominee);
          return;
        }
        onSelect(categoryId, nominee.id);
      }}
      className={cn(
        "group relative flex flex-col justify-between overflow-hidden rounded-2xl border p-4 text-left transition-[transform,opacity,background-color,border-color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] focus-ring",
        !blocked && "hover:-translate-y-0.5 active:scale-[0.97]",
        isSelf
          ? "border-rose-400/35 bg-rose-500/[0.04] opacity-80 cursor-not-allowed"
          : selected
            ? "border-gold-400/75 bg-gradient-to-b from-gold-500/[0.12] to-white/[0.03] ring-1 ring-gold-400/35 shadow-[inset_0_1px_0_rgba(245,223,150,0.22),0_10px_28px_rgba(212,175,55,0.16)]"
            : "border-white/[0.08] bg-white/[0.03] shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] hover:border-white/20 hover:bg-white/[0.055]",
        disabled && !selected && !isSelf && "opacity-70 cursor-default"
      )}
    >
      {selected && !isSelf && (
        <div className="pointer-events-none absolute inset-0 holo-sheen opacity-60" />
      )}

      {/* Finalist serial header */}
      <div className="relative z-10 flex items-center justify-between gap-2 pb-2.5 border-b border-white/[0.07]">
        <span className="font-mono text-[10px] font-bold tabular-nums tracking-[0.16em] text-zinc-400">
          FINALIST #{String(index + 1).padStart(2, "0")}
        </span>
        {isSelf ? (
          <span className="inline-flex items-center gap-1 rounded-full border border-rose-400/40 bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-rose-200">
            <Ban className="h-3 w-3" />
            Cannot Self-Vote
          </span>
        ) : selected ? (
          <motion.span
            initial={{ scale: 0.88, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: DURATIONS.micro, ease: MAC_EASE }}
            className="inline-flex items-center gap-1 rounded-full bg-gold-400 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-obsidian shadow-sm"
          >
            <Check className="h-3 w-3" />
            Picked
          </motion.span>
        ) : (
          <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500 group-hover:text-gold-300 transition-colors duration-150">
            MYWAV 26
          </span>
        )}
      </div>

      {/* High-Res Avatar & Identity */}
      <div className="relative z-10 flex flex-col items-center text-center py-4 space-y-3">
        {isDuo && (nominee.secondary_avatar_url || nominee.duo_member_2_id) ? (
          <div className={cn("flex items-center -space-x-3", isSelf && "opacity-65 grayscale")}>
            <MemberAvatar
              src={nominee.avatar_url}
              discordId={primaryId}
              alt={nominee.display_name}
              size={512}
              className={cn(
                "h-16 w-16 rounded-2xl border-2 transition-colors duration-150",
                selected && !isSelf ? "border-gold-300" : "border-white/15"
              )}
            />
            <MemberAvatar
              src={nominee.secondary_avatar_url}
              discordId={nominee.duo_member_2_id}
              alt={nominee.display_name}
              size={512}
              className={cn(
                "h-16 w-16 rounded-2xl border-2 transition-colors duration-150",
                selected && !isSelf ? "border-gold-300" : "border-white/15"
              )}
            />
          </div>
        ) : (
          <div className="relative">
            <MemberAvatar
              src={nominee.avatar_url}
              discordId={primaryId}
              alt={nominee.display_name}
              size={512}
              className={cn(
                "h-20 w-20 rounded-2xl border-2 transition-colors duration-150",
                isSelf
                  ? "border-rose-400/35 opacity-65 grayscale"
                  : selected
                    ? "border-gold-300 shadow-[0_0_20px_rgba(212,175,55,0.35)]"
                    : "border-white/15"
              )}
            />
            {selected && !isSelf && (
              <motion.div
                initial={{ scale: 0.75, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ duration: DURATIONS.micro, ease: MAC_EASE }}
                className="absolute -right-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full bg-gold-400 text-obsidian shadow"
              >
                <Crown className="h-3.5 w-3.5" />
              </motion.div>
            )}
          </div>
        )}

        <div className="space-y-0.5 w-full">
          <h3 className="font-display text-sm sm:text-base font-bold text-white break-words leading-snug">
            {nominee.display_name}
          </h3>
          {nominee.subtitle && (
            <p className="text-xs text-zinc-400 truncate">{nominee.subtitle}</p>
          )}
        </div>

        {isSelf ? (
          <p className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-2.5 py-1.5 text-[11px] font-medium text-rose-200 w-full leading-snug">
            {isDuo
              ? "Includes you — please vote for another duo"
              : "You cannot vote for yourself — please choose another nominee"}
          </p>
        ) : nominee.campaign_quote ? (
          <p className="line-clamp-2 text-[11px] italic text-gold-200/90 bg-white/[0.03] rounded-xl px-2.5 py-1.5 border border-white/[0.06] w-full">
            &ldquo;{nominee.campaign_quote}&rdquo;
          </p>
        ) : null}
      </div>

      {/* Optional Phase 2 Voting Live Share Bar */}
      {showPercentage && typeof nominee.vote_percentage === "number" && (
        <div className="relative z-10 pt-2.5 border-t border-white/[0.07] space-y-1.5">
          <div className="flex items-center justify-between text-[11px]">
            <span className="inline-flex items-center gap-1 text-zinc-400">
              <Sparkles className="h-3 w-3 text-gold-300" />
              Live Share
            </span>
            <span className="font-mono font-bold tabular-nums text-gold-300">
              {nominee.vote_percentage.toFixed(1)}%
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full w-full origin-left rounded-full bg-gradient-to-r from-zinc-300 via-gold-300 to-gold-500 transition-transform duration-200 ease-out"
              style={{
                transform: `scaleX(${Math.min(100, nominee.vote_percentage) / 100})`,
              }}
            />
          </div>
        </div>
      )}
    </button>
  );
});
