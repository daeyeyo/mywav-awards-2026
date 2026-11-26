"use client";

import { motion } from "framer-motion";
import { Check, Crown, Sparkles } from "lucide-react";
import { MemberAvatar } from "@/components/MemberAvatar";
import { cn } from "@/lib/utils";
import type { OfficialNominee } from "@/types/database";

interface CosmoNomineeCardProps {
  nominee: OfficialNominee;
  index: number;
  selected: boolean;
  disabled?: boolean;
  showPercentage: boolean;
  onSelect: () => void;
}

export function CosmoNomineeCard({
  nominee,
  index,
  selected,
  disabled = false,
  showPercentage,
  onSelect,
}: CosmoNomineeCardProps) {
  const isDuo = nominee.nominee_type === "DUO";
  const primaryId = nominee.target_discord_id ?? nominee.duo_member_1_id;

  return (
    <motion.button
      type="button"
      disabled={disabled}
      whileHover={disabled ? undefined : { y: -3 }}
      whileTap={disabled ? undefined : { scale: 0.985 }}
      onClick={onSelect}
      className={cn(
        "group relative flex flex-col justify-between overflow-hidden rounded-2xl border p-4 text-left transition-all",
        selected
          ? "glass-card-gold border-gold-300 shadow-[0_0_32px_rgba(212,175,55,0.28)]"
          : "glass-card border-white/10 hover:border-slate-300/35",
        disabled && !selected && "opacity-70 cursor-default"
      )}
    >
      {/* Holographic sheen overlay */}
      <div className="pointer-events-none absolute inset-0 holo-sheen opacity-60 group-hover:opacity-100 transition" />

      {/* Finalist serial header */}
      <div className="relative z-10 flex items-center justify-between gap-2 pb-3 border-b border-white/[0.08]">
        <span className="font-mono text-[10px] font-bold tracking-[0.2em] text-slate-400">
          FINALIST #{String(index + 1).padStart(2, "0")}
        </span>
        {selected ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-gold-400 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-obsidian shadow">
            <Check className="h-3 w-3 stroke-[3]" />
            Picked
          </span>
        ) : (
          <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 group-hover:text-gold-300 transition">
            MYWAV 26
          </span>
        )}
      </div>

      {/* High-Res Avatar & Identity */}
      <div className="relative z-10 flex flex-col items-center text-center py-4 space-y-3">
        {isDuo && (nominee.secondary_avatar_url || nominee.duo_member_2_id) ? (
          <div className="flex items-center -space-x-3">
            <MemberAvatar
              src={nominee.avatar_url}
              discordId={primaryId}
              alt={nominee.display_name}
              size={512}
              className={cn(
                "h-16 w-16 rounded-2xl border-2 transition",
                selected ? "border-gold-300" : "border-slate-300/30"
              )}
            />
            <MemberAvatar
              src={nominee.secondary_avatar_url}
              discordId={nominee.duo_member_2_id}
              alt={nominee.display_name}
              size={512}
              className={cn(
                "h-16 w-16 rounded-2xl border-2 transition",
                selected ? "border-gold-300" : "border-slate-300/30"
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
                "h-20 w-20 rounded-2xl border-2 transition",
                selected
                  ? "border-gold-300 shadow-[0_0_24px_rgba(212,175,55,0.45)]"
                  : "border-slate-300/25"
              )}
            />
            {selected && (
              <div className="absolute -right-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full bg-gold-400 text-obsidian shadow">
                <Crown className="h-3.5 w-3.5" />
              </div>
            )}
          </div>
        )}

        <div className="space-y-0.5 w-full">
          <h3 className="font-display text-base font-bold text-white truncate">
            {nominee.display_name}
          </h3>
          {nominee.subtitle && (
            <p className="text-xs text-slate-400 truncate">{nominee.subtitle}</p>
          )}
        </div>

        {nominee.campaign_quote && (
          <p className="line-clamp-2 text-[11px] italic text-gold-200/90 bg-white/[0.04] rounded-lg px-2.5 py-1.5 border border-white/[0.06] w-full">
            &ldquo;{nominee.campaign_quote}&rdquo;
          </p>
        )}
      </div>

      {/* Optional Phase 2 Voting Live Share Bar */}
      {showPercentage && typeof nominee.vote_percentage === "number" && (
        <div className="relative z-10 pt-2 border-t border-white/[0.08] space-y-1">
          <div className="flex items-center justify-between text-[11px]">
            <span className="inline-flex items-center gap-1 text-slate-400">
              <Sparkles className="h-3 w-3 text-gold-300" />
              Live Share
            </span>
            <span className="font-mono font-bold text-gold-300">
              {nominee.vote_percentage.toFixed(1)}%
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-gradient-to-r from-slate-200 via-gold-300 to-gold-500 transition-all duration-500"
              style={{ width: `${Math.min(100, nominee.vote_percentage)}%` }}
            />
          </div>
        </div>
      )}
    </motion.button>
  );
}
