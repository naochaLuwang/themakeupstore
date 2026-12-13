"use client"

import { useState } from "react"
import { Plus, MapPin, Trash2, X, Edit3, Home, Briefcase, Phone } from "lucide-react"
import { AddressForm, type AddressRecord } from "@/components/store/address-form"
import { createClient } from "@/utils/supabase/client"
import { deleteSavedAddress } from "@/app/actions/addresses"
import { motion, AnimatePresence, useReducedMotion } from "framer-motion"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"

type SavedAddress = AddressRecord & { id: string }

export function AddressList({ initialAddresses, userId }: { initialAddresses: SavedAddress[]; userId: string }) {
    const [addresses, setAddresses] = useState<SavedAddress[]>(initialAddresses)
    const [showForm, setShowForm] = useState(false)
    const [editingAddress, setEditingAddress] = useState<SavedAddress | null>(null)
    const [deleteTarget, setDeleteTarget] = useState<SavedAddress | null>(null)
    const [deletingId, setDeletingId] = useState<string | null>(null)
    const [settingDefaultId, setSettingDefaultId] = useState<string | null>(null)
    const [addressNotice, setAddressNotice] = useState<{ type: "error" | "success"; text: string } | null>(null)
    const supabase = createClient()
    const reduceMotion = useReducedMotion()

    const closeForm = () => { setShowForm(false); setEditingAddress(null) }

    const handleAddressSaved = (newAddr: AddressRecord) => {
        const saved = newAddr as SavedAddress
        const syncDefault = (list: SavedAddress[]) => list.map(a => (saved.is_default ? { ...a, is_default: false } : a))
        if (editingAddress) {
            setAddresses(syncDefault(addresses).map(a => a.id === saved.id ? saved : a))
        } else {
            setAddresses([saved, ...syncDefault(addresses)])
        }
        closeForm()
    }

    const deleteAddress = async (id: string) => {
        if (deletingId) return
        setAddressNotice(null)
        setDeletingId(id)
        try {
            const res = await deleteSavedAddress(id)
            if (!res.ok) {
                setAddressNotice({ type: "error", text: res.error })
                setDeleteTarget(null)
                return
            }
            setAddresses((prev) =>
                prev
                    .filter((a) => a.id !== id)
                    .map((a) => (res.nextDefaultId && a.id === res.nextDefaultId ? { ...a, is_default: true } : a))
            )
            setDeleteTarget(null)
            setAddressNotice({ type: "success", text: "Address removed" })
        } finally {
            setDeletingId(null)
        }
    }

    const setAsDefault = async (id: string) => {
        if (settingDefaultId) return
        setAddressNotice(null)
        setSettingDefaultId(id)
        try {
            await supabase.from("user_addresses").update({ is_default: false }).eq("user_id", userId).eq("is_default", true)
            const { error } = await supabase.from("user_addresses").update({ is_default: true }).eq("id", id).eq("user_id", userId)
            if (error) {
                setAddressNotice({ type: "error", text: "Could not update default address" })
                return
            }
            setAddresses((prev) => prev.map(a => ({ ...a, is_default: a.id === id })))
            setAddressNotice({ type: "success", text: "Default address updated" })
        } finally {
            setSettingDefaultId(null)
        }
    }

    const labelIcon = (label?: string | null) => {
        if (label === "Work") return <Briefcase className="h-4 w-4" />
        return <Home className="h-4 w-4" />
    }

    return (
        <div className="space-y-4">
            {addressNotice && (
                <p
                    role="status"
                    className={`rounded-2xl border px-4 py-3 text-xs font-semibold ${
                        addressNotice.type === "error"
                            ? "border-rose-200 bg-rose-50 text-rose-700"
                            : "border-emerald-200 bg-emerald-50 text-emerald-700"
                    }`}
                >
                    {addressNotice.text}
                </p>
            )}

            <div className="flex items-center justify-between gap-3 px-1">
                <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">
                    {addresses.length === 0 ? "No saved addresses" : `${addresses.length} saved address${addresses.length === 1 ? "" : "es"}`}
                </p>
                <p className="text-[10px] font-semibold text-slate-400">
                    {addresses.some((address) => address.is_default) ? "Default address ready" : "No default selected"}
                </p>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
                <button
                    type="button"
                    onClick={() => setShowForm(true)}
                    className="group flex min-h-[220px] flex-col items-center justify-center rounded-2xl border border-dashed border-[#D9CFC6] bg-[#FCFBF9]/60 p-6 text-center transition hover:border-[#fc2779]/40 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#fc2779]"
                >
                    <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-pink-50 text-[#fc2779] transition group-hover:bg-[#fc2779] group-hover:text-white">
                        <Plus className="h-5 w-5" />
                    </span>
                    <span className="mt-3 text-sm font-semibold text-slate-800">Add New Address</span>
                    <span className="mt-1 max-w-[220px] text-xs leading-5 text-slate-500">
                        {addresses.length === 0
                            ? "Save your first delivery address for faster checkout."
                            : "Save another delivery point for faster checkout."}
                    </span>
                </button>

                <AnimatePresence>
                    {addresses.map((addr) => (
                        <motion.div
                            key={addr.id}
                            layout
                            initial={{ opacity: 0, y: 8 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, x: -20 }}
                            className={`relative overflow-hidden rounded-2xl border bg-[#FCFBF9] shadow-sm ${
                                addr.is_default ? "border-[#fc2779]/30" : "border-[#E7E1DA]"
                            }`}
                        >
                            {addr.is_default && <div className="absolute inset-x-0 top-0 h-0.5 bg-[#fc2779]" />}
                            <div className="p-5">
                                <div className="flex items-start justify-between gap-3">
                                    <div className="flex min-w-0 items-center gap-3">
                                        <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                                            addr.is_default ? "bg-pink-50 text-[#fc2779]" : "bg-stone-100 text-slate-500"
                                        }`}>
                                            {labelIcon(addr.label)}
                                        </div>
                                        <div className="min-w-0">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <p className="text-sm font-semibold text-slate-900">{addr.label || "Home"}</p>
                                                {addr.is_default && (
                                                    <span className="rounded-full bg-[#fc2779] px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-white">
                                                        Default
                                                    </span>
                                                )}
                                            </div>
                                            <p className="truncate text-xs text-slate-500">{addr.full_name}</p>
                                        </div>
                                    </div>
                                    <span className="shrink-0 font-mono text-[10px] font-semibold tracking-[0.12em] text-slate-400">
                                        {addr.pincode}
                                    </span>
                                </div>

                                <div className="mt-4 border-t border-dashed border-[#E7E1DA] pt-4">
                                    <p className="text-sm leading-6 text-slate-700">
                                        {addr.street}{addr.landmark ? `, ${addr.landmark}` : ""}
                                    </p>
                                    <p className="text-sm leading-6 text-slate-700">
                                        {addr.city}, {addr.state} — <span className="font-mono text-xs text-slate-500">{addr.pincode}</span>
                                    </p>
                                    <p className="mt-2 inline-flex items-center gap-1.5 text-xs text-slate-500">
                                        <Phone className="h-3.5 w-3.5 text-slate-400" />
                                        {addr.phone}
                                    </p>
                                </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-1 border-t border-[#E7E1DA] bg-white/60 px-3 py-2">
                                {!addr.is_default && (
                                    <button
                                        type="button"
                                        disabled={settingDefaultId === addr.id}
                                        onClick={() => { void setAsDefault(addr.id) }}
                                        className="min-h-9 rounded-lg px-2.5 text-xs font-semibold text-[#fc2779] hover:bg-pink-50 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#fc2779]"
                                    >
                                        {settingDefaultId === addr.id ? "Saving..." : "Set as default"}
                                    </button>
                                )}
                                <button
                                    type="button"
                                    onClick={() => { setEditingAddress(addr); setShowForm(true) }}
                                    className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#fc2779]"
                                >
                                    <Edit3 className="h-3.5 w-3.5" /> Edit
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setDeleteTarget(addr)}
                                    className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-rose-600 hover:bg-rose-50 hover:text-rose-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#fc2779]"
                                >
                                    <Trash2 className="h-3.5 w-3.5" /> Remove
                                </button>
                            </div>
                        </motion.div>
                    ))}
                </AnimatePresence>
            </div>

            {addresses.length === 0 && (
                <div className="flex flex-col items-center py-10 text-center">
                    <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white shadow-sm">
                        <MapPin className="h-5 w-5 text-slate-300" />
                    </div>
                    <p className="mt-3 text-sm font-medium text-slate-700">No addresses saved</p>
                    <p className="mt-1 text-xs text-slate-500">Add a delivery address to speed up checkout.</p>
                </div>
            )}

            <Dialog open={showForm} onOpenChange={(open) => { if (!open) closeForm() }}>
                <DialogContent
                    showCloseButton={false}
                    className="top-auto bottom-0 left-[50%] translate-x-[-50%] translate-y-0 sm:top-[50%] sm:bottom-auto sm:translate-y-[-50%] w-full max-w-full sm:max-w-lg rounded-t-3xl rounded-b-none sm:rounded-3xl border border-slate-100 bg-white p-0 shadow-2xl max-h-[90dvh] flex flex-col overflow-hidden gap-0"
                >
                    <div className="flex items-center justify-between border-b border-gray-100 px-5 py-4 shrink-0">
                        <DialogHeader className="text-left gap-0.5">
                            <DialogTitle className="text-sm font-black uppercase tracking-wider text-gray-900">
                                {editingAddress ? "Edit Address" : "Add New Address"}
                            </DialogTitle>
                            <DialogDescription className="text-xs text-slate-500">
                                {editingAddress ? "Update your saved delivery details" : "Save a delivery address to your account"}
                            </DialogDescription>
                        </DialogHeader>
                        <button
                            type="button"
                            onClick={closeForm}
                            aria-label="Close address dialog"
                            className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-gray-500 transition-colors hover:bg-slate-200 hover:text-gray-700"
                        >
                            <X className="h-4 w-4" />
                        </button>
                    </div>
                    <div className="p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] overflow-y-auto overscroll-contain">
                        <AddressForm
                            userId={userId}
                            initialData={editingAddress}
                            defaultValues={editingAddress ? undefined : { is_default: addresses.length === 0 }}
                            onSuccess={handleAddressSaved}
                        />
                    </div>
                </DialogContent>
            </Dialog>

            <Dialog open={!!deleteTarget} onOpenChange={(open) => { if (!open) setDeleteTarget(null) }}>
                <DialogContent
                    showCloseButton={false}
                    className="top-auto bottom-[calc(0.75rem+env(safe-area-inset-bottom))] translate-y-0 sm:top-[50%] sm:bottom-auto sm:translate-y-[-50%] w-[calc(100%-1.5rem)] max-w-[390px] border-0 bg-transparent p-0 shadow-none overflow-visible gap-0 data-[state=open]:animate-none data-[state=closed]:animate-none"
                >
                    {deleteTarget && (
                        <motion.div
                            key={deleteTarget.id}
                            initial={reduceMotion ? false : { opacity: 0, scale: 0.96, y: 24 }}
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            transition={reduceMotion ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 30, mass: 0.8 }}
                            className="rounded-3xl border border-pink-100/80 bg-white p-6 shadow-2xl overflow-hidden"
                        >
                            <div className="mb-5 text-center">
                                <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-rose-50">
                                    <Trash2 className="h-5 w-5 text-rose-500" />
                                </div>
                                <DialogHeader className="text-center gap-1">
                                    <DialogTitle className="text-base font-bold text-gray-900">Remove address?</DialogTitle>
                                    <DialogDescription className="text-xs text-gray-500">
                                        {deleteTarget.label || "Home"} &mdash; {deleteTarget.city}
                                    </DialogDescription>
                                </DialogHeader>
                            </div>
                            <div className="grid grid-cols-2 gap-2.5">
                                <button
                                    type="button"
                                    onClick={() => setDeleteTarget(null)}
                                    className="h-11 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    disabled={deletingId === deleteTarget.id}
                                    onClick={() => { void deleteAddress(deleteTarget.id) }}
                                    className="h-11 rounded-xl bg-rose-600 text-sm font-semibold text-white transition-colors hover:bg-rose-700 disabled:opacity-60"
                                >
                                    {deletingId === deleteTarget.id ? "Removing..." : "Remove"}
                                </button>
                            </div>
                        </motion.div>
                    )}
                </DialogContent>
            </Dialog>
        </div>
    )
}
