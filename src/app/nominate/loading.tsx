export default function NominateLoading() {
  return (
    <div className="mx-auto max-w-[1380px] px-4 py-8 sm:py-10 space-y-6">
      <div className="glass-card-gold rounded-3xl p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="space-y-3 flex-1">
          <div className="h-6 w-48 rounded-full bg-white/[0.07] skeleton-pulse" />
          <div className="h-9 w-80 max-w-full rounded-xl bg-white/[0.09] skeleton-pulse" />
          <div className="h-10 w-full max-w-xl rounded-xl bg-white/[0.05] skeleton-pulse" />
        </div>
        <div className="h-28 w-full md:w-60 rounded-2xl bg-white/[0.05] skeleton-pulse shrink-0" />
      </div>

      <div className="segmented-track h-12 rounded-2xl bg-white/[0.04] skeleton-pulse" />

      <div className="grid gap-4 md:grid-cols-2">
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            className="panel-card rounded-2xl p-5 space-y-4 h-64 skeleton-pulse"
          />
        ))}
      </div>
    </div>
  );
}
