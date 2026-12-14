export default function Loading() {
    return (
        <div className="min-h-screen bg-[#f7f5f2] animate-pulse">
            <div className="max-w-5xl mx-auto px-4 sm:px-6 pt-5 lg:pt-8 pb-24">
                <div className="mb-4">
                    <div className="h-8 w-40 bg-stone-200/80 rounded" />
                    <div className="h-4 w-56 bg-stone-200/70 rounded mt-1.5" />
                </div>

                <div className="mb-6">
                    <div className="h-12 w-full rounded-full border border-[#E7E1DA] bg-white" />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {[...Array(6)].map((_, i) => (
                        <div key={i} className="h-[172px] bg-white border border-[#E7E1DA] rounded-[24px]" />
                    ))}
                </div>
            </div>
        </div>
    )
}
