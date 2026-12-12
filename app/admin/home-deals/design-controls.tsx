"use client"

import type { ReactNode } from "react"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import {
  createDefaultHomePromoSectionDesign,
  createDefaultHomePromoTileDesign,
  type HomePromoSectionDesign,
  type HomePromoTextStyle,
  type HomePromoTileDesign,
} from "@/lib/home-promo-grids"

type Option<T extends string> = { value: T; label: string }

function fieldLabel(text: string) {
  return <Label className="text-xs font-semibold text-slate-700">{text}</Label>
}

function NumberInput({
  label,
  value,
  onChange,
  min = 0,
  max = 100,
  step = 1,
}: {
  label: string
  value: number
  onChange: (value: number) => void
  min?: number
  max?: number
  step?: number
}) {
  return (
    <div className="space-y-1.5">
      {fieldLabel(label)}
      <Input
        type="number"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(event.target.value === "" ? min : Number(event.target.value))}
        className="rounded-xl"
      />
    </div>
  )
}

function ColorInput({
  label,
  value,
  onChange,
  allowTransparent = false,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  allowTransparent?: boolean
}) {
  const swatch = /^#[0-9a-f]{6}$/i.test(value) ? value : "#000000"
  return (
    <div className="space-y-1.5">
      {fieldLabel(label)}
      <div className="flex items-center gap-2">
        <input
          type="color"
          value={swatch}
          onChange={(event) => onChange(event.target.value)}
          className="h-10 w-12 shrink-0 cursor-pointer rounded-lg border border-slate-200 bg-white p-1"
          aria-label={`${label} color`}
        />
        <Input
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="rounded-xl font-mono text-xs"
        />
        {allowTransparent && (
          <button
            type="button"
            onClick={() => onChange("transparent")}
            className="shrink-0 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
          >
            Clear
          </button>
        )}
      </div>
    </div>
  )
}

function SelectInput<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: readonly Option<T>[]
  onChange: (value: T) => void
}) {
  return (
    <div className="space-y-1.5">
      {fieldLabel(label)}
      <select
        value={value}
        onChange={(event) => onChange(event.target.value as T)}
        className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800 outline-none focus:border-slate-300"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  )
}

function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: readonly Option<T>[]
  onChange: (value: T) => void
}) {
  return (
    <div className="space-y-1.5">
      {fieldLabel(label)}
      <div className="flex flex-wrap gap-1.5">
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            onClick={() => onChange(option.value)}
            className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold capitalize transition-colors ${
              value === option.value
                ? "border-slate-900 bg-slate-900 text-white"
                : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  )
}

function ToggleRow({
  label,
  checked,
  onChange,
}: {
  label: string
  checked: boolean
  onChange: (checked: boolean) => void
}) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white px-3 py-2.5">
      <span className="text-xs font-semibold text-slate-700">{label}</span>
      <Switch checked={checked} onCheckedChange={onChange} />
    </div>
  )
}

const ALIGN_OPTIONS = [
  { value: "left", label: "Left" },
  { value: "center", label: "Center" },
  { value: "right", label: "Right" },
] as const

const FONT_OPTIONS = [
  { value: "sans", label: "Sans" },
  { value: "serif", label: "Serif" },
  { value: "display", label: "Display" },
] as const

const POSITION_OPTIONS = [
  { value: "top", label: "Top" },
  { value: "center", label: "Center" },
  { value: "bottom", label: "Bottom" },
] as const

const BADGE_POSITION_OPTIONS = [
  { value: "above-title", label: "Above title" },
  { value: "top-left", label: "Top left" },
  { value: "top-right", label: "Top right" },
  { value: "bottom-left", label: "Bottom left" },
  { value: "bottom-right", label: "Bottom right" },
] as const

