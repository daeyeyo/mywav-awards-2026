export function Footer() {
  return (
    <footer className="relative z-10 mt-20 border-t border-white/10 bg-[#09090E]/90">
      <div className="mx-auto flex max-w-7xl flex-col sm:flex-row items-center justify-between gap-4 px-4 py-8 text-xs text-slate-400">
        <div className="flex flex-wrap items-center gap-3">
          <img
            src="/logos/mywav-horizontal-alt.png"
            alt="MYWAV Brand Lockup"
            className="h-5 w-auto object-contain opacity-90"
          />
          <span className="text-slate-600">·</span>
          <span className="font-semibold text-slate-200">
            MYWAV Awards 2026
          </span>
          <span className="text-slate-600">·</span>
          <span>Malaysian WAV Community</span>
        </div>
        <div className="flex items-center gap-4">
          <span>All schedules &amp; resets operate in MYT (UTC+8)</span>
          <span className="text-slate-600">·</span>
          <span className="text-gold-300/80">Official Awards Portal</span>
        </div>
      </div>
    </footer>
  );
}
