"use client"

import { useState, useEffect, useRef, useCallback } from "react"
import { createClient } from "@/utils/supabase/client"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { motion, useReducedMotion } from "framer-motion"
import {
    Loader2, Home, Briefcase, MapPin, Navigation, Truck,
    ArrowRight, ArrowLeft, Check, User, Phone, Search, AlertCircle
} from "lucide-react"

export interface ShippingMethodOption {
    id: string
    name: string
    price: number
    delivery_time_label?: string | null
}

export interface AddressRecord {
    id?: string
    user_id?: string
    full_name?: string | null
    phone?: string | null
    street?: string | null
    landmark?: string | null
    city?: string | null
    state?: string | null
    pincode?: string | null
    area_name?: string | null
    label?: string | null
    shipping_method_id?: string | null
    is_default?: boolean | null
    shipping_methods?: ShippingMethodOption | null
}

export interface AddressFormDefaults {
    full_name?: string | null
    phone?: string | null
    is_default?: boolean
}

interface ServiceableZone {
    pincode: string
    area_name?: string | null
    name?: string | null
}

function normalizePhone(raw?: string | null): string {
    const digits = (raw ?? "").replace(/\D/g, "")
    if (digits.length === 12 && digits.startsWith("91")) return digits.slice(2)
    if (digits.length === 11 && digits.startsWith("0")) return digits.slice(1)
    return digits.slice(0, 10)
}

const STEPS = [
    { id: 1, label: "Contact" },
    { id: 2, label: "Delivery" },
    { id: 3, label: "Address" },
] as const

