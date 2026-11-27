export default function CeremonyLoading() {
  return (
    <div className="mx-auto max-w-[1380px] px-4 py-8 sm:py-10 space-y-8">
      <div className="glass-card-gold rounded-3xl p-6 sm:p-10 flex flex-col lg:flex-row lg:items-center justify-between gap-8">
        <div className="space-y-3.5 flex-1">
          <div className="h-8 w-40 rounded-xl bg-white/[0.07] skeleton-pulse" />
          <div className="h-11 w-80 max-w-full rounded-2xl bg-white/[0.09] skeleton-pulse" />
          <div className="h-12 w-full max-w-xl rounded-xl bg-white/[0.05] skeleton-pulse" />
        </div>
        <div className="h-36 w-full lg:w-64 rounded-2xl bg-white/[0.05] skeleton-pulse shrink-0" />
      </div>

      <div className="segmented-track h-12 rounded-2xl bg-white/[0.04] skeleton-pulse" />

      <div className="grid gap-4 md:grid-cols-2">
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            className="panel-card rounded-2xl p-5 h-56 skeleton-pulse"
          />
        ))}
      </div>
    </div>
  );
}
