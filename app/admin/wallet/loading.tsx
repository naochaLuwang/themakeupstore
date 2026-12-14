export default function AdminWalletLoading() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="space-y-2">
        <div className="h-8 w-56 rounded-xl bg-slate-200" />
        <div className="h-4 w-80 rounded-lg bg-slate-100" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-28 rounded-2xl border bg-white p-5 shadow-sm" />
        ))}
      </div>
      <div className="h-20 rounded-2xl border bg-white p-4 shadow-sm" />
      <div className="h-96 rounded-2xl border bg-white shadow-sm" />
    </div>
  )
}
