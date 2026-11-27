"use client";

import { useEffect, useRef, useState } from "react";
import { toPng } from "html-to-image";
import { AnimatePresence, motion } from "framer-motion";
import { Download, Loader2, Sparkles, X } from "lucide-react";
import { DURATIONS, MAC_EASE } from "@/lib/motion";
import { resolveAvatarUrl, toCorsSafeImageUrl } from "@/lib/utils";
import type {
  Category,
  DailyBallot,
  OfficialNominee,
  SessionContextData,
} from "@/types/database";

interface VoteReceiptModalProps {
  open: boolean;
  onClose: () => void;
  ballot: DailyBallot;
  ticketCode?: string | null;
  totalCategories?: number;
  session: SessionContextData;
  daesangCategories: Category[];
  pickedNomineeByCategory: Record<number, OfficialNominee | undefined>;
}

export function VoteReceiptModal({
  open,
  onClose,
  ballot,
  ticketCode,
  totalCategories = 24,
  session,
  daesangCategories,
  pickedNomineeByCategory,
}: VoteReceiptModalProps) {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const rawAvatar = resolveAvatarUrl(
    session.member?.avatar_url ?? session.authProfile?.avatar_url,
    session.discordId
  );
  const proxiedAvatar = toCorsSafeImageUrl(rawAvatar);
  const voterName =
    session.member?.display_name ??
    session.authProfile?.display_name ??
    "MYWAV Member";
  const voterHandle = session.member?.username
    ? `@${session.member.username}`
    : session.discordId ?? "";

  const handleDownloadPng = async () => {
    if (!cardRef.current) return;
    setDownloading(true);
    try {
      const dataUrl = await toPng(cardRef.current, {
        cacheBust: true,
        pixelRatio: 2,
        backgroundColor: "#0B0B0F",
      });
      const link = document.createElement("a");
      link.download = `MYWAV-2026-Receipt-${ballot.vote_date}.png`;
      link.href = dataUrl;
      link.click();
    } finally {
      setDownloading(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="vote-receipt-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: DURATIONS.fast, ease: MAC_EASE }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xl p-4 overflow-y-auto"
        >
          <motion.div
            key="vote-receipt-dialog"
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8 }}
            transition={{ duration: DURATIONS.sheet, ease: MAC_EASE }}
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-lg space-y-4 my-auto"
          >
        <div className="flex items-center justify-between text-white">
          <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.18em] text-gold-300">
            <Sparkles className="h-4 w-4" />
            Official Proof-of-Vote Receipt
          </div>
          <button
            type="button"
            onClick={onClose}
            className="btn-glass rounded-full p-2 focus-ring"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Printable VIP Ballot Receipt Card */}
        <div
          ref={cardRef}
          className="relative overflow-hidden rounded-3xl border border-gold-400/45 bg-[#0D0D12] p-6 text-white shadow-[0_25px_70px_rgba(212,175,55,0.18)]"
        >
          {/* Header Strip */}
          <div className="flex items-center justify-between border-b border-white/[0.1] pb-4">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-gold-400/40 bg-[#171720]">
                <img
                  src="/logos/mywav-icon.png"
                  alt="MYWAV Crest"
                  className="h-6 w-6 object-contain"
                />
              </div>
              <div>
                <div className="font-display text-base font-extrabold tracking-tight text-gold-300">
                  MYWAV AWARDS 2026
                </div>
                <div className="text-[10px] uppercase tracking-[0.22em] text-zinc-400">
                  VIP OFFICIAL BALLOT PASS
                </div>
              </div>
            </div>
            <div className="text-right font-mono tabular-nums">
              <div className="text-[10px] text-zinc-500">MYT VOTE DATE</div>
              <div className="text-xs font-bold text-white">
                {ballot.vote_date}
              </div>
            </div>
          </div>

          {/* Voter Identity */}
          <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-white/[0.09] bg-[#14141C] p-3.5">
            <div className="flex items-center gap-3 min-w-0">
              <img
                src={proxiedAvatar}
                alt={voterName}
                crossOrigin="anonymous"
                className="h-11 w-11 rounded-full object-cover border-2 border-gold-400/60 shrink-0"
              />
              <div className="min-w-0">
                <div className="font-display text-sm font-bold text-white truncate">
                  {voterName}
                </div>
                <div className="text-xs text-zinc-400 truncate">
                  {voterHandle}
                </div>
              </div>
            </div>

            <div className="text-right shrink-0">
              <div className="rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                VERIFIED VOTER
              </div>
              <div className="mt-1 font-mono text-[10px] tabular-nums text-zinc-400">
                {ballot.categories_voted}/{totalCategories} Categories
              </div>
              {ticketCode && (
                <div className="mt-0.5 font-mono text-[9px] tabular-nums text-gold-300/90">
                  {ticketCode}
                </div>
              )}
            </div>
          </div>

          {/* 7 Daesang Picks */}
          <div className="mt-5 space-y-2">
            <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-[0.2em] text-gold-300">
              <span>TIER 3 · 7 DAESANG PICKS</span>
              <span className="font-mono tabular-nums text-zinc-400">
                {ballot.receipt_code}
              </span>
            </div>

            <div className="divide-y divide-white/[0.06] overflow-hidden rounded-xl border border-white/[0.08] bg-[#121218]">
              {daesangCategories.map((cat) => {
                const picked = pickedNomineeByCategory[cat.id];
                return (
                  <div
                    key={cat.id}
                    className="flex items-center justify-between gap-3 px-3.5 py-2 text-xs"
                  >
                    <span className="text-zinc-400 truncate max-w-[52%]">
                      {cat.name.replace("MYWAV: ", "").replace("MYWAV ", "")}
                    </span>
                    <span className="font-semibold text-gold-200 truncate text-right">
                      {picked ? picked.display_name : "— Skipped —"}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Ticket Footer */}
          <div className="mt-5 flex items-center justify-between border-t border-dashed border-white/[0.14] pt-3 text-[10px] font-mono text-zinc-400">
            <span>MALAYSIAN WAV COMMUNITY</span>
            <span className="text-gold-300">OFFICIAL STAMP · UTC+8</span>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleDownloadPng}
            disabled={downloading}
            className="btn-gold flex-1 inline-flex items-center justify-center gap-2 rounded-full px-6 py-3 text-sm"
          >
            {downloading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Download className="h-4 w-4" />
            )}
            Download PNG Ticket for Discord
          </button>
        </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
