"use client"

import * as React from "react"
import Image from "next/image"
import Link from "next/link"
import { ChevronRight, Info } from "lucide-react"
import { ProductCard } from "@/components/store/product-card"

interface FunSizeSectionProps {
  products: Array<{ id: string }>
}

export function FunSizeSection({ products }: FunSizeSectionProps) {
  return (
    <section className="w-full" aria-labelledby="fun-size-heading">
      <div className="rounded-3xl bg-[#FDF8FA] border border-[#F5DCE6] p-5 sm:p-7 md:p-8 shadow-sm">
        {/* Top Editorial Row */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 pb-5 md:pb-7">
          <div className="flex-1 max-w-xl text-left">
            <div className="flex items-center justify-between gap-3">
              <p className="text-[10px] font-bold uppercase tracking-[0.24em] text-slate-500">
                Trial &amp; Travel Edits
              </p>
              <Link
                href="/fun-size"
                className="md:hidden inline-flex items-center gap-0.5 text-xs font-bold text-[#fc2779] hover:text-[#d81b60] shrink-0"
              >
                Explore all <ChevronRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            <h2
              id="fun-size-heading"
              className="text-2xl sm:text-3xl md:text-4xl font-light text-slate-900 tracking-tight leading-tight mt-1.5"
            >
              Fun Size Minis
            </h2>

            <p className="text-xs sm:text-sm text-slate-600 mt-1.5 leading-relaxed max-w-md">
              Test cult formulas and shades in pocket sizes before committing to full size.
            </p>

            {/* Subtle packaging expectation disclaimer */}
            <div
              data-fun-size-disclaimer
              className="mt-3.5 flex items-start gap-2 rounded-xl border border-pink-100/90 bg-white/85 px-3 py-2 text-[11px] leading-relaxed text-slate-600"
            >
              <Info className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" aria-hidden="true" />
              <p>
                <span className="font-semibold text-slate-800">Try before full size:</span>{" "}
                Official brand trial &amp; travel minis curated for skin/shade testing. Outer packaging may carry a{" "}
                <span className="italic">&ldquo;Trial / Not For Sale&rdquo;</span> manufacturer label.
              </p>
            </div>

            <div className="hidden md:flex items-center gap-4 mt-4">
              <Link
                href="/fun-size"
                className="inline-flex items-center gap-1.5 bg-[#fc2779] text-white text-xs font-bold uppercase tracking-wider px-5 py-2.5 rounded-full hover:bg-[#e01567] active:scale-[0.98] transition-all shadow-sm"
              >
                Explore Minis <ChevronRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>

          <Link
            href="/fun-size"
            className="hidden md:block relative w-[340px] lg:w-[400px] aspect-[16/9] shrink-0 overflow-hidden rounded-2xl border border-pink-100 bg-white shadow-sm group"
          >
            <Image
              src="/minis/banner-lineup.jpg"
              alt="Fun Size trial and travel mini beauty edits"
              fill
              sizes="(max-width: 1024px) 340px, 400px"
              className="object-cover transition-transform duration-500 group-hover:scale-[1.03]"
            />
          </Link>
        </div>

        {/* Mobile Horizontal Snap Rail -> Tablet 4-col -> Desktop 5-col Grid (single ProductCard pass) */}
        <div className="flex gap-3 overflow-x-auto no-scrollbar snap-x snap-mandatory scroll-pl-5 -mx-5 px-5 pb-1 md:mx-0 md:px-0 md:pb-0 md:pt-1 md:overflow-visible md:grid md:grid-cols-4 lg:grid-cols-5 md:gap-4">
          {products.map((item) => (
            <div key={item.id} className="w-[164px] shrink-0 snap-start md:w-auto">
              <ProductCard product={item} />
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
