"use client"

import { useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { Loader2, Upload } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { createHomePromoTile, updateHomePromoTile } from "@/app/actions/home-promo-grids"
import { OFFER_BADGE_PRESETS, type HomePromoTile } from "@/lib/home-promo-grids"

export interface QuickDestination {
  label: string
  href: string
}

export function HomeDealTileForm({
  sectionId,
  tile,
  quickDestinations = [],
}: {
  sectionId: string
  tile?: HomePromoTile
  quickDestinations?: QuickDestination[]
}) {
  const router = useRouter()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState(tile?.image_url || "")
  const [offerBadge, setOfferBadge] = useState(tile?.offer_badge || "")
  const [title, setTitle] = useState(tile?.title || "")
  const [subtitle, setSubtitle] = useState(tile?.subtitle || "")
  const [linkUrl, setLinkUrl] = useState(tile?.link_url || "/offers")
  const [position, setPosition] = useState(String(tile?.position ?? 0))
  const [isActive, setIsActive] = useState(tile?.is_active ?? true)
  const [submitting, setSubmitting] = useState(false)

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]
    if (!f) return
    setFile(f)
    setPreview(URL.createObjectURL(f))
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!file && !preview) {
      toast.error("Please upload a tile image")
      return
    }

    setSubmitting(true)
    const formData = new FormData()
    formData.append("offer_badge", offerBadge)
    formData.append("title", title)
    formData.append("subtitle", subtitle)
    formData.append("link_url", linkUrl)
    formData.append("position", position || "0")
    formData.append("is_active", isActive ? "on" : "off")
    if (file) {
      formData.append("image", file)
    } else if (tile?.image_url) {
      formData.append("image_url", tile.image_url)
    }

    const res = tile
      ? await updateHomePromoTile(tile.id, formData)
      : await createHomePromoTile(sectionId, formData)

    setSubmitting(false)
    if (res.success) {
      toast.success(tile ? "Tile updated" : "Tile added")
      router.push("/admin/home-deals")
      router.refresh()
    } else {
      toast.error(res.message || "Could not save tile")
    }
  }

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_260px] items-start">
      <form onSubmit={onSubmit} className="space-y-6">
        <div className="space-y-2">
          <Label className="text-xs font-semibold text-slate-700">Tile Image * (4:5 portrait works best)</Label>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleFileChange}
            className="hidden"
          />
          <div
            onClick={() => fileInputRef.current?.click()}
            className="border-2 border-dashed rounded-2xl p-6 flex flex-col items-center justify-center cursor-pointer hover:bg-slate-50 transition-colors"
          >
            {preview ? (
              <div className="text-center space-y-2">
                <img src={preview} alt="Tile preview" className="max-h-48 rounded-xl object-cover mx-auto" />
                <p className="text-xs text-slate-500">Click to replace image</p>
              </div>
            ) : (
              <>
                <Upload className="w-8 h-8 text-slate-400 stroke-[1.5]" />
                <p className="text-xs font-medium text-slate-600 mt-2">Click to upload sale card image</p>
                <p className="text-[11px] text-slate-400 mt-0.5">JPEG, PNG, WebP or AVIF up to 8MB</p>
              </>
            )}
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor="offer_badge" className="text-xs font-semibold text-slate-700">
            Discount / Offer Tag
          </Label>
          <Input
            id="offer_badge"
            value={offerBadge}
            onChange={(e) => setOfferBadge(e.target.value)}
            placeholder="e.g. UP TO 20% OFF"
            className="rounded-xl"
          />
          <div className="flex flex-wrap gap-1.5 pt-1">
            {OFFER_BADGE_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setOfferBadge(preset)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors ${
                  offerBadge.toUpperCase() === preset
                    ? "bg-[#fc2779] text-white border-[#fc2779]"
                    : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                }`}
              >
                {preset}
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="tile_title" className="text-xs font-semibold text-slate-700">
              Tile Title
            </Label>
            <Input
              id="tile_title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Lipsticks & Tints"
              className="rounded-xl"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="tile_position" className="text-xs font-semibold text-slate-700">
              Display Order
            </Label>
            <Input
              id="tile_position"
              type="number"
              min={0}
              value={position}
              onChange={(e) => setPosition(e.target.value)}
              className="rounded-xl"
            />
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor="tile_subtitle" className="text-xs font-semibold text-slate-700">
            Tile Subtitle
          </Label>
          <Input
            id="tile_subtitle"
            value={subtitle}
            onChange={(e) => setSubtitle(e.target.value)}
            placeholder="e.g. On Milani, KIKO Milano & Fenty"
            className="rounded-xl"
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="link_url" className="text-xs font-semibold text-slate-700">
            Destination Link
          </Label>
          <Input
            id="link_url"
            value={linkUrl}
            onChange={(e) => setLinkUrl(e.target.value)}
            placeholder="/offers or /search?q=lipstick"
            className="rounded-xl"
          />
          {quickDestinations.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span className="text-[11px] text-slate-400 mr-1">Quick links:</span>
              {quickDestinations.map((dest) => (
                <button
                  key={dest.href}
                  type="button"
                  onClick={() => setLinkUrl(dest.href)}
                  className={`px-2 py-0.5 rounded-md text-[11px] font-medium border transition-colors ${
                    linkUrl === dest.href
                      ? "bg-slate-900 text-white border-slate-900"
                      : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  {dest.label}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between p-4 rounded-xl border border-slate-200 bg-slate-50/50">
          <div>
            <p className="text-sm font-semibold text-slate-900">Active Tile</p>
            <p className="text-xs text-slate-500">Show this card inside its homepage grid section.</p>
          </div>
          <Switch checked={isActive} onCheckedChange={setIsActive} />
        </div>

        <Button type="submit" disabled={submitting} className="w-full h-11 rounded-xl bg-slate-900 text-white font-semibold hover:bg-slate-800">
          {submitting && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
          {tile ? "Save Tile Changes" : "Add Tile to Grid"}
        </Button>
      </form>

      {/* Live Nykaa-style Card Preview */}
      <div className="space-y-2">
        <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Live Card Preview</p>
        <div className="relative aspect-[4/5] w-full overflow-hidden rounded-2xl bg-slate-100 border border-slate-200 shadow-sm">
          {preview ? (
            <img src={preview} alt={title || "Preview"} className="w-full h-full object-cover" />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-xs text-slate-400">
              Upload image
            </div>
          )}
          {(offerBadge || title || subtitle) && (
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />
          )}
          <div className="absolute inset-x-0 bottom-0 p-4 flex flex-col items-start">
            {offerBadge && (
              <span className="inline-block rounded-full bg-[#fc2779] text-white text-[10px] font-black uppercase tracking-wider px-3 py-1 mb-2 shadow-sm">
                {offerBadge}
              </span>
            )}
            {title && <p className="text-sm font-bold text-white leading-tight line-clamp-1">{title}</p>}
            {subtitle && <p className="text-xs text-white/80 leading-snug line-clamp-2 mt-0.5">{subtitle}</p>}
          </div>
        </div>
      </div>
    </div>
  )
}
