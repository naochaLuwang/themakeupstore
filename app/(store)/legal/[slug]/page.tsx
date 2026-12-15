import Link from "next/link"
import { createClient } from "@/utils/supabase/server"
import { notFound } from "next/navigation"
import { STORE_IDENTITY } from "@/lib/site-agent-metadata"

function LegalComplianceAddendum({ slug }: { slug: string }) {
    if (slug === "privacy_policy") {
        return (
            <section className="mt-12 rounded-2xl border border-slate-200 bg-slate-50/70 p-6 space-y-4 text-sm text-slate-600">
                <h2 className="text-base font-black tracking-tight text-slate-900 uppercase">
                    DPDP Act 2023 &amp; Data Protection Disclosures
                </h2>
                <ul className="list-disc pl-5 space-y-1.5">
                    <li>
                        <strong>Payment Security:</strong> Card, UPI, and NetBanking credentials are processed directly by
                        PCI-DSS compliant payment partners (Razorpay). We do not store raw card numbers or UPI PINs on
                        our servers.
                    </li>
                    <li>
                        <strong>Your Rights:</strong> You may review, update, or permanently delete your account data
                        anytime from{" "}
                        <Link href="/profile/settings" className="font-semibold text-pink-700 underline">
                            Account Settings
                        </Link>
                        . Certain statutory invoice and tax records are retained strictly as required by Indian law.
                    </li>
                    <li>
                        <strong>Data Protection &amp; Grievance Officer:</strong> Write to{" "}
                        <a href={`mailto:${STORE_IDENTITY.email}`} className="font-semibold text-pink-700 underline">
                            {STORE_IDENTITY.email}
                        </a>{" "}
                        or call{" "}
                        <a href={STORE_IDENTITY.telephoneHref} className="font-semibold text-slate-800 underline">
                            {STORE_IDENTITY.telephone}
                        </a>{" "}
                        ({STORE_IDENTITY.openingHoursHuman}). All privacy grievances are acknowledged within 48 hours and
                        resolved within 30 days.
                    </li>
                </ul>
            </section>
        )
    }

    if (slug === "terms_and_conditions") {
        return (
            <section className="mt-12 rounded-2xl border border-slate-200 bg-slate-50/70 p-6 space-y-3 text-sm text-slate-600">
                <h2 className="text-base font-black tracking-tight text-slate-900 uppercase">
                    M Wallet, Gift Cards &amp; Rewards
                </h2>
                <p>
                    Use of <strong>M Wallet (M Cash)</strong>, Store Gift Cards, and <strong>M Beauty Rewards</strong> is
                    governed by our{" "}
                    <Link href="/legal/wallet-terms" className="font-semibold text-pink-700 underline">
                        M Wallet &amp; Gift Card Terms
                    </Link>{" "}
                    and{" "}
                    <Link href="/legal/rewards-terms" className="font-semibold text-pink-700 underline">
                        M Beauty Rewards Terms
                    </Link>
                    . All disputes are subject to the exclusive jurisdiction of courts in Imphal East, Manipur, India.
                </p>
            </section>
        )
    }

    if (slug === "return_policy") {
        return (
            <section className="mt-12 rounded-2xl border border-slate-200 bg-slate-50/70 p-6 space-y-3 text-sm text-slate-600">
                <h2 className="text-base font-black tracking-tight text-slate-900 uppercase">
                    Instant M Wallet &amp; Original Payment Refunds
                </h2>
                <p>
                    Eligible approved returns can be refunded <strong>instantly into M Wallet (M Cash)</strong> or
                    processed back to your original UPI / Card / Bank payment method within{" "}
                    <strong>3–7 business days</strong>. See full{" "}
                    <Link href="/legal/wallet-terms" className="font-semibold text-pink-700 underline">
                        M Wallet Terms
                    </Link>
                    .
                </p>
            </section>
        )
    }

    return null
}

export default async function PublicLegalPage({ params }: { params: Promise<{ slug: string }> }) {
    const { slug } = await params
    const supabase = await createClient()

    let data: { content?: string | null } | null = null
    try {
        const { data: result } = await supabase
            .from("site_settings")
            .select("*")
            .eq("key", slug)
            .single()
        data = result
    } catch {
        notFound()
    }
    if (!data) notFound()

    return (
        <main className="min-h-screen bg-white py-20 px-4">
            <article className="container mx-auto max-w-2xl">
                <header className="mb-12 text-center">
                    <span className="font-daciana text-primary tracking-[0.4em] uppercase text-[10px] mb-4 block">
                        THE MAKEUP STORE LEGAL
                    </span>
                    <h1 className="text-3xl md:text-5xl font-black tracking-tighter text-slate-900 uppercase">
                        {slug.replace(/_/g, ' ')}
                    </h1>
                </header>

                {/* Content area with pre-wrap to preserve line breaks from admin textarea */}
                <div className="prose prose-slate max-w-none">
                    <p className="whitespace-pre-wrap text-slate-600 leading-relaxed text-sm md:text-base">
                        {data.content}
                    </p>
                </div>

                <LegalComplianceAddendum slug={slug} />
            </article>
        </main>
    )
}
