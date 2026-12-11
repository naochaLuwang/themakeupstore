"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { ArrowDown, ArrowUp, Loader2, Plus, Save, Sparkles, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { saveRewardWheelConfiguration } from "@/app/actions/reward-wheel"
import {
  formatWheelReward,
  getSliceChance,
  type RewardWheelAuditRow,
  type RewardWheelConfig,
  type RewardWheelRewardType,
  type RewardWheelSlice,
} from "@/lib/reward-wheel"
import { wheelLabelPlacement, wheelSegmentPath, wheelTextColor } from "@/lib/reward-wheel-svg"

const COLORS = ["#FC2779", "#3B2432", "#F4A7C3", "#6D3B56", "#E9C46A", "#C25585", "#2D1423", "#E9D8E1", "#A78BFA", "#FDA4AF", "#FDE68A", "#99F6E4"]
const inputClass = "h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium text-slate-900 outline-none transition-colors focus:border-rose-300"
const labelClass = "mb-1.5 block text-xs font-semibold text-slate-700"

function newSlice(position: number): RewardWheelSlice {
  return {
    id: crypto.randomUUID(),
    position,
    label: "New reward",
    reward_type: "coins",
    reward_value: 10,
    min_order_amount: 0,
    expiry_days: 30,
    weight: 1,
    color: COLORS[position % COLORS.length],
    is_active: true,
  }
}

function auditDate(value: string) {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value))
}