export function AddressForm({
    userId,
    initialData,
    defaultValues,
    onSuccess
}: {
    userId: string
    initialData?: AddressRecord | null
    defaultValues?: AddressFormDefaults
    onSuccess?: (addr: AddressRecord) => void
}) {
    const supabase = createClient()
    const reduceMotion = useReducedMotion()

    const [step, setStep] = useState(1)
    const [loading, setLoading] = useState(false)
    const [pincodeLoading, setPincodeLoading] = useState(false)
    const [zonesLoading, setZonesLoading] = useState(false)
    const [pincodeError, setPincodeError] = useState("")
    const [saveError, setSaveError] = useState("")

    // Form State
    const [fullName, setFullName] = useState(initialData?.full_name ?? defaultValues?.full_name ?? "")
    const [phone, setPhone] = useState(() => normalizePhone(initialData?.phone ?? defaultValues?.phone))
    const [pincode, setPincode] = useState(initialData?.pincode ?? "")
    const [street, setStreet] = useState(initialData?.street ?? "")
    const [landmark, setLandmark] = useState(initialData?.landmark ?? "")
    const [areaName, setAreaName] = useState(initialData?.area_name ?? "")
    const [city, setCity] = useState(initialData?.city ?? "Imphal")
    const [state, setState] = useState(initialData?.state ?? "Manipur")
    const [label, setLabel] = useState(initialData?.label ?? "Home")
    const [isDefault, setIsDefault] = useState(initialData?.is_default ?? defaultValues?.is_default ?? false)

    // Touch flags for inline validation feedback
    const [touched, setTouched] = useState<{ name?: boolean; phone?: boolean; street?: boolean; landmark?: boolean }>({})

    // Shipping State
    const [shippingMethods, setShippingMethods] = useState<ShippingMethodOption[]>([])
    const [selectedMethodId, setSelectedMethodId] = useState<string | null>(initialData?.shipping_method_id ?? null)

    const [showPincodeList, setShowPincodeList] = useState(false)
    const [serviceablePincodes, setServiceablePincodes] = useState<ServiceableZone[]>([])
    const pincodesFetched = useRef(false)
    const lookupSequence = useRef(0)

    const loadPincodeList = useCallback(async () => {
        if (pincodesFetched.current) return
        setZonesLoading(true)
        try {
            const { data } = await supabase
                .from("shipping_zones")
                .select("pincode, area_name, name")
                .order("pincode")
            if (data) setServiceablePincodes(data as ServiceableZone[])
            pincodesFetched.current = true
        } finally {
            setZonesLoading(false)
        }
    }, [supabase])

    const handlePincodeChange = useCallback(async (val: string) => {
        const cleaned = val.replace(/\D/g, "").slice(0, 6)
        setPincode(cleaned)
        setPincodeError("")

        if (cleaned.length < 6) {
            lookupSequence.current += 1
            setPincodeLoading(false)
            setAreaName("")
            setShippingMethods([])
            setSelectedMethodId(null)
            return
        }

        const seq = ++lookupSequence.current
        setPincodeLoading(true)
        setShippingMethods([])
        setSelectedMethodId(null)

        try {
            const { data: zones } = await supabase
                .from("shipping_zones")
                .select("*, shipping_methods(*)")
                .eq("pincode", cleaned)

            if (seq !== lookupSequence.current) return

            const methods: ShippingMethodOption[] = zones?.[0]?.shipping_methods || []
            if (zones && zones.length > 0 && methods.length > 0) {
                setAreaName(zones[0].area_name || zones[0].name || "")
                setShippingMethods(methods)
                const preserved = initialData?.pincode === cleaned && initialData?.shipping_method_id
                    ? methods.find(m => m.id === initialData.shipping_method_id)?.id
                    : undefined
                setSelectedMethodId(preserved ?? methods[0].id)
            } else {
                setAreaName("")
                setShippingMethods([])
                setSelectedMethodId(null)
                setPincodeError(`We don't deliver to ${cleaned} yet. Please pick a serviceable area.`)
            }

            try {
                const res = await fetch(`https://api.postalpincode.in/pincode/${cleaned}`)
                const data = await res.json()
                if (seq === lookupSequence.current && data[0]?.Status === "Success" && data[0]?.PostOffice?.length > 0) {
                    const po = data[0].PostOffice[0]
                    setCity(po.District || "Imphal")
                    setState(po.State || "Manipur")
                }
            } catch (err) {
                console.error("Pincode lookup failed:", err)
            }
        } finally {
            if (seq === lookupSequence.current) setPincodeLoading(false)
        }
    }, [initialData?.pincode, initialData?.shipping_method_id, supabase])

    useEffect(() => {
        if (initialData?.pincode) {
            void handlePincodeChange(initialData.pincode)
        }
    }, [initialData?.pincode, handlePincodeChange])

    useEffect(() => {
        if (step === 2) {
            void loadPincodeList()
        }
    }, [step, loadPincodeList])

    const selectPincode = (code: string) => {
        setShowPincodeList(false)
        void handlePincodeChange(code)
    }

    const browsingAreas = !pincode || showPincodeList
    const nameValid = fullName.trim().length >= 2
    const phoneValid = phone.length === 10
    const step1Valid = nameValid && phoneValid
    const step2Valid = pincode.length === 6 && !pincodeLoading && !!selectedMethodId && shippingMethods.length > 0
    const streetValid = street.trim().length >= 5
    const landmarkValid = landmark.trim().length >= 2
    const cityValid = city.trim().length >= 2
    const stateValid = state.trim().length >= 2
    const step3Valid = streetValid && landmarkValid && cityValid && stateValid

    const handleSubmit = async () => {
        if (!step3Valid || loading) return
        setLoading(true)
        try {
            if (isDefault && !initialData?.is_default) {
                await supabase
                    .from("user_addresses")
                    .update({ is_default: false })
                    .eq("user_id", userId)
                    .eq("is_default", true)
            }

            const payload = {
                user_id: userId,
                full_name: fullName.trim(),
                phone,
                street: street.trim(),
                landmark: landmark.trim(),
                city: city.trim(),
                state: state.trim(),
                pincode,
                area_name: areaName.trim(),
                label,
                shipping_method_id: selectedMethodId || null,
                is_default: isDefault,
            }

            let addressId: string
            if (initialData?.id) {
                const { error } = await supabase
                    .from("user_addresses")
                    .update(payload)
                    .eq("id", initialData.id)
                    .eq("user_id", userId)
                if (error) throw error
                addressId = initialData.id
            } else {
                const newId = crypto.randomUUID()
                const { error } = await supabase
                    .from("user_addresses")
                    .insert({ ...payload, id: newId })
                if (error) throw error
                addressId = newId
            }

            const { data, error: fetchError } = await supabase
                .from("user_addresses")
                .select("*, shipping_methods:shipping_method_id (*)")
                .eq("id", addressId)
                .single()

            if (fetchError) throw fetchError

            if (onSuccess) onSuccess(data as AddressRecord)
        } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : "Error saving address"
            console.error("Address save error:", msg)
            setSaveError(msg)
        } finally {
            setLoading(false)
        }
    }

    return (
        <div className="space-y-5">
            {/* Step Progress Header */}
            <div className="space-y-2">
                <div className="flex items-center justify-between text-[11px] font-semibold text-slate-400">
                    <span>Step {step} of 3</span>
                    <span className="text-[#fc2779]">{STEPS[step - 1].label}</span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                    {STEPS.map((s) => {
                        const isDone = s.id < step
                        const isCurrent = s.id === step
                        const canJump = isDone
                        return (
                            <button
                                key={s.id}
                                type="button"
                                disabled={!canJump}
                                onClick={() => { if (canJump) setStep(s.id) }}
                                className={`flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[11px] font-semibold transition-colors ${
                                    isCurrent
                                        ? "bg-pink-50 text-[#fc2779] border border-pink-200"
                                        : isDone
                                            ? "bg-slate-50 text-slate-700 hover:bg-slate-100 border border-slate-200/70"
                                            : "bg-slate-50/60 text-slate-400 border border-transparent cursor-default"
                                }`}
                            >
                                <span className={`w-4 h-4 rounded-full text-[10px] font-bold flex items-center justify-center shrink-0 ${
                                    isCurrent ? "bg-[#fc2779] text-white" : isDone ? "bg-slate-900 text-white" : "bg-slate-200 text-slate-500"
                                }`}>
                                    {isDone ? <Check className="w-2.5 h-2.5" /> : s.id}
                                </span>
                                <span className="truncate">{s.label}</span>
                            </button>
                        )
                    })}
                </div>
            </div>

            {/* STEP 1: CONTACT DETAILS */}
            {step === 1 && (
                <motion.div
                    key="step-1"
                    initial={reduceMotion ? false : { opacity: 0, x: -12 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ duration: 0.18, ease: "easeOut" }}
                    className="space-y-4"
                >
                        <div className="space-y-1">
                            <div className="relative">
                                <User className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                                <Input
                                    value={fullName}
                                    onChange={e => setFullName(e.target.value)}
                                    onBlur={() => setTouched(t => ({ ...t, name: true }))}
                                    placeholder="Full Name *"
                                    autoComplete="name"
                                    className="pl-11 h-13 rounded-2xl border-slate-200 focus-visible:ring-[#fc2779]/30 focus-visible:border-[#fc2779]"
                                />
                            </div>
                            {(touched.name || fullName.length > 0) && !nameValid && (
                                <p className="text-[11px] text-red-500 ml-1">Enter your full name (at least 2 characters)</p>
                            )}
                        </div>

                        <div className="space-y-1">
                            <div className="relative flex items-center">
                                <Phone className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 z-10" />
                                <div className="absolute left-11 top-1/2 -translate-y-1/2 flex items-center gap-1.5 pointer-events-none">
                                    <span className="text-sm font-semibold text-slate-500">+91</span>
                                    <span className="text-slate-200">|</span>
                                </div>
                                <Input
                                    value={phone}
                                    onChange={e => setPhone(normalizePhone(e.target.value))}
                                    onBlur={() => setTouched(t => ({ ...t, phone: true }))}
                                    placeholder="10-digit mobile number *"
                                    className="pl-[5.5rem] h-13 rounded-2xl border-slate-200 focus-visible:ring-[#fc2779]/30 focus-visible:border-[#fc2779]"
                                    inputMode="numeric"
                                    maxLength={10}
                                    autoComplete="tel-national"
                                />
                            </div>
                            {(touched.phone || phone.length > 0) && !phoneValid && (
                                <p className="text-[11px] text-red-500 ml-1">Enter a valid 10-digit mobile number</p>
                            )}
                        </div>

                        <div className="space-y-1.5">
                            <label className="text-[11px] font-semibold text-slate-500 ml-1">Address Type</label>
                            <div className="grid grid-cols-3 gap-2">
                                {(["Home", "Work", "Other"] as const).map((l) => {
                                    const active = label === l
                                    return (
                                        <button
                                            key={l}
                                            type="button"
                                            onClick={() => setLabel(l)}
                                            className={`h-11 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                                                active
                                                    ? "border-[#fc2779] bg-pink-50/70 text-[#fc2779]"
                                                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                                            }`}
                                        >
                                            {l === "Home" && <Home className="w-3.5 h-3.5" />}
                                            {l === "Work" && <Briefcase className="w-3.5 h-3.5" />}
                                            {l === "Other" && <MapPin className="w-3.5 h-3.5" />}
                                            {l}
                                        </button>
                                    )
                                })}
                            </div>
                        </div>

                        <Button
                            type="button"
                            disabled={!step1Valid}
                            onClick={() => setStep(2)}
                            className="w-full h-13 bg-[#fc2779] hover:bg-[#e01e68] text-white rounded-2xl font-bold text-sm shadow-sm shadow-[#fc2779]/25 mt-2"
                        >
                            Continue <ArrowRight className="w-4 h-4 ml-1.5" />
                        </Button>
                    </motion.div>
                )}

                {/* STEP 2: DELIVERY AREA & SPEED */}
                {step === 2 && (
                    <motion.div
                        key="step-2"
                        initial={reduceMotion ? false : { opacity: 0, x: 12 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ duration: 0.18, ease: "easeOut" }}
                        className="space-y-4"
                    >
                        <div className="space-y-2">
                            <div className="flex items-center justify-between gap-2">
                                <label className="text-[11px] font-semibold text-slate-500 ml-1">
                                    Delivery Area *
                                </label>
                                {pincode && showPincodeList && (
                                    <button
                                        type="button"
                                        onClick={() => setShowPincodeList(false)}
                                        className="text-xs font-semibold text-slate-500 hover:text-slate-700"
                                    >
                                        Done
                                    </button>
                                )}
                            </div>

                            {pincode && !browsingAreas && (
                                <div className="flex items-center justify-between gap-3 p-3.5 rounded-2xl border border-pink-200 bg-pink-50/40">
                                    <div className="flex items-center gap-3 min-w-0">
                                        <div className="w-9 h-9 rounded-xl bg-[#fc2779]/10 flex items-center justify-center shrink-0">
                                            {pincodeLoading ? (
                                                <Loader2 className="w-4 h-4 animate-spin text-[#fc2779]" />
                                            ) : (
                                                <Navigation className="w-4 h-4 text-[#fc2779]" />
                                            )}
                                        </div>
                                        <div className="min-w-0">
                                            <div className="flex items-center gap-2">
                                                <span className="text-sm font-bold text-slate-900 truncate">
                                                    {areaName || pincode}
                                                </span>
                                                <span className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-white border border-pink-100 text-[#fc2779] font-semibold shrink-0">
                                                    {pincode}
                                                </span>
                                            </div>
                                            {city && (
                                                <p className="text-xs text-slate-500 truncate mt-0.5">
                                                    {city}{state ? `, ${state}` : ""}
                                                </p>
                                            )}
                                        </div>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setShowPincodeList(true)
                                            void loadPincodeList()
                                        }}
                                        className="text-xs font-semibold text-[#fc2779] hover:text-[#e01e68] shrink-0"
                                    >
                                        Change
                                    </button>
                                </div>
                            )}

                            {pincodeError && !pincodeLoading && (
                                <div className="flex items-start gap-2 rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-700">
                                    <AlertCircle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                                    <p>{pincodeError}</p>
                                </div>
                            )}

                            {browsingAreas && (
                                <div className="rounded-2xl border border-slate-200 bg-slate-50/60 overflow-hidden">
                                    <PincodeList
                                        pincodes={serviceablePincodes}
                                        currentPincode={pincode}
                                        loading={zonesLoading}
                                        onSelect={selectPincode}
                                    />
                                </div>
                            )}
                        </div>

                        {shippingMethods.length > 0 && (
                            <div className="space-y-2">
                                <label className="text-[11px] font-semibold text-slate-500 ml-1">Delivery Speed</label>
                                <div className="grid gap-2">
                                    {shippingMethods.map((m) => {
                                        const active = selectedMethodId === m.id
                                        return (
                                            <button
                                                key={m.id}
                                                type="button"
                                                onClick={() => setSelectedMethodId(m.id)}
                                                className={`flex justify-between items-center p-3.5 rounded-2xl border-2 text-left transition-all ${
                                                    active
                                                        ? "border-[#fc2779] bg-pink-50/60 text-slate-900"
                                                        : "border-slate-100 bg-slate-50 text-slate-700 hover:border-slate-200"
                                                }`}
                                            >
                                                <div className="flex items-center gap-2.5 min-w-0">
                                                    <div className={`w-7 h-7 rounded-xl flex items-center justify-center shrink-0 ${
                                                        active ? "bg-[#fc2779] text-white" : "bg-white text-slate-400 border border-slate-200"
                                                    }`}>
                                                        {active ? <Check className="w-3.5 h-3.5" /> : <Truck className="w-3.5 h-3.5" />}
                                                    </div>
                                                    <div className="min-w-0">
                                                        <p className="text-xs font-bold uppercase tracking-wide truncate">{m.name}</p>
                                                        {m.delivery_time_label && (
                                                            <p className="text-[11px] text-slate-500 truncate">{m.delivery_time_label}</p>
                                                        )}
                                                    </div>
                                                </div>
                                                <span className={`text-xs font-bold shrink-0 ml-2 ${active ? "text-[#fc2779]" : "text-slate-700"}`}>
                                                    {Number(m.price) <= 0 ? "FREE" : `₹${Number(m.price).toLocaleString()}`}
                                                </span>
                                            </button>
                                        )
                                    })}
                                </div>
                            </div>
                        )}

                        {saveError && (
                            <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
                                {saveError}
                            </p>
                        )}

                        <div className="flex gap-2 pt-1">
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => setStep(1)}
                                aria-label="Back to contact details"
                                className="h-13 w-13 rounded-2xl border-slate-200 shrink-0"
                            >
                                <ArrowLeft className="w-4 h-4" />
                            </Button>
                            <Button
                                type="button"
                                disabled={!step2Valid}
                                onClick={() => setStep(3)}
                                className="flex-1 h-13 bg-[#fc2779] hover:bg-[#e01e68] text-white rounded-2xl font-bold text-sm shadow-sm shadow-[#fc2779]/25"
                            >
                                Continue <ArrowRight className="w-4 h-4 ml-1.5" />
                            </Button>
                        </div>
                    </motion.div>
                )}

                {/* STEP 3: STREET ADDRESS */}
                {step === 3 && (
                    <motion.div
                        key="step-3"
                        initial={reduceMotion ? false : { opacity: 0, x: 12 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ duration: 0.18, ease: "easeOut" }}
                        className="space-y-4"
                    >
                        <div className="space-y-1">
                            <div className="relative">
                                <MapPin className="absolute left-4 top-4 w-4 h-4 text-slate-400" />
                                <textarea
                                    value={street}
                                    onChange={e => setStreet(e.target.value)}
                                    onBlur={() => setTouched(t => ({ ...t, street: true }))}
                                    placeholder="House / Flat No., Building, Street, Locality *"
                                    autoComplete="street-address"
                                    className="w-full min-h-[96px] pl-11 pt-3.5 pb-3 pr-4 rounded-2xl border border-slate-200 focus:border-[#fc2779] focus:ring-2 focus:ring-[#fc2779]/20 focus:outline-none text-sm"
                                />
                            </div>
                            {(touched.street || street.length > 0) && !streetValid && (
                                <p className="text-[11px] text-red-500 ml-1">Enter your complete street / house address</p>
                            )}
                        </div>

                        <div className="space-y-1">
                            <Input
                                value={landmark}
                                onChange={e => setLandmark(e.target.value)}
                                onBlur={() => setTouched(t => ({ ...t, landmark: true }))}
                                placeholder="Nearby Landmark * (e.g. Near Wangkhei Puja Lampak)"
                                className="h-13 rounded-2xl pl-4 border-slate-200 focus-visible:ring-[#fc2779]/30 focus-visible:border-[#fc2779]"
                            />
                            {(touched.landmark || landmark.length > 0) && !landmarkValid && (
                                <p className="text-[11px] text-red-500 ml-1">Enter a nearby landmark (at least 2 characters)</p>
                            )}
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                            <Input
                                value={city}
                                onChange={e => setCity(e.target.value)}
                                placeholder="City *"
                                autoComplete="address-level2"
                                className="h-13 rounded-2xl border-slate-200 focus-visible:ring-[#fc2779]/30 focus-visible:border-[#fc2779]"
                            />
                            <Input
                                value={state}
                                onChange={e => setState(e.target.value)}
                                placeholder="State *"
                                autoComplete="address-level1"
                                className="h-13 rounded-2xl border-slate-200 focus-visible:ring-[#fc2779]/30 focus-visible:border-[#fc2779]"
                            />
                        </div>

                        <label className="flex items-center gap-2.5 rounded-xl bg-slate-50 border border-slate-200/80 px-3.5 py-2.5 cursor-pointer select-none">
                            <input
                                type="checkbox"
                                checked={isDefault}
                                onChange={e => setIsDefault(e.target.checked)}
                                className="h-4 w-4 rounded border-slate-300 accent-[#fc2779]"
                            />
                            <span className="text-xs font-medium text-slate-700">Set as default delivery address</span>
                        </label>

                        {saveError && (
                            <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
                                {saveError}
                            </p>
                        )}

                        <div className="flex gap-2 pt-1">
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => setStep(2)}
                                aria-label="Back to delivery pincode"
                                className="h-13 w-13 rounded-2xl border-slate-200 shrink-0"
                            >
                                <ArrowLeft className="w-4 h-4" />
                            </Button>
                            <Button
                                type="button"
                                disabled={loading || !step3Valid}
                                onClick={() => { void handleSubmit() }}
                                className="flex-1 h-13 bg-[#fc2779] hover:bg-[#e01e68] text-white rounded-2xl font-bold text-sm shadow-sm shadow-[#fc2779]/25"
                            >
                                {loading ? <Loader2 className="animate-spin w-5 h-5" /> : "Save Address"}
                            </Button>
                        </div>
                    </motion.div>
                )}
        </div>
    )
}