function TextStyleFields({
  label,
  value,
  onChange,
  extra,
  maxLines,
}: {
  label: string
  value: HomePromoTextStyle
  onChange: (value: HomePromoTextStyle) => void
  extra?: ReactNode
  maxLines?: { value: number; onChange: (value: number) => void }
}) {
  function patch(patchValue: Partial<HomePromoTextStyle>) {
    onChange({ ...value, ...patchValue })
  }

  return (
    <details className="rounded-xl border border-slate-200 bg-white">
      <summary className="cursor-pointer px-3 py-2.5 text-xs font-bold text-slate-800">
        {label} style
      </summary>
      <div className="space-y-3 border-t border-slate-100 p-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <ToggleRow label="Visible" checked={value.visible} onChange={(visible) => patch({ visible })} />
          <ToggleRow label="Uppercase" checked={value.uppercase} onChange={(uppercase) => patch({ uppercase })} />
        </div>
        {extra}
        <div className="grid gap-3 sm:grid-cols-2">
          <SelectInput label="Font" value={value.font} options={FONT_OPTIONS} onChange={(font) => patch({ font })} />
          <ColorInput label="Color" value={value.color} onChange={(color) => patch({ color })} />
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <NumberInput label="Mobile size" value={value.sizeMobile} min={8} max={120} onChange={(sizeMobile) => patch({ sizeMobile })} />
          <NumberInput label="Tablet size" value={value.sizeTablet} min={8} max={120} onChange={(sizeTablet) => patch({ sizeTablet })} />
          <NumberInput label="Desktop size" value={value.sizeDesktop} min={8} max={120} onChange={(sizeDesktop) => patch({ sizeDesktop })} />
        </div>
        <div className="grid gap-3 sm:grid-cols-4">
          <NumberInput label="Weight" value={value.weight} min={100} max={900} step={100} onChange={(weight) => patch({ weight })} />
          <NumberInput label="Tracking (em)" value={value.tracking} min={-0.2} max={1} step={0.01} onChange={(tracking) => patch({ tracking })} />
          <NumberInput label="Line height" value={value.lineHeight} min={0.8} max={2.5} step={0.05} onChange={(lineHeight) => patch({ lineHeight })} />
          <NumberInput label="Opacity (%)" value={value.opacity} min={0} max={100} onChange={(opacity) => patch({ opacity })} />
        </div>
        {maxLines && (
          <NumberInput
            label="Max lines"
            value={maxLines.value}
            min={1}
            max={3}
            onChange={maxLines.onChange}
          />
        )}
      </div>
    </details>
  )
}

export function SectionDesignFields({
  value,
  onChange,
}: {
  value: HomePromoSectionDesign
  onChange: (value: HomePromoSectionDesign) => void
}) {
  function patch(patchValue: Partial<HomePromoSectionDesign>) {
    onChange({ ...value, ...patchValue })
  }

  return (
    <div className="space-y-4 rounded-2xl border border-slate-200 bg-slate-50/50 p-4 md:p-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900">Section design</h3>
          <p className="text-xs text-slate-500">Header placement, typography and grid layout.</p>
        </div>
        <button
          type="button"
          onClick={() => onChange(createDefaultHomePromoSectionDesign())}
          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
        >
          Reset
        </button>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <Segmented label="Header alignment" value={value.headerAlign} options={ALIGN_OPTIONS} onChange={(headerAlign) => patch({ headerAlign })} />
        <ColorInput label="Background" value={value.background} allowTransparent onChange={(background) => patch({ background })} />
        <NumberInput label="Max width (0 = full)" value={value.maxWidth} min={0} max={1920} step={10} onChange={(maxWidth) => patch({ maxWidth })} />
        <div className="grid gap-3 sm:grid-cols-2">
          <NumberInput label="Padding top" value={value.paddingTop} min={0} max={200} onChange={(paddingTop) => patch({ paddingTop })} />
          <NumberInput label="Padding bottom" value={value.paddingBottom} min={0} max={200} onChange={(paddingBottom) => patch({ paddingBottom })} />
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <NumberInput label="Mobile columns" value={value.columnsMobile} min={1} max={4} onChange={(columnsMobile) => patch({ columnsMobile })} />
        <NumberInput label="Tablet columns" value={value.columnsTablet} min={1} max={6} onChange={(columnsTablet) => patch({ columnsTablet })} />
        <NumberInput label="Desktop columns" value={value.columnsDesktop} min={1} max={6} onChange={(columnsDesktop) => patch({ columnsDesktop })} />
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <NumberInput label="Mobile gap" value={value.gapMobile} min={0} max={64} onChange={(gapMobile) => patch({ gapMobile })} />
        <NumberInput label="Tablet gap" value={value.gapTablet} min={0} max={64} onChange={(gapTablet) => patch({ gapTablet })} />
        <NumberInput label="Desktop gap" value={value.gapDesktop} min={0} max={64} onChange={(gapDesktop) => patch({ gapDesktop })} />
      </div>

      <TextStyleFields label="Eyebrow" value={value.eyebrow} onChange={(eyebrow) => patch({ eyebrow })} />
      <TextStyleFields label="Title" value={value.title} onChange={(title) => patch({ title: { ...value.title, ...title } })} />
      <TextStyleFields label="Subtitle" value={value.subtitle} onChange={(subtitle) => patch({ subtitle: { ...value.subtitle, ...subtitle } })} />
      <TextStyleFields
        label="CTA link"
        value={value.cta}
        onChange={(cta) => patch({ cta: { ...value.cta, ...cta } })}
        extra={
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              {fieldLabel("CTA label")}
              <Input
                value={value.cta.label}
                onChange={(event) => patch({ cta: { ...value.cta, label: event.target.value } })}
                className="rounded-xl"
              />
            </div>
            <div className="space-y-1.5">
              {fieldLabel("CTA link")}
              <Input
                value={value.cta.href}
                onChange={(event) => patch({ cta: { ...value.cta, href: event.target.value } })}
                className="rounded-xl"
              />
            </div>
          </div>
        }
      />
    </div>
  )
}