export function RewardWheelAdminClient({
  initialConfig,
  initialSlices,
  audit,
}: {
  initialConfig: RewardWheelConfig
  initialSlices: RewardWheelSlice[]
  audit: RewardWheelAuditRow[]
}) {
  const router = useRouter()
  const [config, setConfig] = useState(initialConfig)
  const [slices, setSlices] = useState(initialSlices)
  const [saving, setSaving] = useState(false)
  const activeSlices = slices.filter((slice) => slice.is_active)

  function updateSlice(index: number, patch: Partial<RewardWheelSlice>) {
    setSlices((current) => current.map((slice, itemIndex) => itemIndex === index ? { ...slice, ...patch } : slice))
  }

  function moveSlice(index: number, direction: -1 | 1) {
    setSlices((current) => {
      const target = index + direction
      if (target < 0 || target >= current.length) return current
      const next = [...current]
      const [moved] = next.splice(index, 1)
      next.splice(target, 0, moved)
      return next.map((slice, position) => ({ ...slice, position }))
    })
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setSaving(true)
    try {
      const result = await saveRewardWheelConfiguration({
        config,
        slices: slices.map((slice, position) => ({ ...slice, position })),
      })
      if (!result.success) {
        toast.error(result.message)
        return
      }
      toast.success("Glow Wheel saved")
      router.refresh()
    } catch {
      toast.error("Unable to save the Glow Wheel. Refresh and try again.")
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <form onSubmit={submit} className="space-y-6">
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
          <section className="rounded-2xl border bg-white p-6 shadow-sm md:p-8">
            <h2 className="text-lg font-bold text-slate-900">Campaign Settings</h2>
            <p className="mt-0.5 text-sm text-slate-500">Control monthly access and which fulfilled orders earn a spin.</p>
            <div className="mt-6 space-y-5">
              <label className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50/50 p-4">
                <span>
                  <span className="block text-sm font-semibold text-slate-900">Glow Wheel enabled</span>
                  <span className="mt-0.5 block text-xs text-slate-500">Allow eligible customers to claim and spin.</span>
                </span>
                <input
                  type="checkbox"
                  checked={config.is_enabled}
                  onChange={(event) => setConfig((current) => ({ ...current, is_enabled: event.target.checked }))}
                  className="h-5 w-5 rounded border-slate-300 accent-[#fc2779]"
                />
              </label>
              <div className="grid gap-4 md:grid-cols-2">
                <div>
                  <label htmlFor="monthly-free-spins" className={labelClass}>Monthly free spins</label>
                  <select
                    id="monthly-free-spins"
                    value={config.monthly_free_spins}
                    onChange={(event) => setConfig((current) => ({ ...current, monthly_free_spins: Number(event.target.value) }))}
                    className={inputClass}
                  >
                    <option value={1}>1 per IST calendar month</option>
                    <option value={0}>Disabled</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="order-spin-minimum" className={labelClass}>Fulfilled order minimum (₹)</label>
                  <input
                    id="order-spin-minimum"
                    type="number"
                    min="0"
                    step="1"
                    value={config.order_spin_min_amount}
                    onChange={(event) => setConfig((current) => ({ ...current, order_spin_min_amount: Number(event.target.value) }))}
                    className={inputClass}
                  />
                </div>
              </div>
              <p className="text-xs leading-relaxed text-slate-500">Each delivered or picked-up order at or above this total unlocks one spin, once. Set ₹0 to qualify every fulfilled order.</p>
            </div>
          </section>

          <section className="rounded-2xl border bg-white p-6 shadow-sm">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[#fc2779]" />
              <h2 className="text-sm font-bold text-slate-900">Live wheel preview</h2>
            </div>
            <div className="mx-auto mt-5 max-w-[240px] rounded-full border-4 border-[#2D1423] bg-[#2D1423] shadow-lg">
              {activeSlices.length > 0 ? (
                <svg viewBox="0 0 200 200" className="block h-auto w-full rounded-full" role="img" aria-label="Current active Glow Wheel slices">
                  {activeSlices.map((slice, index) => {
                    const label = wheelLabelPlacement(index, activeSlices.length)
                    return (
                      <g key={slice.id}>
                        <path d={wheelSegmentPath(index, activeSlices.length)} fill={slice.color} stroke="#FFFFFF" strokeWidth="0.8" />
                        <text
                          x={label.x}
                          y={label.y}
                          transform={`rotate(${label.rotation} ${label.x} ${label.y})`}
                          textAnchor="middle"
                          dominantBaseline="middle"
                          fill={wheelTextColor(slice.color)}
                          fontSize={activeSlices.length > 8 ? "5.5" : "6.5"}
                          fontWeight="800"
                        >
                          {slice.label.length > 22 ? `${slice.label.slice(0, 21)}…` : slice.label}
                        </text>
                      </g>
                    )
                  })}
                  <circle cx="100" cy="100" r="17" fill="#2D1423" stroke="#FFFFFF" strokeWidth="2" />
                  <text x="100" y="101" textAnchor="middle" dominantBaseline="middle" fill="#FC77A9" fontFamily="serif" fontSize="18" fontWeight="900">M</text>
                </svg>
              ) : (
                <div className="flex aspect-square items-center justify-center rounded-full bg-slate-50 p-8 text-center text-xs text-slate-500">Activate at least two slices.</div>
              )}
            </div>
            <p className="mt-4 text-center text-xs text-slate-500">Only active slices participate. Changes apply to future spins.</p>
          </section>
        </div>

        <section className="rounded-2xl border bg-white p-6 shadow-sm md:p-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-slate-900">Wheel Slices</h2>
              <p className="mt-0.5 text-sm text-slate-500">2–12 slices, ordered clockwise from the pointer.</p>
            </div>
            <button
              type="button"
              onClick={() => setSlices((current) => [...current, newSlice(current.length)])}
              disabled={slices.length >= 12}
              className="inline-flex h-9 items-center gap-2 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              <Plus className="h-4 w-4" /> Add Slice
            </button>
          </div>

          <div className="mt-6 space-y-4">
            {slices.map((slice, index) => (
              <article key={slice.id} className="rounded-2xl border border-slate-200 bg-slate-50/40 p-4 md:p-5" data-wheel-admin-slice={slice.id}>
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <span className="h-4 w-4 rounded-full border border-slate-200" style={{ backgroundColor: slice.color }} />
                    <span className="text-sm font-bold text-slate-900">Slice {index + 1}</span>
                    <span className="rounded-full bg-white px-2.5 py-1 text-[10px] font-bold text-slate-600" data-wheel-slice-chance>
                      {getSliceChance(slice, slices).toFixed(1)}% Chance
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <label className="mr-2 inline-flex items-center gap-2 text-xs font-semibold text-slate-600">
                      <input type="checkbox" checked={slice.is_active} onChange={(event) => updateSlice(index, { is_active: event.target.checked })} className="h-4 w-4 accent-[#fc2779]" />
                      Active
                    </label>
                    <button type="button" aria-label={`Move slice ${index + 1} up`} onClick={() => moveSlice(index, -1)} disabled={index === 0} className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-white disabled:opacity-30"><ArrowUp className="h-4 w-4" /></button>
                    <button type="button" aria-label={`Move slice ${index + 1} down`} onClick={() => moveSlice(index, 1)} disabled={index === slices.length - 1} className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-white disabled:opacity-30"><ArrowDown className="h-4 w-4" /></button>
                    <button
                      type="button"
                      aria-label={`Remove slice ${index + 1}`}
                      onClick={() => setSlices((current) => current.filter((_, itemIndex) => itemIndex !== index).map((item, position) => ({ ...item, position })))}
                      disabled={slices.length <= 2}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-rose-100 text-rose-600 hover:bg-rose-50 disabled:opacity-30"
                    ><Trash2 className="h-4 w-4" /></button>
                  </div>
                </div>

                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                  <div className="md:col-span-2">
                    <label className={labelClass} htmlFor={`slice-label-${slice.id}`}>Label</label>
                    <input id={`slice-label-${slice.id}`} maxLength={40} value={slice.label} onChange={(event) => updateSlice(index, { label: event.target.value })} className={inputClass} />
                  </div>
                  <div>
                    <label className={labelClass} htmlFor={`slice-type-${slice.id}`}>Reward type</label>
                    <select
                      id={`slice-type-${slice.id}`}
                      value={slice.reward_type}
                      onChange={(event) => {
                        const rewardType = event.target.value as RewardWheelRewardType
                        updateSlice(index, {
                          reward_type: rewardType,
                          reward_value: rewardType === "none" ? 0 : slice.reward_value || (rewardType === "coins" ? 10 : rewardType === "promo_fixed" ? 50 : 5),
                        })
                      }}
                      className={inputClass}
                    >
                      <option value="coins">M Coins</option>
                      <option value="promo_fixed">Fixed promo (₹)</option>
                      <option value="promo_percent">Percentage promo (%)</option>
                      <option value="none">No reward</option>
                    </select>
                  </div>
                  <div>
                    <label className={labelClass} htmlFor={`slice-value-${slice.id}`}>Reward value</label>
                    <input id={`slice-value-${slice.id}`} type="number" min="0" step={slice.reward_type === "coins" ? "1" : "0.01"} disabled={slice.reward_type === "none"} value={slice.reward_value} onChange={(event) => updateSlice(index, { reward_value: Number(event.target.value) })} className={`${inputClass} disabled:bg-slate-100 disabled:text-slate-400`} />
                  </div>
                  <div>
                    <label className={labelClass} htmlFor={`slice-minimum-${slice.id}`}>Promo minimum order (₹)</label>
                    <input id={`slice-minimum-${slice.id}`} type="number" min="0" step="1" value={slice.min_order_amount} onChange={(event) => updateSlice(index, { min_order_amount: Number(event.target.value) })} className={inputClass} />
                  </div>
                  <div>
                    <label className={labelClass} htmlFor={`slice-expiry-${slice.id}`}>Promo expiry (days)</label>
                    <input id={`slice-expiry-${slice.id}`} type="number" min="1" max="365" step="1" value={slice.expiry_days} onChange={(event) => updateSlice(index, { expiry_days: Number(event.target.value) })} className={inputClass} />
                  </div>
                  <div>
                    <label className={labelClass} htmlFor={`slice-weight-${slice.id}`}>Weight</label>
                    <input id={`slice-weight-${slice.id}`} type="number" min="0.000001" step="any" value={slice.weight} onChange={(event) => updateSlice(index, { weight: Number(event.target.value) })} className={inputClass} />
                  </div>
                  <div>
                    <label className={labelClass} htmlFor={`slice-color-${slice.id}`}>Slice color</label>
                    <div className="flex gap-2">
                      <input id={`slice-color-${slice.id}`} type="color" value={slice.color} onChange={(event) => updateSlice(index, { color: event.target.value.toUpperCase() })} className="h-10 w-12 cursor-pointer rounded-xl border border-slate-200 bg-white p-1" />
                      <input aria-label={`Slice ${index + 1} hex color`} maxLength={7} value={slice.color} onChange={(event) => updateSlice(index, { color: event.target.value })} className={inputClass} />
                    </div>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>

        <div className="flex justify-end">
          <button type="submit" disabled={saving} className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-slate-900 px-6 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50">
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Save Glow Wheel
          </button>
        </div>
      </form>

      <section className="overflow-hidden rounded-2xl border bg-white shadow-sm">
        <div className="border-b border-slate-100 px-6 py-5">
          <h2 className="text-lg font-bold text-slate-900">Recent Customer Spins</h2>
          <p className="mt-0.5 text-sm text-slate-500">Latest 50 claims and promo redemption status.</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[960px] text-left">
            <thead className="bg-slate-50/70 text-[11px] font-bold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-6 py-3">Date (IST)</th>
                <th className="px-6 py-3">Customer</th>
                <th className="px-6 py-3">Claim</th>
                <th className="px-6 py-3">Slice</th>
                <th className="px-6 py-3">Reward</th>
                <th className="px-6 py-3">Promo / Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {audit.map((row) => (
                <tr key={row.id} className="text-sm text-slate-600">
                  <td className="px-6 py-4 whitespace-nowrap text-xs">{auditDate(row.created_at)}</td>
                  <td className="px-6 py-4">
                    <p className="font-semibold text-slate-900">{row.customer_name}</p>
                    <p className="mt-0.5 font-mono text-[10px] text-slate-400">{row.user_id.slice(0, 8)}</p>
                  </td>
                  <td className="px-6 py-4 text-xs">
                    {row.claim_source === "monthly" ? `Monthly · ${row.claim_period}` : row.claim_source === "admin_test" ? `Admin test · ${row.claim_period}` : `Order · ${row.order_id?.slice(0, 8) || "Deleted"}`}
                  </td>
                  <td className="px-6 py-4 font-medium text-slate-800">{row.slice_label}</td>
                  <td className="px-6 py-4 text-xs">{formatWheelReward(row.reward_type, row.reward_value)}</td>
                  <td className="px-6 py-4">
                    {row.promo_code && <p className="font-mono text-xs font-bold text-slate-800">{row.promo_code}</p>}
                    <p className={`mt-1 text-[10px] font-bold uppercase tracking-wide ${row.promo_used ? "text-emerald-600" : "text-slate-400"}`}>
                      {row.promo_used ? "Redeemed" : row.promo_code ? row.promo_expires_at && new Date(row.promo_expires_at) <= new Date() ? "Expired" : "Unused" : row.reward_type === "coins" ? "Credited" : "Recorded"}
                    </p>
                  </td>
                </tr>
              ))}
              {audit.length === 0 && (
                <tr><td colSpan={6} className="px-6 py-12 text-center text-sm text-slate-400">No customer spins yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </>
  )
}
