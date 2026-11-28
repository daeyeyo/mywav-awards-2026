export default function AdminAuditLoading() {
  return (
    <div className="mx-auto max-w-[1380px] px-4 py-8 sm:py-10 space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-white/[0.08] pb-5">
        <div className="space-y-2">
          <div className="h-4 w-44 rounded-full bg-white/[0.06] skeleton-pulse" />
          <div className="h-8 w-72 max-w-full rounded-xl bg-white/[0.09] skeleton-pulse" />
        </div>
        <div className="flex gap-2.5">
          <div className="h-9 w-40 rounded-full bg-white/[0.06] skeleton-pulse" />
          <div className="h-9 w-24 rounded-full bg-white/[0.06] skeleton-pulse" />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            className="panel-card h-24 rounded-2xl skeleton-pulse"
          />
        ))}
      </div>

      <div className="panel-card h-20 rounded-2xl skeleton-pulse" />
      <div className="panel-card h-96 rounded-2xl skeleton-pulse" />
    </div>
  );
}
