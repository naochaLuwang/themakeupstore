import Link from "next/link"
import { Phone, Mail, MapPin, Clock, MessageCircle, ChevronRight, ShieldCheck } from "lucide-react"
import { STORE_DIRECTIONS_URL } from "@/lib/store-info"

const CONTACT = {
    address: "Michael Plaza 1st Floor, Wangkhei Angom Leikai, Imphal",
    phone: "+91-6009098096",
    email: "themakeupstorewangkhei@gmail.com",
    hours: "Mon – Sat, 10:00 AM – 8:00 PM",
}

const contactItems = [
    {
        icon: Phone,
        label: "Phone",
        value: CONTACT.phone,
        href: `tel:${CONTACT.phone}`,
    },
    {
        icon: Mail,
        label: "Email",
        value: CONTACT.email,
        href: `mailto:${CONTACT.email}`,
    },
    {
        icon: MapPin,
        label: "Visit Us",
        value: CONTACT.address,
        href: STORE_DIRECTIONS_URL,
        external: true,
    },
    {
        icon: Clock,
        label: "Store Hours",
        value: CONTACT.hours,
        href: null,
    },
]

export default function ContactPage() {
    return (
        <div className="min-h-screen bg-white">
            <div className="max-w-lg mx-auto px-5 pt-6 pb-20">
                {/* Hero */}
                <div className="flex flex-col items-center pt-4 pb-8">
                    <div className="w-14 h-14 rounded-full bg-[#FCE4EC] flex items-center justify-center mb-4">
                        <MessageCircle className="w-7 h-7 text-[#FC2779]" />
                    </div>
                    <h1 className="text-[26px] font-extrabold tracking-tight text-gray-900 mb-2">
                        Get in Touch
                    </h1>
                    <p className="text-sm text-gray-400 text-center leading-relaxed">
                        We&apos;d love to hear from you. Reach out anytime.
                    </p>
                </div>

                {/* Contact Cards */}
                <div className="space-y-3">
                    {contactItems.map((item, i) => {
                        const Icon = item.icon
                        const external = "external" in item && item.external
                        const content = (
                            <div className="flex items-center gap-3.5 p-4 border border-gray-100 rounded-2xl bg-white">
                                <div className="w-11 h-11 rounded-full bg-[#FCE4EC] flex items-center justify-center shrink-0">
                                    <Icon className="w-5 h-5 text-[#FC2779]" />
                                </div>
                                <div className="flex-1 min-w-0">
                                    <p className="text-[11px] font-semibold text-gray-400 uppercase tracking-wide">
                                        {item.label}
                                    </p>
                                    <p className="text-sm font-semibold text-gray-900 leading-tight mt-0.5">
                                        {item.value}
                                    </p>
                                </div>
                                {item.href && (
                                    <ChevronRight className="w-4 h-4 text-gray-300 shrink-0" />
                                )}
                            </div>
                        )
                        if (item.href) {
                            return (
                                <a
                                    key={i}
                                    href={item.href}
                                    {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                                    className="block"
                                >
                                    {content}
                                </a>
                            )
                        }
                        return <div key={i}>{content}</div>
                    })}
                </div>

                {/* Consumer Protection & DPDP Grievance Redressal */}
                <section
                    aria-label="Grievance Officer and Legal Links"
                    className="mt-8 rounded-2xl border border-gray-100 bg-gray-50/70 p-5 space-y-3"
                >
                    <div className="flex items-center gap-2">
                        <ShieldCheck className="w-4 h-4 text-[#FC2779]" />
                        <h2 className="text-xs font-extrabold uppercase tracking-wider text-gray-900">
                            Grievance Redressal (E-Commerce &amp; DPDP Act)
                        </h2>
                    </div>
                    <p className="text-xs text-gray-600 leading-relaxed">
                        For order, refund, M Wallet, or privacy complaints, contact our Grievance Officer at{" "}
                        <a href={`mailto:${CONTACT.email}`} className="font-semibold text-[#FC2779] underline">
                            {CONTACT.email}
                        </a>{" "}
                        or{" "}
                        <a href={`tel:${CONTACT.phone}`} className="font-semibold text-gray-900 underline">
                            {CONTACT.phone}
                        </a>
                        . Complaints are acknowledged within 48 hours and resolved within 30 days.
                    </p>
                    <div className="flex flex-wrap gap-3 pt-1 text-xs font-semibold text-[#FC2779]">
                        <Link href="/legal/privacy_policy" className="hover:underline">Privacy Policy</Link>
                        <Link href="/legal/terms_and_conditions" className="hover:underline">Terms</Link>
                        <Link href="/legal/return_policy" className="hover:underline">Return Policy</Link>
                        <Link href="/legal/wallet-terms" className="hover:underline">M Wallet Terms</Link>
                    </div>
                </section>
            </div>
        </div>
    )
}
