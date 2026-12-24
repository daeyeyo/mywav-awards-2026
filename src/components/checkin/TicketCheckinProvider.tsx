"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { usePathname } from "next/navigation";
import confetti from "canvas-confetti";
import { prefersReducedMotion } from "@/lib/motion";
import { DailyCheckinModal } from "@/components/checkin/DailyCheckinModal";
import type {
  DailyCheckinClaim,
  SessionContextData,
  VoteTicketWallet,
} from "@/types/database";

const STORAGE_SUPPRESS_DATE = "mywav_checkin_suppress_date";
const STORAGE_DISABLE_AUTO = "mywav_checkin_disable_auto";

interface TicketCheckinContextValue {
  loading: boolean;
  claiming: boolean;
  isVotingLive: boolean;
  wallet: VoteTicketWallet | null;
  effectiveStreak: number;
  claimedToday: boolean;
  todayClaim: DailyCheckinClaim | null;
  claims: DailyCheckinClaim[];
  ballotsCastCount: number;
  todayMyt: string;
  nextResetAt: string | null;
  modalOpen: boolean;
  openModal: () => void;
  closeModal: () => void;
  claimDailyTicket: () => Promise<boolean>;
  refreshWallet: () => Promise<void>;
  syncWallet: (wallet: VoteTicketWallet | null) => void;
  suppressToday: boolean;
  setSuppressToday: (next: boolean) => void;
  disableAutoPopup: boolean;
  setDisableAutoPopup: (next: boolean) => void;
}

const DEFAULT_CONTEXT: TicketCheckinContextValue = {
  loading: false,
  claiming: false,
  isVotingLive: false,
  wallet: null,
  effectiveStreak: 0,
  claimedToday: false,
  todayClaim: null,
  claims: [],
  ballotsCastCount: 0,
  todayMyt: "",
  nextResetAt: null,
  modalOpen: false,
  openModal: () => {},
  closeModal: () => {},
  claimDailyTicket: async () => false,
  refreshWallet: async () => {},
  syncWallet: () => {},
  suppressToday: false,
  setSuppressToday: () => {},
  disableAutoPopup: false,
  setDisableAutoPopup: () => {},
};

const TicketCheckinContext =
  createContext<TicketCheckinContextValue>(DEFAULT_CONTEXT);

export function useTicketCheckin() {
  return useContext(TicketCheckinContext);
}

interface TicketCheckinProviderProps {
  session: SessionContextData;
  isVotingLive: boolean;
  children: ReactNode;
}

