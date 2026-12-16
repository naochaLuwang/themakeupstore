import Image from 'next/image'
import { Info } from 'lucide-react'
import { CatalogListing, type CatalogSearchParams } from '@/components/store/catalog-listing'

export const metadata = { title: 'Fun Size Minis' }

export default async function FunSizePage({ searchParams }: { searchParams: Promise<CatalogSearchParams> }) {
  return (
    <div className="bg-white pb-20">
      <div className="relative h-[220px] sm:h-[280px] w-full overflow-hidden bg-slate-900">
        <Image
          src="/minis/banner-lineup.jpg"
          alt="Fun Size trial and travel mini beauty edits"
          fill
          priority
          sizes="100vw"
          className="object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-slate-950/35 to-black/15" />
        <div className="relative z-10 max-w-7xl mx-auto h-full px-4 sm:px-6 flex flex-col justify-end pb-6 sm:pb-8">
          <p className="text-[10px] font-bold uppercase tracking-[0.26em] text-pink-200">
            Trial &amp; Travel Edits
          </p>
          <h1 className="mt-1 text-3xl sm:text-4xl font-light tracking-tight text-white">
            Fun Size Minis
          </h1>
          <p className="mt-1.5 max-w-md text-xs sm:text-sm text-white/85 leading-relaxed">
            Test cult formulas and shades in pocket sizes before committing to full size.
          </p>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-5 pb-1">
        <div
          data-fun-size-disclaimer
          className="flex items-start gap-2.5 rounded-xl border border-stone-200 bg-[#FAF8F5] px-3.5 py-2.5 text-xs leading-relaxed text-slate-600"
        >
          <Info className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" aria-hidden="true" />
          <p>
            <span className="font-semibold text-slate-800">Try before full size:</span>{" "}
            Official brand trial &amp; travel minis curated for skin/shade testing. Outer packaging may carry a{" "}
            <span className="italic">&ldquo;Trial / Not For Sale&rdquo;</span> manufacturer label.
          </p>
        </div>
      </div>

      <CatalogListing title="Fun Size Minis" presentation="fun-size" scope={{ category: 'fun-size' }} searchParams={await searchParams} />
    </div>
  )
}
