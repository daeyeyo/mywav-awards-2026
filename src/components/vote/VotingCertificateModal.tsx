"use client";

import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Award,
  CheckCircle2,
  Download,
  Loader2,
  Sparkles,
  X,
} from "lucide-react";
import {
  renderVotingCertificatePng,
  triggerPngDownload,
  type CertificateBallotInput,
} from "@/lib/certificate-canvas";
import { DURATIONS, MAC_EASE } from "@/lib/motion";
import { formatMytCertificateDateTime } from "@/lib/time";
import type {
  BallotWithVotes,
  Category,
  OfficialNominee,
  SessionContextData,
} from "@/types/database";

interface VotingCertificateModalProps {
  open: boolean;
  onClose: () => void;
  ballots: BallotWithVotes[];
  activeBallotId: string | null;
  onSelectBallot?: (id: string) => void;
  categories: Category[];
  nominees: OfficialNominee[];
  session: SessionContextData;
}

export function VotingCertificateModal({
  open,
  onClose,
  ballots,
  activeBallotId,
  onSelectBallot,
  categories,
  nominees,
  session,
}: VotingCertificateModalProps) {
  const [certificateDataUrl, setCertificateDataUrl] = useState<string | null>(
    null
  );
  const [rendering, setRendering] = useState(false);
  const [renderError, setRenderError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const activeBallot = useMemo(() => {
    if (ballots.length === 0) return null;
    if (activeBallotId) {
      const found = ballots.find((b) => b.id === activeBallotId);
      if (found) return found;
    }
    return ballots[0];
  }, [ballots, activeBallotId]);

  const nomineeMap = useMemo(() => {
    const map = new Map<string, OfficialNominee>();
    for (const n of nominees) map.set(n.id, n);
    return map;
  }, [nominees]);

  const certificateInput = useMemo<CertificateBallotInput | null>(() => {
    if (!activeBallot) return null;

    const pickByCat = new Map<number, string>();
    for (const v of activeBallot.votes ?? []) {
      pickByCat.set(v.category_id, v.nominee_id);
    }

    const sortedCats = [...categories].sort(
      (a, b) => a.sort_order - b.sort_order
    );

    const items = sortedCats.map((cat) => {
      const nomineeId = pickByCat.get(cat.id);
      const nominee = nomineeId ? nomineeMap.get(nomineeId) : undefined;
      return {
        sortOrder: cat.sort_order,
        categoryName: cat.name,
        tier: cat.tier,
        nomineeType: nominee?.nominee_type ?? cat.category_type,
        nomineeName: nominee?.display_name ?? "Selected Finalist",
        nomineeSubtitle: nominee?.subtitle ?? null,
        nomineeAvatarUrl: nominee?.avatar_url ?? null,
        nomineeSecondaryAvatarUrl: nominee?.secondary_avatar_url ?? null,
        nomineeDiscordId:
          nominee?.target_discord_id ?? nominee?.duo_member_1_id ?? null,
        nomineeSecondaryDiscordId: nominee?.duo_member_2_id ?? null,
      };
    });

    const voterDisplayName =
      session.member?.display_name ??
      session.authProfile?.display_name ??
      "MYWAV Member";
    const voterUsername =
      session.member?.username ?? session.authProfile?.username ?? null;
    const voterAvatarUrl =
      session.member?.avatar_url ?? session.authProfile?.avatar_url ?? null;

    return {
      receiptCode: activeBallot.receipt_code,
      votedAtIso: activeBallot.created_at,
      ballotNumber: activeBallot.ballot_number ?? 1,
      voterDisplayName,
      voterUsername,
      voterAvatarUrl,
      voterDiscordId: session.discordId,
      items,
    };
  }, [activeBallot, categories, nomineeMap, session]);

  useEffect(() => {
    if (!open || !certificateInput) return;
    let cancelled = false;
    setRendering(true);
    setRenderError(null);

    void renderVotingCertificatePng(certificateInput)
      .then((dataUrl) => {
        if (!cancelled) {
          setCertificateDataUrl(dataUrl);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setRenderError(
            err instanceof Error
              ? err.message
              : "Failed to generate certificate PNG."
          );
        }
      })
      .finally(() => {
        if (!cancelled) {
          setRendering(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [open, certificateInput]);

  const handleDownload = () => {
    if (!certificateDataUrl || !activeBallot) return;
    triggerPngDownload(
      certificateDataUrl,
      `MYWAV-2026-Certificate-${activeBallot.receipt_code}.png`
    );
  };

  return (
    <AnimatePresence>
      {open && activeBallot && (
        <motion.div
          key="voting-certificate-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: DURATIONS.fast, ease: MAC_EASE }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-xl p-3 sm:p-5 overflow-y-auto"
        >
          <motion.div
            key="voting-certificate-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="certificate-modal-title"
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8 }}
            transition={{ duration: DURATIONS.sheet, ease: MAC_EASE }}
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-4xl my-auto rounded-3xl border border-gold-400/40 bg-[#0D0D14]/95 backdrop-blur-2xl p-5 sm:p-6 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_28px_90px_rgba(0,0,0,0.85)] space-y-4"
          >
            {/* Modal Header */}
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/[0.08] pb-4">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.18em] text-gold-300">
                  <Sparkles className="h-4 w-4" />
                  Malaysian WAV Community · Official Voting Certificate
                </div>
                <h2
                  id="certificate-modal-title"
                  className="font-display text-lg sm:text-2xl font-extrabold text-white"
                >
                  MYWAV Awards 2026 Official Voting Certificate
                </h2>
                <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
                  <span className="font-mono text-gold-200 font-semibold">
                    {activeBallot.receipt_code}
                  </span>
                  <span>·</span>
                  <span>
                    {formatMytCertificateDateTime(activeBallot.created_at)}
                  </span>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1 text-emerald-300 font-medium">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    24 / 24 Categories Recorded
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {ballots.length > 1 && onSelectBallot && (
                  <select
                    aria-label="Select submitted ballot"
                    value={activeBallot.id}
                    onChange={(e) => onSelectBallot(e.target.value)}
                    className="input-apple h-9 bg-[#14141E] px-3 text-xs font-mono text-gold-200"
                  >
                    {ballots.map((b, idx) => (
                      <option key={b.id} value={b.id} className="bg-[#14141E]">
                        Ballot #{b.ballot_number ?? ballots.length - idx} ·{" "}
                        {b.receipt_code}
                      </option>
                    ))}
                  </select>
                )}

                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close Certificate Modal"
                  className="btn-glass rounded-full p-2 focus-ring"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Single-Page Certificate Preview */}
            <div className="rounded-2xl border border-white/[0.1] bg-[#08080C] p-3 flex items-center justify-center min-h-[380px]">
              {rendering ? (
                <div className="flex flex-col items-center gap-3 py-16 text-zinc-400">
                  <Loader2 className="h-8 w-8 animate-spin text-gold-300" />
                  <div className="text-xs font-medium">
                    Rendering high-resolution 24-category PNG certificate...
                  </div>
                </div>
              ) : renderError ? (
                <div className="text-center space-y-2 py-12 px-4">
                  <Award className="mx-auto h-8 w-8 text-rose-300" />
                  <p className="text-xs text-rose-200">{renderError}</p>
                </div>
              ) : certificateDataUrl ? (
                <img
                  src={certificateDataUrl}
                  alt="MYWAV Awards 2026 Official Voting Certificate"
                  className="max-h-[65vh] w-auto object-contain rounded-xl border border-gold-400/30 shadow-[0_20px_55px_rgba(0,0,0,0.75)]"
                />
              ) : null}
            </div>

            {/* Download Action */}
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-white/[0.08] pt-4">
              <p className="text-[11px] text-zinc-400">
                High-resolution 1500×2120 PNG containing all 24 voted
                categories, nominee icons, and your MYT ballot verification.
              </p>

              <button
                type="button"
                disabled={rendering || !certificateDataUrl}
                onClick={handleDownload}
                className="btn-gold w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-full px-6 py-3 text-xs sm:text-sm shrink-0"
              >
                <Download className="h-4 w-4" />
                Download Voting Certificate (PNG)
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
