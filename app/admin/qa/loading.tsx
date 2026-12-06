export default function AdminQaLoading() {
    return (
        <div className="space-y-6 animate-pulse">
            <div className="flex justify-between items-start gap-4">
                <div className="space-y-2">
                    <div className="h-7 w-44 rounded-lg bg-slate-200" />
                    <div className="h-4 w-80 rounded-lg bg-slate-100" />
                </div>
                <div className="flex gap-6">
                    <div className="h-10 w-16 rounded-lg bg-slate-100" />
                    <div className="h-10 w-20 rounded-lg bg-slate-100" />
                </div>
            </div>
            <div className="flex gap-2">
                <div className="h-8 w-24 rounded-full bg-slate-200" />
                <div className="h-8 w-16 rounded-full bg-slate-100" />
                <div className="h-8 w-20 rounded-full bg-slate-100" />
            </div>
            <div className="rounded-2xl border bg-white p-6 space-y-4 shadow-sm">
                <div className="h-16 rounded-xl bg-slate-100" />
                <div className="h-16 rounded-xl bg-slate-100" />
                <div className="h-16 rounded-xl bg-slate-100" />
            </div>
        </div>
    )
}
