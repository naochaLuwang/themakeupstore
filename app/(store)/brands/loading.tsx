export default function Loading() {
    return (
        <div className="min-h-screen bg-[#f7f5f2] animate-pulse">
            <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-5 lg:pt-8 pb-24">
                <div className="mb-4">
                    <div className="h-8 w-32 bg-stone-200/80 rounded" />
                    <div className="h-4 w-48 bg-stone-200/70 rounded mt-1.5" />
                </div>

                <div className="rounded-xl border border-[#E7E1DA] bg-[#FCFBF9] p-2.5 mb-6 space-y-2">
                    <div className="h-11 w-full bg-white border border-[#E7E1DA] rounded-lg" />
                    <div className="flex gap-1.5">
                        <div className="h-7 w-16 bg-stone-200/70 rounded-full" />
                        <div className="h-7 w-24 bg-stone-200/70 rounded-full" />
                        <div className="h-7 w-24 bg-stone-200/70 rounded-full" />
                    </div>
                </div>

                {[0, 1].map((sec) => (
                    <div key={sec} className="mb-10">
                        <div className="flex items-center gap-3 mb-4">
                            <div className="flex-1 h-px bg-[#E7E1DA]" />
                            <div className="h-3 w-24 bg-stone-200/80 rounded" />
                            <div className="flex-1 h-px bg-[#E7E1DA]" />
                        </div>
                        <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 sm:gap-3.5 md:grid-cols-5 lg:grid-cols-6">
                            {[...Array(12)].map((_, i) => (
                                <div key={i} className="aspect-square bg-white border border-[#E7E1DA] rounded-2xl" />
                            ))}
                        </div>
                    </div>
                ))}
            </div>
        </div>
    )
}
