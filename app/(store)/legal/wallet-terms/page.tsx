import Link from "next/link"
import { ArrowLeft } from "lucide-react"
import { STORE_IDENTITY } from "@/lib/site-agent-metadata"

export default function WalletTermsPage() {
  return (
    <main className="min-h-screen bg-white py-16 px-4">
      <article className="container mx-auto max-w-2xl">
        <Link
          href="/wallet"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400 hover:text-slate-800 transition-colors mb-8"
        >
          <ArrowLeft className="w-4 h-4" /> Back to M Wallet
        </Link>

        <header className="mb-12">
          <span className="font-daciana text-pink-600 tracking-[0.4em] uppercase text-[10px] mb-4 block">
            THE MAKEUP STORE LEGAL
          </span>
          <h1 className="text-3xl md:text-5xl font-black tracking-tighter text-slate-900 uppercase">
            M Wallet &amp; Gift Card Terms
          </h1>
          <p className="text-xs text-slate-400 mt-4">Last updated: December 15, 2026</p>
        </header>

        <div className="prose prose-slate max-w-none text-sm leading-relaxed space-y-8 text-slate-600">
          <section>
            <h2 className="text-lg font-black tracking-tight text-slate-900 uppercase mb-3">
              1. Nature of M Wallet (Closed-Loop Store Credit)
            </h2>
            <p>
              <strong>M Wallet</strong> (denominated in <strong>M Cash (`₹`)</strong>) is a closed-loop store credit
              instrument issued by <strong>{STORE_IDENTITY.name}</strong> strictly for purchasing eligible products on{" "}
              <span className="font-medium text-slate-800">themakeupstorewangkhei.com</span> and our Wangkhei store.
              M Cash is not a bank account, deposit, or open-loop payment instrument and cannot be transferred to another
              person or withdrawn to a bank account or UPI handle.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-black tracking-tight text-slate-900 uppercase mb-3">
              2. Top-Ups, Balance Caps &amp; Gift Card Claims
            </h2>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>
                <strong>Top-Up Limits:</strong> Online M Cash loads via Razorpay must be between{" "}
                <strong>₹100 and ₹25,000</strong> per transaction.
              </li>
              <li>
                <strong>Maximum Wallet Balance:</strong> Total wallet balance from top-ups, gift card claims, and manual
                credits is capped at <strong>₹50,000</strong>.
              </li>
              <li>
                <strong>Gift Cards:</strong> Active Store Gift Cards can either be applied directly at checkout or claimed
                once into your registered M Wallet account. Once claimed to M Wallet, the gift card code is consumed and
                its balance becomes non-reversible M Cash.
              </li>
            </ul>
          </section>

          <section>
            <h2 className="text-lg font-black tracking-tight text-slate-900 uppercase mb-3">
              3. Checkout Stacking &amp; Expiry
            </h2>
            <p>
              M Cash can be used alongside valid promo codes, active gift cards, and eligible M Coins at checkout.
              Loaded M Cash, claimed gift card balances, and order-refund M Cash do not expire while your account
              remains active in good standing.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-black tracking-tight text-slate-900 uppercase mb-3">
              4. Cancellations &amp; Instant Refunds
            </h2>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>
                <strong>Cancelled Orders:</strong> Any M Cash spent on an order that is cancelled prior to dispatch is
                restored automatically to your M Wallet.
              </li>
              <li>
                <strong>Return Refunds:</strong> For eligible returns, you may select instant credit to{" "}
                <strong>M Wallet</strong> upon return approval, or request a refund to your original payment method
                (typically 3–7 business days depending on your bank/Razorpay).
              </li>
              <li>
                <strong>Misuse &amp; Chargebacks:</strong> We reserve the right to freeze or reverse fraudulent credits,
                disputed chargebacks, or abuse of promotional offers after notice and audit logging.
              </li>
            </ul>
          </section>

          <section>
            <h2 className="text-lg font-black tracking-tight text-slate-900 uppercase mb-3">
              5. Account Deletion &amp; Governing Law
            </h2>
            <p>
              Per account deletion requests under the Digital Personal Data Protection Act, 2023, permanently deleting
              your account forfeits any remaining promotional/store credit unless settled beforehand. Contact our team
              prior to deleting an account with remaining balance. These terms are governed by the laws of India with
              exclusive jurisdiction in Imphal East, Manipur.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-black tracking-tight text-slate-900 uppercase mb-3">
              6. Grievance &amp; Support Contact
            </h2>
            <p>
              {STORE_IDENTITY.name}
              <br />
              {STORE_IDENTITY.address.streetAddress}, {STORE_IDENTITY.address.addressLocality},{" "}
              {STORE_IDENTITY.address.addressRegion} {STORE_IDENTITY.address.postalCode}
              <br />
              Email:{" "}
              <a href={`mailto:${STORE_IDENTITY.email}`} className="text-pink-700 underline">
                {STORE_IDENTITY.email}
              </a>
              <br />
              Phone:{" "}
              <a href={STORE_IDENTITY.telephoneHref} className="text-pink-700 underline">
                {STORE_IDENTITY.telephone}
              </a>
            </p>
          </section>
        </div>
      </article>
    </main>
  )
}
