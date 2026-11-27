export default function VoteLoading() {
  return (
    <div className="mx-auto max-w-[1380px] px-4 py-8 sm:py-10 space-y-6">
      <div className="glass-card-gold rounded-3xl p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-3 flex-1">
          <div className="h-6 w-52 rounded-full bg-white/[0.07] skeleton-pulse" />
          <div className="h-9 w-72 max-w-full rounded-xl bg-white/[0.09] skeleton-pulse" />
          <div className="h-10 w-full max-w-xl rounded-xl bg-white/[0.05] skeleton-pulse" />
        </div>
        <div className="h-24 w-full sm:w-56 rounded-2xl bg-white/[0.05] skeleton-pulse shrink-0" />
      </div>

      <div className="h-20 rounded-2xl border border-white/[0.08] bg-white/[0.04] skeleton-pulse" />

      <div className="panel-card rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="h-10 w-64 rounded-xl bg-white/[0.06] skeleton-pulse" />
        <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-5">
          {[0, 1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-52 rounded-2xl border border-white/[0.07] bg-white/[0.03] skeleton-pulse"
            />
          ))}
        </div>
      </div>
    </div>
  );
}
