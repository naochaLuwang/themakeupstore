import Link from "next/link"
import { ArrowLeft } from "lucide-react"
import { HomeDealSectionForm } from "../section-form"

export default function NewHomeDealSectionPage() {
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4">
        <Link
          href="/admin/home-deals"
          aria-label="Back to Home Deals"
          className="rounded-xl h-10 w-10 border border-slate-200 bg-white inline-flex items-center justify-center text-slate-600 hover:bg-slate-50"
        >
          <ArrowLeft className="w-4 h-4 stroke-[1.5]" />
        </Link>
        <div className="space-y-1">
          <h1 className="text-2xl font-black tracking-tight text-slate-900">New Grid Section</h1>
          <p className="text-sm text-slate-500">Set the title, subtitle, and schedule for a homepage deal grid</p>
        </div>
      </div>

      <div className="rounded-2xl border bg-white p-6 md:p-8 shadow-sm max-w-2xl">
        <HomeDealSectionForm />
      </div>
    </div>
  )
}
