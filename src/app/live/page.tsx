import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { AuthGateCard } from "@/components/AuthGateCard";
import { LiveCeremonyClient } from "@/components/live/LiveCeremonyClient";
import { getSessionContext } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function LivePage() {
  const session = await getSessionContext();

  if (!session.isAuthenticated) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-14">
        <AuthGateCard
          session={session}
          title="Presenter Sign-In Required"
          redirectPath="/live"
        />
      </div>
    );
  }

  if (!session.isAdmin) {
    return (
      <div className="mx-auto max-w-xl px-4 py-20">
        <div className="panel-card rounded-2xl border-rose-400/30 p-8 text-center space-y-3">
          <ShieldAlert className="mx-auto h-10 w-10 text-rose-300" />
          <h1 className="font-display text-2xl font-bold text-white">
            Presenter Stage Locked
          </h1>
          <p className="text-sm text-zinc-300">
            Only MYWAV Awards admins listed in{" "}
            <code className="text-gold-300">ADMIN_DISCORD_IDS</code> can access
            the <code className="text-zinc-200">/live</code> presenter stage.
          </p>
          <Link
            href="/"
            className="inline-block rounded-lg border border-white/[0.12] bg-[#171720] px-4 py-2 text-xs text-zinc-200 hover:bg-[#1E1E2A] transition"
          >
            Return Home
          </Link>
        </div>
      </div>
    );
  }

  return <LiveCeremonyClient />;
}