export function TicketCheckinProvider({
  session,
  isVotingLive: initialVotingLive,
  children,
}: TicketCheckinProviderProps) {
  const pathname = usePathname();
  const [loading, setLoading] = useState(
    Boolean(session.isAuthenticated && session.isVerifiedMember)
  );
  const [claiming, setClaiming] = useState(false);
  const [isVotingLive, setIsVotingLive] = useState(initialVotingLive);
  const [wallet, setWallet] = useState<VoteTicketWallet | null>(null);
  const [effectiveStreak, setEffectiveStreak] = useState(0);
  const [claimedToday, setClaimedToday] = useState(false);
  const [todayClaim, setTodayClaim] = useState<DailyCheckinClaim | null>(null);
  const [claims, setClaims] = useState<DailyCheckinClaim[]>([]);
  const [ballotsCastCount, setBallotsCastCount] = useState(0);
  const [todayMyt, setTodayMyt] = useState("");
  const [nextResetAt, setNextResetAt] = useState<string | null>(null);
  const [migrationNeeded, setMigrationNeeded] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastAwardedBanner, setLastAwardedBanner] = useState<string | null>(
    null
  );

  const [suppressDate, setSuppressDate] = useState<string>("");
  const [disableAutoPopup, setDisableAutoPopupState] = useState(false);
  const [prefsLoaded, setPrefsLoaded] = useState(false);
  const autoShownRef = useRef(false);

  useEffect(() => {
    setIsVotingLive(initialVotingLive);
  }, [initialVotingLive]);

  useEffect(() => {
    try {
      setSuppressDate(window.localStorage.getItem(STORAGE_SUPPRESS_DATE) ?? "");
      setDisableAutoPopupState(
        window.localStorage.getItem(STORAGE_DISABLE_AUTO) === "true"
      );
    } catch {
      // Ignore storage access errors
    } finally {
      setPrefsLoaded(true);
    }
  }, []);

  const refreshWallet = useCallback(async () => {
    if (!session.isAuthenticated || !session.isVerifiedMember) {
      setLoading(false);
      return;
    }
    try {
      const res = await fetch("/api/vote/ticket", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      setIsVotingLive(Boolean(data.is_voting_live));
      setTodayMyt(data.today_myt ?? "");
      setNextResetAt(data.next_reset_at ?? null);
      setClaimedToday(Boolean(data.claimed_today));
      setEffectiveStreak(Number(data.effective_streak ?? 0));
      setWallet(data.wallet ?? null);
      setTodayClaim(data.today_claim ?? null);
      setClaims(Array.isArray(data.claims) ? data.claims : []);
      setBallotsCastCount(Number(data.ballots_cast_count ?? 0));
      setMigrationNeeded(Boolean(data.migration_needed));
    } finally {
      setLoading(false);
    }
  }, [session.isAuthenticated, session.isVerifiedMember]);

  useEffect(() => {
    void refreshWallet();
  }, [refreshWallet]);

  const suppressToday = Boolean(todayMyt && suppressDate === todayMyt);

  // Auto-open Daily Check-in popup during live voting when today's ticket is unclaimed
  useEffect(() => {
    if (
      autoShownRef.current ||
      !prefsLoaded ||
      loading ||
      migrationNeeded ||
      !session.isAuthenticated ||
      !session.isVerifiedMember ||
      !isVotingLive ||
      claimedToday ||
      suppressToday ||
      disableAutoPopup ||
      pathname?.startsWith("/live") ||
      pathname?.startsWith("/stage") ||
      pathname?.startsWith("/speech")
    ) {
      return;
    }

    autoShownRef.current = true;
    const timer = window.setTimeout(() => {
      setModalOpen(true);
    }, 450);

    return () => window.clearTimeout(timer);
  }, [
    prefsLoaded,
    loading,
    migrationNeeded,
    session.isAuthenticated,
    session.isVerifiedMember,
    isVotingLive,
    claimedToday,
    suppressToday,
    disableAutoPopup,
    pathname,
  ]);

  const setSuppressToday = useCallback(
    (next: boolean) => {
      const targetDate = next ? todayMyt : "";
      setSuppressDate(targetDate);
      try {
        if (next && todayMyt) {
          window.localStorage.setItem(STORAGE_SUPPRESS_DATE, todayMyt);
        } else {
          window.localStorage.removeItem(STORAGE_SUPPRESS_DATE);
        }
      } catch {
        // Ignore storage errors
      }
    },
    [todayMyt]
  );

  const setDisableAutoPopup = useCallback((next: boolean) => {
    setDisableAutoPopupState(next);
    try {
      if (next) {
        window.localStorage.setItem(STORAGE_DISABLE_AUTO, "true");
      } else {
        window.localStorage.removeItem(STORAGE_DISABLE_AUTO);
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  const claimDailyTicket = useCallback(async (): Promise<boolean> => {
    if (!session.isAuthenticated || !session.isVerifiedMember) return false;
    setClaiming(true);
    setErrorMsg(null);
    setLastAwardedBanner(null);

    try {
      const res = await fetch("/api/vote/ticket", { method: "POST" });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json) {
        setErrorMsg(
          (json && typeof json.error === "string" && json.error) ||
            "Failed to claim today's check-in ticket."
        );
        return false;
      }

      if (json.wallet) {
        setWallet(json.wallet);
        setEffectiveStreak(json.wallet.current_streak ?? 0);
      }
      if (json.claim) {
        const claimedRow = json.claim as DailyCheckinClaim;
        setTodayClaim(claimedRow);
        setClaimedToday(true);
        setClaims((prev) => {
          const withoutSameDate = prev.filter(
            (c) => c.claim_date_myt !== claimedRow.claim_date_myt
          );
          return [claimedRow, ...withoutSameDate];
        });
      } else {
        setClaimedToday(true);
      }

      if (json.today_myt) setTodayMyt(json.today_myt);
      if (json.next_reset_at) setNextResetAt(json.next_reset_at);

      if (!json.already_claimed && Number(json.awarded_tickets ?? 0) > 0) {
        const awarded = Number(json.awarded_tickets);
        const bonus = Number(json.claim?.bonus_tickets ?? 0);
        setLastAwardedBanner(
          bonus > 0
            ? `Claimed +${awarded} Vote Tickets (+1 Daily + ${bonus} Streak Bonus)!`
            : `Claimed +${awarded} Daily Vote Ticket! Come back tomorrow to grow your streak.`
        );
        if (!prefersReducedMotion()) {
          confetti({
            particleCount: 60,
            spread: 68,
            origin: { y: 0.6 },
            colors: ["#D4AF37", "#F5DF96", "#34D399", "#FFFFFF"],
          });
        }
      }

      return true;
    } catch {
      setErrorMsg("Network error while claiming daily check-in ticket.");
      return false;
    } finally {
      setClaiming(false);
    }
  }, [session.isAuthenticated, session.isVerifiedMember]);

  const syncWallet = useCallback((nextWallet: VoteTicketWallet | null) => {
    if (!nextWallet) return;
    setWallet(nextWallet);
    setEffectiveStreak(nextWallet.current_streak ?? 0);
  }, []);

  const openModal = useCallback(() => {
    setErrorMsg(null);
    setModalOpen(true);
    void refreshWallet();
  }, [refreshWallet]);

  const closeModal = useCallback(() => {
    setModalOpen(false);
  }, []);

  const value = useMemo<TicketCheckinContextValue>(
    () => ({
      loading,
      claiming,
      isVotingLive,
      wallet,
      effectiveStreak,
      claimedToday,
      todayClaim,
      claims,
      ballotsCastCount,
      todayMyt,
      nextResetAt,
      modalOpen,
      openModal,
      closeModal,
      claimDailyTicket,
      refreshWallet,
      syncWallet,
      suppressToday,
      setSuppressToday,
      disableAutoPopup,
      setDisableAutoPopup,
    }),
    [
      loading,
      claiming,
      isVotingLive,
      wallet,
      effectiveStreak,
      claimedToday,
      todayClaim,
      claims,
      ballotsCastCount,
      todayMyt,
      nextResetAt,
      modalOpen,
      openModal,
      closeModal,
      claimDailyTicket,
      refreshWallet,
      syncWallet,
      suppressToday,
      setSuppressToday,
      disableAutoPopup,
      setDisableAutoPopup,
    ]
  );

  return (
    <TicketCheckinContext.Provider value={value}>
      {children}
      {session.isAuthenticated && session.isVerifiedMember && (
        <DailyCheckinModal
          open={modalOpen}
          onClose={closeModal}
          isVotingLive={isVotingLive}
          loading={loading}
          claiming={claiming}
          wallet={wallet}
          effectiveStreak={effectiveStreak}
          claimedToday={claimedToday}
          todayClaim={todayClaim}
          claims={claims}
          ballotsCastCount={ballotsCastCount}
          todayMyt={todayMyt}
          nextResetAt={nextResetAt}
          migrationNeeded={migrationNeeded}
          errorMsg={errorMsg}
          lastAwardedBanner={lastAwardedBanner}
          suppressToday={suppressToday}
          onToggleSuppressToday={setSuppressToday}
          disableAutoPopup={disableAutoPopup}
          onToggleDisableAutoPopup={setDisableAutoPopup}
          onClaimTicket={async () => {
            await claimDailyTicket();
          }}
        />
      )}
    </TicketCheckinContext.Provider>
  );
}