function PincodeList({
    pincodes,
    currentPincode,
    loading,
    onSelect
}: {
    pincodes: ServiceableZone[]
    currentPincode: string
    loading: boolean
    onSelect: (code: string) => void
}) {
    const [query, setQuery] = useState("")
    const q = query.trim().toLowerCase()

    const filtered = q
        ? pincodes.filter(z =>
            z.pincode.includes(q) ||
            z.area_name?.toLowerCase().includes(q) ||
            z.name?.toLowerCase().includes(q)
        )
        : pincodes

    return (
        <div className="flex flex-col">
            <div className="relative p-3 border-b border-slate-200/70 bg-white">
                <Search className="absolute left-6 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                <input
                    type="text"
                    value={query}
                    onChange={e => setQuery(e.target.value)}
                    placeholder="Search pincode or area..."
                    className="w-full h-9 pl-8 pr-3 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#fc2779]/20 focus:border-[#fc2779]"
                />
            </div>
            <div className="max-h-52 overflow-y-auto p-2.5 space-y-1">
                {loading ? (
                    <div className="flex items-center justify-center gap-2 py-6 text-xs text-slate-400">
                        <Loader2 className="w-4 h-4 animate-spin text-[#fc2779]" />
                        <span>Loading serviceable areas...</span>
                    </div>
                ) : filtered.length === 0 ? (
                    <p className="text-xs text-slate-400 text-center py-6">No matching serviceable areas.</p>
                ) : (
                    filtered.map((z) => {
                        const isSelected = z.pincode === currentPincode
                        return (
                            <button
                                key={z.pincode}
                                type="button"
                                onClick={() => onSelect(z.pincode)}
                                className={`w-full flex items-center justify-between p-2.5 rounded-xl border text-left transition-all ${
                                    isSelected
                                        ? "border-[#fc2779] bg-pink-50/70"
                                        : "border-slate-100 bg-white hover:border-slate-200 hover:bg-slate-50"
                                }`}
                            >
                                <div className="flex items-center gap-2 min-w-0">
                                    {isSelected && <Check className="w-3.5 h-3.5 text-[#fc2779] shrink-0" />}
                                    <span className={`text-xs font-semibold truncate ${isSelected ? "text-slate-900" : "text-slate-700"}`}>
                                        {z.name || z.area_name || z.pincode}
                                    </span>
                                </div>
                                <span className={`text-[11px] font-mono shrink-0 ml-2 px-1.5 py-0.5 rounded ${
                                    isSelected ? "bg-[#fc2779]/10 text-[#fc2779] font-bold" : "bg-slate-100 text-slate-500"
                                }`}>
                                    {z.pincode}
                                </span>
                            </button>
                        )
                    })
                )}
            </div>
        </div>
    )
}
