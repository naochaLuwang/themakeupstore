"use client"

import { useState } from "react"
import { Plus, MapPin, Trash2, X, Edit3, Home, Briefcase } from "lucide-react"
import { AddressForm } from "@/components/store/address-form"
import { createClient } from "@/utils/supabase/client"
import { deleteSavedAddress } from "@/app/actions/addresses"
import { motion, AnimatePresence, useReducedMotion } from "framer-motion"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"

export function AddressList({ initialAddresses, userId }: { initialAddresses: any[], userId: string }) {
    const [addresses, setAddresses] = useState(initialAddresses)
    const [showForm, setShowForm] = useState(false)
    const [editingAddress, setEditingAddress] = useState<any>(null)
    const [deleteTarget, setDeleteTarget] = useState<any>(null)
    const [deletingId, setDeletingId] = useState<string | null>(null)
    const [addressNotice, setAddressNotice] = useState<{ type: "error" | "success"; text: string } | null>(null)
    const supabase = createClient()
    const reduceMotion = useReducedMotion()

    const closeForm = () => { setShowForm(false); setEditingAddress(null) }

    const handleAddressSaved = (newAddr: any) => {
        const syncDefault = (list: any[]) => list.map(a => (newAddr?.is_default ? { ...a, is_default: false } : a))
        if (editingAddress) {
            setAddresses(syncDefault(addresses).map(a => a.id === newAddr.id ? newAddr : a))
        } else {
            setAddresses([newAddr, ...syncDefault(addresses)])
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
        setAddressNotice(null)
        await supabase.from("user_addresses").update({ is_default: false }).eq("user_id", userId).eq("is_default", true)
        const { error } = await supabase.from("user_addresses").update({ is_default: true }).eq("id", id).eq("user_id", userId)
        if (error) {
            setAddressNotice({ type: "error", text: "Could not update default address" })
            return
        }
        setAddresses(addresses.map(a => ({ ...a, is_default: a.id === id })))
        setAddressNotice({ type: "success", text: "Default address updated" })
    }

    const labelIcon = (label: string) => {
        if (label === "Work") return <Briefcase className="w-3 h-3" />
        return <Home className="w-3 h-3" />
    }

    return (
        <div className="space-y-3">
            {addressNotice && (
                <p
                    role="status"
                    className={`rounded-xl border px-3.5 py-2 text-xs font-semibold ${
                        addressNotice.type === "error"
                            ? "bg-rose-50 text-rose-700 border-rose-200"
                            : "bg-emerald-50 text-emerald-700 border-emerald-200"
                    }`}
                >
                    {addressNotice.text}
                </p>
            )}
            <button
                onClick={() => setShowForm(true)}
                className="w-full flex items-center justify-center gap-2 py-3.5 border-2 border-dashed border-gray-200 rounded-xl text-sm font-medium text-gray-500 hover:border-gray-400 hover:text-gray-700 transition-colors"
            >
                <Plus className="w-4 h-4" />
                Add New Address
            </button>

            <AnimatePresence>
                {addresses.map((addr) => (
                    <motion.div
                        key={addr.id}
                        layout
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, x: -20 }}
                        className="bg-white border border-gray-100 rounded-xl p-4 shadow-sm"
                    >
                        <div className="flex items-start justify-between gap-2">
                            <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-2 mb-1">
                                    <span className="text-sm font-semibold text-gray-900">{addr.full_name}</span>
                                    <span className="flex items-center gap-1 text-[10px] text-gray-400 bg-gray-50 px-2 py-0.5 rounded">
                                        {labelIcon(addr.label)}
                                        {addr.label}
                                    </span>
                                    {addr.is_default && (
                                        <span className="text-[10px] font-semibold text-rose-600 bg-rose-50 px-2 py-0.5 rounded">
                                            DEFAULT
                                        </span>
                                    )}
                                </div>
                                <p className="text-xs text-gray-600 leading-relaxed">
                                    {addr.street}{addr.landmark ? `, ${addr.landmark}` : ""}
                                </p>
                                <p className="text-xs text-gray-600">
                                    {addr.city}, {addr.state} &mdash; {addr.pincode}
                                </p>
                                <p className="text-xs text-gray-400 mt-1.5">{addr.phone}</p>
                            </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 mt-3 pt-2.5 border-t border-gray-50">
                            {!addr.is_default && (
                                <button
                                    type="button"
                                    onClick={() => setAsDefault(addr.id)}
                                    className="min-h-9 px-2.5 rounded-lg text-xs font-medium text-gray-600 hover:bg-slate-50 hover:text-gray-900 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#fc2779]"
                                >
                                    Set as Default
                                </button>
                            )}
                            <button
                                type="button"
                                onClick={() => { setEditingAddress(addr); setShowForm(true) }}
                                className="min-h-9 px-2.5 rounded-lg text-xs font-medium text-gray-600 hover:bg-slate-50 hover:text-gray-900 transition-colors inline-flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#fc2779]"
                            >
                                <Edit3 className="w-3.5 h-3.5" /> Edit
                            </button>
                            <button
                                type="button"
                                onClick={() => setDeleteTarget(addr)}
                                className="min-h-9 px-2.5 rounded-lg text-xs font-medium text-rose-600 hover:bg-rose-50 hover:text-rose-700 transition-colors inline-flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#fc2779]"
                            >
                                <Trash2 className="w-3.5 h-3.5" /> Remove
                            </button>
                        </div>
                    </motion.div>
                ))}
            </AnimatePresence>

            {addresses.length === 0 && (
                <div className="flex flex-col items-center py-20 text-center">
                    <div className="w-12 h-12 rounded-full bg-gray-50 flex items-center justify-center mb-4">
                        <MapPin className="w-5 h-5 text-gray-300" />
                    </div>
                    <p className="text-sm font-medium text-gray-700">No addresses saved</p>
                    <p className="text-xs text-gray-400 mt-1">Add a delivery address for your orders</p>
                </div>
            )}

            {/* Address Form Modal */}
            <Dialog open={showForm} onOpenChange={(open) => { if (!open) closeForm() }}>
                <DialogContent
                    showCloseButton={false}
                    className="top-auto bottom-0 left-[50%] translate-x-[-50%] translate-y-0 sm:top-[50%] sm:bottom-auto sm:translate-y-[-50%] w-full max-w-full sm:max-w-lg rounded-t-3xl rounded-b-none sm:rounded-3xl border border-slate-100 bg-white p-0 shadow-2xl max-h-[90dvh] flex flex-col overflow-hidden gap-0"
                >
                    <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100 shrink-0">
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
                            className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center text-gray-500 hover:bg-slate-200 hover:text-gray-700 transition-colors"
                        >
                            <X className="w-4 h-4" />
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

            {/* Delete Confirmation */}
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
                            className="rounded-3xl border border-pink-100/80 bg-white shadow-2xl overflow-hidden p-6"
                        >
                            <div className="text-center mb-5">
                                <div className="w-11 h-11 rounded-2xl bg-rose-50 flex items-center justify-center mx-auto mb-3">
                                    <Trash2 className="w-5 h-5 text-rose-500" />
                                </div>
                                <DialogHeader className="text-center gap-1">
                                    <DialogTitle className="text-base font-bold text-gray-900">Remove address?</DialogTitle>
                                    <DialogDescription className="text-xs text-gray-500">
                                        {deleteTarget.label} &mdash; {deleteTarget.city}
                                    </DialogDescription>
                                </DialogHeader>
                            </div>
                            <div className="grid grid-cols-2 gap-2.5">
                                <button
                                    type="button"
                                    onClick={() => setDeleteTarget(null)}
                                    className="h-11 rounded-xl border border-slate-200 bg-white text-slate-700 text-sm font-semibold hover:bg-slate-50 transition-colors"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    disabled={deletingId === deleteTarget.id}
                                    onClick={() => { void deleteAddress(deleteTarget.id) }}
                                    className="h-11 rounded-xl bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700 transition-colors disabled:opacity-60"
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
