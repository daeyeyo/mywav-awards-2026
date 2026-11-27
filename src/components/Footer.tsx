export function Footer() {
  return (
    <footer className="relative z-10 mt-16 border-t border-white/[0.08] bg-[#0B0B0F]">
      <div className="mx-auto flex max-w-7xl flex-col sm:flex-row items-center justify-between gap-4 px-4 py-7 text-xs text-zinc-400">
        <div className="flex flex-wrap items-center justify-center gap-2.5">
          <img
            src="/logos/mywav-horizontal-alt.png"
            alt="MYWAV Brand Lockup"
            className="h-5 w-auto object-contain opacity-90"
          />
          <span className="text-zinc-600">·</span>
          <span className="font-semibold text-zinc-200">
            MYWAV Awards 2026
          </span>
          <span className="text-zinc-600">·</span>
          <span>Malaysian WAV Community</span>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3 text-[11px]">
          <span className="font-mono text-zinc-400">
            Schedules &amp; 00:00 resets in MYT (UTC+8)
          </span>
          <span className="text-zinc-700">·</span>
          <span className="text-gold-300/90 font-medium">
            Official Awards Portal
          </span>
        </div>
      </div>
    </footer>
  );
}
