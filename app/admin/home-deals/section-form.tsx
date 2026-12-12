"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Loader2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { createHomePromoSection, updateHomePromoSection } from "@/app/actions/home-promo-grids"
import { parseHomePromoSectionDesign, type HomePromoSection } from "@/lib/home-promo-grids"
import { HomePromoSectionHeader } from "@/components/store/home-promo-grids"
import { SectionDesignFields } from "./design-controls"

function toLocalDatetimeInput(iso?: string | null): string {
  if (!iso) return ""
  const ms = Date.parse(iso)
  if (!Number.isFinite(ms)) return ""
  const d = new Date(ms + 5.5 * 3600_000)
  return d.toISOString().slice(0, 16)
}

export function HomeDealSectionForm({ section }: { section?: HomePromoSection }) {
  const router = useRouter()
  const [eyebrow, setEyebrow] = useState(section?.eyebrow || "")
  const [title, setTitle] = useState(section?.title || "")
  const [subtitle, setSubtitle] = useState(section?.subtitle || "")
  const [position, setPosition] = useState(String(section?.position ?? 0))
  const [isActive, setIsActive] = useState(section?.is_active ?? true)
  const [startsAt, setStartsAt] = useState(toLocalDatetimeInput(section?.starts_at))
  const [endsAt, setEndsAt] = useState(toLocalDatetimeInput(section?.ends_at))
  const [design, setDesign] = useState(() => parseHomePromoSectionDesign(section?.design))
  const [submitting, setSubmitting] = useState(false)

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!title.trim()) {
      toast.error("Section title is required")
      return
    }

    setSubmitting(true)
    const formData = new FormData()
    formData.append("eyebrow", eyebrow)
    formData.append("title", title)
    formData.append("subtitle", subtitle)
    formData.append("position", position || "0")
    formData.append("is_active", isActive ? "on" : "off")
    if (startsAt) formData.append("starts_at", `${startsAt}:00+05:30`)
    if (endsAt) formData.append("ends_at", `${endsAt}:00+05:30`)
    formData.append("design", JSON.stringify(design))

    const res = section
      ? await updateHomePromoSection(section.id, formData)
      : await createHomePromoSection(formData)

    setSubmitting(false)
    if (res.success) {
      toast.success(section ? "Grid section updated" : "Grid section created")
      router.push("/admin/home-deals")
      router.refresh()
    } else {
      toast.error(res.message || "Could not save section")
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-6">
      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="eyebrow" className="text-xs font-semibold text-slate-700">
            Eyebrow Tag (optional)
          </Label>
          <Input
            id="eyebrow"
            value={eyebrow}
            onChange={(e) => setEyebrow(e.target.value)}
            placeholder="e.g. PINK FRIDAY SALE"
            className="rounded-xl"
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="position" className="text-xs font-semibold text-slate-700">
            Display Order
          </Label>
          <Input
            id="position"
            type="number"
            min={0}
            value={position}
            onChange={(e) => setPosition(e.target.value)}
            className="rounded-xl"
          />
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="title" className="text-xs font-semibold text-slate-700">
          Grid Title *
        </Label>
        <Input
          id="title"
          required
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="e.g. Steal Deals of the Day"
          className="rounded-xl"
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="subtitle" className="text-xs font-semibold text-slate-700">
          Grid Subtitle
        </Label>
        <Input
          id="subtitle"
          value={subtitle}
          onChange={(e) => setSubtitle(e.target.value)}
          placeholder="e.g. Up to 40% off bestsellers & limited-time steals"
          className="rounded-xl"
        />
      </div>

      <div className="pointer-events-none rounded-2xl border border-slate-200 bg-slate-50/50 p-4">
        <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">Header preview</p>
        <HomePromoSectionHeader
          eyebrow={eyebrow || null}
          title={title || "Grid title"}
          subtitle={subtitle || null}
          design={design}
          variant="desktop"
        />
      </div>

      <SectionDesignFields value={design} onChange={setDesign} />

      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="starts_at" className="text-xs font-semibold text-slate-700">
            Schedule Start — IST (optional)
          </Label>
          <Input
            id="starts_at"
            type="datetime-local"
            value={startsAt}
            onChange={(e) => setStartsAt(e.target.value)}
            className="rounded-xl"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="ends_at" className="text-xs font-semibold text-slate-700">
            Schedule End — IST (optional)
          </Label>
          <Input
            id="ends_at"
            type="datetime-local"
            value={endsAt}
            onChange={(e) => setEndsAt(e.target.value)}
            className="rounded-xl"
          />
        </div>
      </div>

      <div className="flex items-center justify-between p-4 rounded-xl border border-slate-200 bg-slate-50/50">
        <div>
          <p className="text-sm font-semibold text-slate-900">Active on Homepage</p>
          <p className="text-xs text-slate-500">Shows this grid under Just Landed when it has at least one active tile.</p>
        </div>
        <Switch checked={isActive} onCheckedChange={setIsActive} />
      </div>

      <Button type="submit" disabled={submitting} className="w-full h-11 rounded-xl bg-slate-900 text-white font-semibold hover:bg-slate-800">
        {submitting && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
        {section ? "Save Section Changes" : "Create Grid Section"}
      </Button>
    </form>
  )
}