const ASPECT_OPTIONS = [
  { value: "4/5", label: "4:5 portrait" },
  { value: "1/1", label: "1:1 square" },
  { value: "3/4", label: "3:4 portrait" },
  { value: "16/9", label: "16:9 wide" },
] as const

const FIT_OPTIONS = [
  { value: "cover", label: "Cover" },
  { value: "contain", label: "Contain" },
] as const

export function TileDesignFields({
  value,
  onChange,
}: {
  value: HomePromoTileDesign
  onChange: (value: HomePromoTileDesign) => void
}) {
  function patch(patchValue: Partial<HomePromoTileDesign>) {
    onChange({ ...value, ...patchValue })
  }

  return (
    <div className="space-y-4 rounded-2xl border border-slate-200 bg-slate-50/50 p-4 md:p-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900">Tile design</h3>
          <p className="text-xs text-slate-500">Card shape, overlay and text styling.</p>
        </div>
        <button
          type="button"
          onClick={() => onChange(createDefaultHomePromoTileDesign())}
          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
        >
          Reset
        </button>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <SelectInput label="Aspect ratio" value={value.aspect} options={ASPECT_OPTIONS} onChange={(aspect) => patch({ aspect })} />
        <SelectInput label="Image fit" value={value.imageFit} options={FIT_OPTIONS} onChange={(imageFit) => patch({ imageFit })} />
        <NumberInput label="Corner radius" value={value.radius} min={0} max={48} onChange={(radius) => patch({ radius })} />
        <NumberInput label="Overlay strength (%)" value={value.overlayStrength} min={0} max={100} onChange={(overlayStrength) => patch({ overlayStrength })} />
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <ToggleRow label="Hover zoom" checked={value.hoverZoom} onChange={(hoverZoom) => patch({ hoverZoom })} />
        <ToggleRow label="Dark overlay" checked={value.overlay} onChange={(overlay) => patch({ overlay })} />
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <ColorInput label="Overlay color" value={value.overlayColor} onChange={(overlayColor) => patch({ overlayColor })} />
        <div className="grid gap-3 sm:grid-cols-2">
          <NumberInput label="Mobile padding" value={value.paddingMobile} min={0} max={48} onChange={(paddingMobile) => patch({ paddingMobile })} />
          <NumberInput label="Desktop padding" value={value.paddingDesktop} min={0} max={64} onChange={(paddingDesktop) => patch({ paddingDesktop })} />
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <Segmented label="Content position" value={value.contentPosition} options={POSITION_OPTIONS} onChange={(contentPosition) => patch({ contentPosition })} />
        <Segmented label="Content alignment" value={value.contentAlign} options={ALIGN_OPTIONS} onChange={(contentAlign) => patch({ contentAlign })} />
      </div>

      <TextStyleFields
        label="Badge"
        value={value.badge}
        onChange={(badge) => patch({ badge: { ...value.badge, ...badge } })}
        extra={
          <div className="grid gap-3 sm:grid-cols-3">
            <SelectInput
              label="Badge position"
              value={value.badge.position}
              options={BADGE_POSITION_OPTIONS}
              onChange={(position) => patch({ badge: { ...value.badge, position } })}
            />
            <ColorInput
              label="Badge background"
              value={value.badge.background}
              onChange={(background) => patch({ badge: { ...value.badge, background } })}
            />
            <NumberInput
              label="Badge radius"
              value={value.badge.radius}
              min={0}
              max={999}
              onChange={(radius) => patch({ badge: { ...value.badge, radius } })}
            />
          </div>
        }
      />
      <TextStyleFields
        label="Title"
        value={value.title}
        onChange={(title) => patch({ title: { ...value.title, ...title } })}
        maxLines={{ value: value.title.maxLines, onChange: (maxLines) => patch({ title: { ...value.title, maxLines } }) }}
      />
      <TextStyleFields
        label="Subtitle"
        value={value.subtitle}
        onChange={(subtitle) => patch({ subtitle: { ...value.subtitle, ...subtitle } })}
        maxLines={{ value: value.subtitle.maxLines, onChange: (maxLines) => patch({ subtitle: { ...value.subtitle, maxLines } }) }}
      />
    </div>
  )
}
