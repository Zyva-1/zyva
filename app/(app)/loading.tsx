/** Shown instantly while the next page loads, so a nav click never feels frozen. */
export default function Loading() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading">
      <div className="h-7 w-40 animate-pulse rounded-lg bg-white/[.07]" />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="h-40 animate-pulse rounded-2xl bg-white/[.05] lg:col-span-2" />
        <div className="h-40 animate-pulse rounded-2xl bg-white/[.05]" />
      </div>
      <div className="h-64 animate-pulse rounded-2xl bg-white/[.05]" />
    </div>
  );
}
