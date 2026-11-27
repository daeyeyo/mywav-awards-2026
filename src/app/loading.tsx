export default function HomeLoading() {
  return (
    <div className="mx-auto max-w-[1380px] px-4 py-8 sm:py-12 space-y-10">
      <div className="panel-card rounded-3xl p-6 sm:p-10 lg:p-12">
        <div className="grid gap-8 lg:grid-cols-[1.22fr_0.78fr] lg:items-center">
          <div className="space-y-4">
            <div className="h-10 w-44 rounded-2xl bg-white/[0.06] skeleton-pulse" />
            <div className="h-6 w-64 rounded-full bg-white/[0.06] skeleton-pulse" />
            <div className="h-14 w-80 max-w-full rounded-2xl bg-white/[0.08] skeleton-pulse" />
            <div className="h-16 w-full max-w-xl rounded-2xl bg-white/[0.05] skeleton-pulse" />
            <div className="flex gap-3 pt-2">
              <div className="h-11 w-48 rounded-full bg-gold-500/20 skeleton-pulse" />
              <div className="h-11 w-40 rounded-full bg-white/[0.06] skeleton-pulse" />
            </div>
          </div>
          <div className="h-64 rounded-2xl border border-white/[0.08] bg-white/[0.04] skeleton-pulse" />
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="panel-card h-44 rounded-2xl bg-white/[0.03] skeleton-pulse"
          />
        ))}
      </div>
    </div>
  );
}
