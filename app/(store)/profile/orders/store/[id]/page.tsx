import Link from "next/link"
import { notFound, redirect } from "next/navigation"
import { ChevronLeft, ShoppingBag, Store } from "lucide-react"
import { createClient } from "@/utils/supabase/server"
import { PrintInvoiceButton } from "@/components/store/print-invoice-button"

export const dynamic = "force-dynamic"

function fmtInr(value: number | string) {
  const n = Number(value || 0)
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: n % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(n)
}

function fmtDateTime(iso: string) {
  return new Date(iso).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
}

export default async function StorePurchaseInvoicePage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) redirect(`/login?next=/profile/orders/store/${id}`)

  const [{ data: sale }, { data: profile }] = await Promise.all([
    supabase
      .from("pos_store_purchases")
      .select(
        "id, sale_no, location_name, status, grand_total, paid_total, due_total, returned_total, discount_total, bill_discount_amount, extra_charge_amount, extra_charge_label, gst_total, coins_earned, tenders, items, purchased_at",
      )
      .eq("id", id)
      .eq("user_id", user.id)
      .maybeSingle(),
    supabase
      .from("profiles")
      .select("full_name, phone")
      .eq("id", user.id)
      .maybeSingle(),
  ])

  if (!sale) notFound()

  const rawItems = (Array.isArray(sale.items) ? sale.items : []) as Array<{
    sku?: string | null
    barcode?: string | null
    product_name: string
    variant_name?: string | null
    qty: number
    unit_price: number
    discount_amount?: number
    line_total: number
  }>

  const barcodes = [
    ...new Set(
      rawItems
        .map((i) => (typeof i.barcode === "string" ? i.barcode.trim() : ""))
        .filter(Boolean),
    ),
  ]
  const skus = [
    ...new Set(
      rawItems
        .map((i) => (typeof i.sku === "string" ? i.sku.trim() : ""))
        .filter(Boolean),
    ),
  ]

  const [byBarcode, bySku] = await Promise.all([
    barcodes.length > 0
      ? supabase
          .from("product_variants")
          .select("barcode, products(thumbnail_url, slug)")
          .in("barcode", barcodes)
      : Promise.resolve({ data: null }),
    skus.length > 0
      ? supabase
          .from("product_variants")
          .select("sku, products(thumbnail_url, slug)")
          .in("sku", skus)
      : Promise.resolve({ data: null }),
  ])

  const barcodeMeta = new Map<string, { thumb: string | null; slug: string | null }>()
  for (const row of (byBarcode.data || []) as Array<any>) {
    const prod = Array.isArray(row.products) ? row.products[0] : row.products
    if (row.barcode) {
      barcodeMeta.set(String(row.barcode).trim(), {
        thumb: prod?.thumbnail_url ?? null,
        slug: prod?.slug ?? null,
      })
    }
  }
  const skuMeta = new Map<string, { thumb: string | null; slug: string | null }>()
  for (const row of (bySku.data || []) as Array<any>) {
    const prod = Array.isArray(row.products) ? row.products[0] : row.products
    if (row.sku) {
      skuMeta.set(String(row.sku).trim().toUpperCase(), {
        thumb: prod?.thumbnail_url ?? null,
        slug: prod?.slug ?? null,
      })
    }
  }

  const items = rawItems.map((item) => {
    const bKey = typeof item.barcode === "string" ? item.barcode.trim() : ""
    const sKey = typeof item.sku === "string" ? item.sku.trim().toUpperCase() : ""
    const meta = (bKey ? barcodeMeta.get(bKey) : undefined) ?? (sKey ? skuMeta.get(sKey) : undefined)
    const inferredDisc = Math.max(
      0,
      Number(item.unit_price || 0) * Number(item.qty || 0) - Number(item.line_total || 0),
    )
    const effectiveDisc =
      Number(item.discount_amount || 0) > 0 ? Number(item.discount_amount) : inferredDisc
    return {
      ...item,
      discount_amount: effectiveDisc,
      image_url: meta?.thumb ?? null,
      slug: meta?.slug ?? null,
    }
  })

  const grossSubtotal = items.reduce(
    (sum, item) => sum + Number(item.unit_price || 0) * Number(item.qty || 0),
    0,
  )
  const billDiscount = Number(sale.bill_discount_amount || 0)
  const extraCharge = Number(sale.extra_charge_amount || 0)
  const inferredTotalDiscount = Math.max(
    0,
    grossSubtotal + extraCharge - Number(sale.grand_total || 0),
  )
  const discountTotal =
    Number(sale.discount_total || 0) > 0
      ? Number(sale.discount_total)
      : inferredTotalDiscount
  const gstTotal = Number(sale.gst_total || 0)
  const coinsEarned = Number(sale.coins_earned || 0)

  const tenders = (Array.isArray(sale.tenders) ? sale.tenders : []) as Array<{
    method: string
    amount: number
  }>

  return (
    <div className="min-h-screen bg-[#F8F8F8] px-4 py-6 pb-20 print:bg-white print:p-0">
      <div className="mx-auto max-w-2xl space-y-4">
        <div className="flex items-center justify-between gap-3 print:hidden">
          <Link
            href="/profile/orders"
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <ChevronLeft className="h-4 w-4" />
            My Orders
          </Link>
          <PrintInvoiceButton />
        </div>

        <article className="overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-sm print:rounded-none print:border-0 print:shadow-none">
          {/* Header */}
          <header className="border-b border-slate-100 bg-[#fdfbf7] px-6 py-6 print:bg-white">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#fc2779]">
                  In-Store Invoice
                </p>
                <h1 className="mt-1 text-xl font-black tracking-tight text-slate-900">
                  THE MAKEUP STORE
                </h1>
                <p className="mt-1 inline-flex items-center gap-1.5 text-xs font-medium text-slate-600">
                  <Store className="h-3.5 w-3.5 text-[#fc2779]" />
                  {sale.location_name}
                </p>
              </div>
              <div className="text-left sm:text-right">
                <p className="font-mono text-sm font-bold text-slate-900">
                  {sale.sale_no}
                </p>
                <p className="mt-0.5 text-xs text-slate-500">
                  {fmtDateTime(sale.purchased_at)}
                </p>
                <span
                  className={`mt-2 inline-block rounded-full border px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider ${
                    sale.status === "voided"
                      ? "border-red-200 bg-red-50 text-red-600"
                      : "border-emerald-200 bg-emerald-50 text-emerald-700"
                  }`}
                >
                  {sale.status}
                </span>
              </div>
            </div>
          </header>

          {/* Customer */}
          <section className="border-b border-slate-100 px-6 py-4">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Billed To
            </p>
            <p className="mt-1 text-sm font-bold text-slate-900">
              {profile?.full_name || user.email || "Store Customer"}
            </p>
            <p className="text-xs text-slate-500">
              {[profile?.phone, user.email].filter(Boolean).join(" · ")}
            </p>
          </section>

          {/* Items */}
          <section className="px-6 py-4">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  <th className="py-2 pr-3">Item</th>
                  <th className="py-2 px-2 text-right">Qty</th>
                  <th className="py-2 px-2 text-right">Rate</th>
                  <th className="py-2 pl-2 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((item, idx) => (
                  <tr key={idx}>
                    <td className="py-3 pr-3">
                      <div className="flex items-center gap-3">
                        {item.image_url ? (
                          <img
                            src={item.image_url}
                            alt={item.product_name}
                            className="h-11 w-11 shrink-0 rounded-lg border border-slate-100 object-cover bg-slate-50"
                          />
                        ) : (
                          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-pink-50/70">
                            <ShoppingBag className="h-4 w-4 text-[#fc2779]/70" />
                          </div>
                        )}
                        <div className="min-w-0">
                          {item.slug ? (
                            <Link
                              href={`/products/${item.slug}`}
                              className="font-semibold text-slate-900 hover:text-[#fc2779] transition-colors"
                            >
                              {item.product_name}
                              {item.variant_name && item.variant_name !== item.product_name
                                ? ` (${item.variant_name})`
                                : ""}
                            </Link>
                          ) : (
                            <p className="font-semibold text-slate-900">
                              {item.product_name}
                              {item.variant_name && item.variant_name !== item.product_name
                                ? ` (${item.variant_name})`
                                : ""}
                            </p>
                          )}
                          {(item.barcode || item.sku) ? (
                            <p className="font-mono text-[10.5px] text-slate-400">
                              {item.barcode || item.sku}
                            </p>
                          ) : null}
                          {Number(item.discount_amount || 0) > 0 ? (
                            <p className="mt-0.5 text-[10.5px] font-semibold text-emerald-600">
                              Line discount −{fmtInr(item.discount_amount!)}
                            </p>
                          ) : null}
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-2 text-right font-medium text-slate-700 tabular-nums">
                      {item.qty}
                    </td>
                    <td className="py-3 px-2 text-right text-slate-600 tabular-nums">
                      {fmtInr(item.unit_price)}
                    </td>
                    <td className="py-3 pl-2 text-right font-bold text-slate-900 tabular-nums">
                      {fmtInr(item.line_total)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          {/* Totals & Payment */}
          <footer className="border-t border-slate-100 bg-slate-50/70 px-6 py-5 print:bg-white">
            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal</span>
                <span className="tabular-nums">{fmtInr(grossSubtotal)}</span>
              </div>
              {discountTotal > 0 ? (
                <div className="flex justify-between font-semibold text-emerald-600">
                  <span>
                    Total Savings
                    {billDiscount > 0 ? ` (incl. ${fmtInr(billDiscount)} bill discount)` : ""}
                  </span>
                  <span className="tabular-nums">−{fmtInr(discountTotal)}</span>
                </div>
              ) : null}
              {extraCharge > 0 ? (
                <div className="flex justify-between text-slate-600">
                  <span>{sale.extra_charge_label || "Extra Charge"}</span>
                  <span className="tabular-nums">{fmtInr(extraCharge)}</span>
                </div>
              ) : null}
              {gstTotal > 0 ? (
                <div className="flex justify-between text-slate-500">
                  <span>GST (included)</span>
                  <span className="tabular-nums">{fmtInr(gstTotal)}</span>
                </div>
              ) : null}
              <div className="flex justify-between border-t border-slate-200/70 pt-2 text-sm font-black text-slate-900">
                <span>Grand Total (incl. GST)</span>
                <span className="tabular-nums">{fmtInr(sale.grand_total)}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Paid</span>
                <span className="font-semibold tabular-nums">{fmtInr(sale.paid_total)}</span>
              </div>
              {Number(sale.due_total) > 0 ? (
                <div className="flex justify-between font-semibold text-amber-600">
                  <span>Balance Due</span>
                  <span className="tabular-nums">{fmtInr(sale.due_total)}</span>
                </div>
              ) : null}
              {Number(sale.returned_total) > 0 ? (
                <div className="flex justify-between font-semibold text-sky-600">
                  <span>Returned</span>
                  <span className="tabular-nums">−{fmtInr(sale.returned_total)}</span>
                </div>
              ) : null}
              {coinsEarned > 0 && sale.status !== "voided" ? (
                <div className="flex justify-between font-semibold text-amber-700 pt-1">
                  <span>mCoins Earned</span>
                  <span className="tabular-nums">+{coinsEarned} mCoins</span>
                </div>
              ) : null}
            </div>

            {tenders.length > 0 ? (
              <div className="mt-4 flex flex-wrap items-center gap-1.5 border-t border-slate-200/70 pt-3 text-[11px] text-slate-500">
                <span>Payment breakdown:</span>
                {tenders.map((t, idx) => (
                  <span
                    key={idx}
                    className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-semibold uppercase text-slate-700 tabular-nums"
                  >
                    {t.method} {fmtInr(t.amount)}
                  </span>
                ))}
              </div>
            ) : null}
          </footer>
        </article>
      </div>
    </div>
  )
}
