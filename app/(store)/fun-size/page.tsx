import Image from 'next/image'
import Link from 'next/link'
import { ArrowRight, Info } from 'lucide-react'
import { CatalogListing, type CatalogSearchParams } from '@/components/store/catalog-listing'

export const metadata = {
  title: 'Fun Size Minis',
  description: 'Official brand trial and travel minis curated to test shades and formulas before investing in full size.',
}

export default async function FunSizePage({ searchParams }: { searchParams: Promise<CatalogSearchParams> }) {
  return (
    <div className="bg-white pb-20">
      {/* Full-bleed editorial lookbook hero */}
      <div className="-mt-20 md:-mt-28">
        <div className="relative h-[440px] sm:h-[520px] w-full overflow-hidden bg-slate-900">
          <Image
            src="/minis/banner-lineup.jpg"
            alt="Fun Size trial and travel mini beauty edits"
            fill
            priority
            fetchPriority="high"
            sizes="100vw"
            className="object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-black/15 via-black/25 to-black/75" />
          <div className="absolute inset-x-0 bottom-10 sm:bottom-14 z-10 px-5 sm:px-8 max-w-7xl mx-auto">
            <p className="text-[10px] font-bold uppercase tracking-[0.35em] text-pink-300">
              Trial &amp; Travel Edits
            </p>
            <h1 className="mt-1.5 text-4xl sm:text-5xl font-black uppercase tracking-tight leading-none text-white">
              Fun Size
            </h1>
            <p className="mt-2 max-w-md text-xs sm:text-sm leading-relaxed text-white/85">
              Test cult formulas and shades in pocket sizes before committing to full size.
            </p>
          </div>
        </div>
      </div>

      {/* Whisper-quiet trial disclaimer */}
      <div
        data-fun-size-disclaimer
        className="flex items-start gap-2 border-b border-slate-100 bg-slate-50/70 px-4 py-2.5 text-[11px] leading-relaxed text-slate-600"
      >
        <Info className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" aria-hidden="true" />
        <p>
          <span className="font-semibold text-slate-700">Try before full size:</span>{" "}
          Official brand trial &amp; travel minis curated for skin/shade testing. Outer packaging may carry a{" "}
          <span className="italic">&ldquo;Trial / Not For Sale&rdquo;</span> manufacturer label.
        </p>
      </div>

      <CatalogListing title="Fun Size Minis" presentation="fun-size" scope={{ category: 'fun-size' }} searchParams={await searchParams} />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 pb-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-stone-200 bg-[#FAF8F5] px-5 py-4">
          <div>
            <p className="text-sm font-semibold text-slate-900">Ready to try full size?</p>
            <p className="text-xs text-slate-600 mt-0.5">
              Upgrade to full-size bottles once you&apos;ve found your match.
            </p>
          </div>
          <Link
            href="/shop"
            className="inline-flex items-center gap-1.5 self-start sm:self-auto rounded-full bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-[#fc2779] transition-colors shrink-0"
          >
            Shop Full Collection <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>
    </div>
  )
}
