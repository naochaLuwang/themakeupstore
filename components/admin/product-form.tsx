
"use client"

import * as React from "react"
import { useForm, useFieldArray, useWatch } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { productSchema, type ProductFormValues } from "@/lib/validations/product"
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage, FormDescription } from "@/components/ui/form"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { MultiSelect } from "@/components/ui/multi-select"
import { Dialog, DialogClose, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import {
    Trash2, Plus, Upload, Info, Pipette, Loader2,
    IndianRupee, CheckCircle2, Tag, GripVertical,
    ChevronRight, X, PlusCircle, Image as ImageIcon, AlertTriangle
} from "lucide-react"
import { createProduct, updateProduct } from "@/app/actions/products"
import BarcodeScanner from "@/components/pos/barcode-scanner"
import { toast } from "sonner"
import { useRouter } from "next/navigation"

// Rich Text Editor Component
import { RichTextEditor } from "@/components/ui/RichTextEditor"

// DND Kit Imports
import { DndContext, closestCenter, KeyboardSensor, PointerSensor, useSensor, useSensors, DragEndEvent } from "@dnd-kit/core"
import { arrayMove, SortableContext, sortableKeyboardCoordinates, rectSortingStrategy, useSortable } from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import { AnimatePresence, motion } from "framer-motion"

const STOCK_THRESHOLD = 3;

// --- SORTABLE IMAGE ITEM ---
function SortableImage({ url, index, onRemove }: { url: string; index: number; onRemove: (i: number) => void }) {
    const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: url })
    const style = { transform: CSS.Transform.toString(transform), transition, zIndex: isDragging ? 50 : 1, opacity: isDragging ? 0.3 : 1 }

    return (
        <div ref={setNodeRef} style={style} className="relative aspect-square rounded-xl border border-slate-100 group overflow-hidden bg-slate-50 shadow-sm">
            <img src={url} className="object-cover w-full h-full pointer-events-none" alt="gallery" loading="lazy" />
            <div {...attributes} {...listeners} className="absolute inset-0 cursor-grab active:cursor-grabbing flex items-center justify-center opacity-0 group-hover:opacity-100 bg-black/20 transition-opacity">
                <GripVertical className="text-white w-6 h-6 stroke-[1.5]" />
            </div>
            <button type="button" onClick={(e) => { e.stopPropagation(); onRemove(index); }} className="absolute top-2 right-2 w-8 h-8 rounded-lg bg-red-500 flex items-center justify-center text-white hover:bg-red-600 transition-colors z-20">
                <Trash2 className="w-4 h-4 stroke-[1.5]" />
            </button>
            {index === 0 && <div className="absolute top-2 left-2 bg-slate-900/90 backdrop-blur-md text-xs text-white px-3 py-1 rounded-full font-semibold tracking-normal shadow-sm">Cover</div>}
            <div className="absolute bottom-2 right-2 bg-white/80 backdrop-blur-sm text-xs text-slate-500 px-2 py-0.5 rounded-md font-semibold">{index + 1}</div>
        </div>
    )
}

interface ProductFormProps {
    categories: { id: string; name: string }[]
    concerns?: { id: string; name: string }[]
    initialData?: any
    isEdit?: boolean
}

export default function ProductForm({ categories = [], concerns = [], initialData, isEdit = false }: ProductFormProps) {
    const [mounted, setMounted] = React.useState(false)
    const [previews, setPreviews] = React.useState<string[]>([])
    const [isPending, setIsPending] = React.useState(false)
    const [isSuccess, setIsSuccess] = React.useState(false)
    const router = useRouter()
    const fileInputRef = React.useRef<HTMLInputElement>(null)

    const sensors = useSensors(
        useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
        useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
    )

    const form = useForm<ProductFormValues>({
        resolver: zodResolver(productSchema) as any,
        defaultValues: {
            name: "", slug: "", description: "", how_to_use: "", ingredients: "", brand: "", tag: "",
            has_variants: false, category_ids: [], concern_ids: [], base_price: 0, stock: 0, default_barcode: "",
            discount_type: "none", discount_value: 0, image_files: [], existing_images: [], variants: []
        }
    })

    const { fields: vFields, append: addV, remove: remV } = useFieldArray({ control: form.control, name: "variants" })
    const hasVariants = form.watch("has_variants")

    React.useEffect(() => {
        setMounted(true)
        if (initialData) {
            const normalizedData = {
                ...initialData,
                how_to_use: initialData.how_to_use || "",
                ingredients: initialData.ingredients || "",
                base_price: Number(initialData.base_price) || 0,
                stock: !initialData.has_variants ? (initialData.variants?.find((v: any) => v.is_default)?.stock || 0) : 0,
                default_barcode: !initialData.has_variants ? (initialData.variants?.find((v: any) => v.is_default)?.barcode || "") : "",
                discount_value: Number(initialData.discount_value) || 0,
                variants: initialData.variants?.filter((v: any) => !v.is_default).map((v: any) => ({
                    ...v,
                    price: Number(v.price) || 0,
                    stock: Number(v.stock) || 0,
                    barcode: v.barcode || "",
                    discount_value: Number(v.discount_value) || 0,
                    variant_image_urls: v.variant_images?.map((img: any) => img.url) || []
                })) || []
            }
            form.reset(normalizedData)
            if (initialData.product_images) setPreviews(initialData.product_images.map((img: any) => img.url))
        }
    }, [initialData, form])

    const nameWatch = form.watch("name")
    React.useEffect(() => {
        if (nameWatch && !isEdit) {
            const generatedSlug = nameWatch.toLowerCase().trim().replace(/[^\w\s-]/g, '').replace(/[\s_-]+/g, '-').replace(/^-+|-+$/g, '');
            form.setValue("slug", generatedSlug, { shouldValidate: true });
        }
    }, [nameWatch, form, isEdit]);

    const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const files = e.target.files
        if (!files) return
        const fileArray = Array.from(files)
        const currentFiles = form.getValues("image_files") || []
        form.setValue("image_files", [...currentFiles, ...fileArray])
        const newPreviews = fileArray.map(file => URL.createObjectURL(file))
        setPreviews(prev => [...prev, ...newPreviews])
    }

    const removeImage = (index: number) => {
        const urlToRemove = previews[index]
        setPreviews(prev => prev.filter((_, i) => i !== index))
        const currentFiles = form.getValues("image_files") || []
        const existingCount = initialData?.product_images?.length || 0
        const fileIndex = index - existingCount
        if (fileIndex >= 0) form.setValue("image_files", currentFiles.filter((_, i) => i !== fileIndex))

        const variants = form.getValues("variants")
        variants.forEach((v, vIdx) => {
            if (v.variant_image_urls?.includes(urlToRemove)) {
                form.setValue(`variants.${vIdx}.variant_image_urls`, v.variant_image_urls.filter(u => u !== urlToRemove))
            }
        })
    }

    const toggleVariantImage = (vIdx: number, url: string) => {
        const current = form.getValues(`variants.${vIdx}.variant_image_urls`) || []
        const next = current.includes(url) ? current.filter(u => u !== url) : [...current, url]
        form.setValue(`variants.${vIdx}.variant_image_urls`, next, { shouldDirty: true })
    }

    const handleNumberChange = (val: string, onChange: (v: number) => void) => {
        const clean = val.replace(/[^0-9.]/g, "")
        onChange(clean === "" ? 0 : parseFloat(clean))
    }

    const handleDragEnd = (event: DragEndEvent) => {
        const { active, over } = event
        if (over && active.id !== over.id) {
            setPreviews((items) => {
                const oldIndex = items.indexOf(active.id as string)
                const newIndex = items.indexOf(over.id as string)
                return arrayMove(items, oldIndex, newIndex)
            })
        }
    }

    async function onSubmit(values: ProductFormValues) {
        setIsPending(true)
        try {
            const formData = new FormData()
            const actualVariants = values.has_variants ? values.variants.map((v) => ({
                ...v,
                image_indices: (v.variant_image_urls || []).map(url => previews.indexOf(url)).filter(idx => idx !== -1)
            })) : [];

            const payload = { ...values, variants: actualVariants, existing_images: previews.filter(p => !p.startsWith('blob:')) }
            formData.append("payload", JSON.stringify(payload))
            values.image_files?.forEach((file: File) => formData.append("files", file))

            const res = isEdit ? await updateProduct(initialData.id, formData) : await createProduct(formData)
            if (res.success) {
                setIsSuccess(true)
                toast.success("Deployment Successful")
                setTimeout(() => { router.push("/admin/products"); router.refresh() }, 1000)
            } else toast.error(res.error)
        } catch (e) { toast.error("Transmission Error") } finally { setIsPending(false) }
    }

    if (!mounted) return null

    return (
        <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="min-w-0 space-y-6">
                {/* HEADER */}
                <div className="flex flex-col items-start justify-between gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-center">
                    <div>
                        <h1 className="text-xl font-semibold tracking-tight">{isEdit ? "Refine Item" : "New Entry"}</h1>
                        <p className="text-xs font-semibold tracking-normal mt-1 text-slate-500">Inventory Control Protocol</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        <Button type="button" variant="ghost" onClick={() => router.back()} className="rounded-xl font-semibold text-xs">Discard</Button>
                        <Button
                            type="submit"
                            disabled={isPending || isSuccess}
                            className={`min-w-0 px-4 h-10 rounded-xl text-xs font-semibold transition-colors duration-300 ${isSuccess ? "bg-emerald-700 text-white" : "bg-slate-900 text-white shadow-sm"}`}
                        >
                            {isPending ? <Loader2 className="animate-spin w-4 h-4 stroke-[1.5]" /> : isSuccess ? <CheckCircle2 className="w-4 h-4 stroke-[1.5]" /> : "Deploy System"}
                        </Button>
                    </div>
                </div>

                <div className="grid min-w-0 grid-cols-1 gap-6 xl:grid-cols-3">
                    <div className="min-w-0 space-y-6 xl:col-span-2">
                        {/* CORE ATTRIBUTES */}
                        <Card className="rounded-2xl border-slate-200 shadow-sm overflow-hidden gap-0 py-0">
                            <CardHeader className="bg-slate-50 border-b p-4 sm:p-5">
                                <CardTitle className="text-xs font-semibold text-slate-500 tracking-normal flex items-center gap-2"><Info className="w-4 h-4 stroke-[1.5]" /> Identification</CardTitle>
                            </CardHeader>
                            <CardContent className="space-y-6 p-4 sm:p-5">
                                <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
                                    <FormField control={form.control} name="name" render={({ field }) => <FormItem><FormLabel className="text-xs font-semibold">Title</FormLabel><FormControl><Input className="h-10 rounded-xl bg-white border-slate-200 font-semibold text-slate-900 min-w-0 font-normal" {...field} /></FormControl></FormItem>} />
                                    <FormField control={form.control} name="brand" render={({ field }) => <FormItem><FormLabel className="text-xs font-semibold">Brand Authority</FormLabel><FormControl><Input className="h-10 rounded-xl bg-white border-slate-200 font-semibold text-slate-900 min-w-0 font-normal" {...field} /></FormControl></FormItem>} />
                                </div>
                                <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
                                    <FormField control={form.control} name="tag" render={({ field }) => <FormItem><FormLabel className="text-xs font-semibold">Tag (optional)</FormLabel><FormControl><Input placeholder="e.g. BESTSELLER, NEW, MINI" className="h-10 rounded-xl bg-white border-slate-200 font-semibold text-slate-900 min-w-0 font-normal" {...field} /></FormControl><FormDescription className="text-xs text-slate-500">Shown as badge on product card</FormDescription></FormItem>} />
                                </div>
                                <FormField control={form.control} name="description" render={({ field }) => <FormItem><FormLabel className="text-xs font-semibold">Narration</FormLabel><RichTextEditor value={field.value} onChange={field.onChange} /></FormItem>} />
                                <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
                                    <FormField
                                        control={form.control}
                                        name="how_to_use"
                                        render={({ field }) => (
                                            <FormItem>
                                                <FormLabel className="text-xs font-semibold">How to Use (optional)</FormLabel>
                                                <textarea
                                                    rows={3}
                                                    placeholder="Step-by-step application guidance..."
                                                    value={field.value || ""}
                                                    onChange={field.onChange}
                                                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-400"
                                                />
                                            </FormItem>
                                        )}
                                    />
                                    <FormField
                                        control={form.control}
                                        name="ingredients"
                                        render={({ field }) => (
                                            <FormItem>
                                                <FormLabel className="text-xs font-semibold">Ingredients (optional)</FormLabel>
                                                <textarea
                                                    rows={3}
                                                    placeholder="Key actives or full INCI ingredient list..."
                                                    value={field.value || ""}
                                                    onChange={field.onChange}
                                                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-400"
                                                />
                                            </FormItem>
                                        )}
                                    />
                                </div>
                                <FormField control={form.control} name="category_ids" render={({ field }) => <FormItem><FormLabel className="text-xs font-semibold">Collections</FormLabel><MultiSelect options={categories.map(c => ({ label: c.name, value: c.id }))} selected={field.value || []} onChange={field.onChange} /></FormItem>} />
                            </CardContent>
                        </Card>

                        {/* SHADE PALETTE */}
                        <Card className={`rounded-2xl transition-colors duration-300  gap-0 py-0${hasVariants ? "border-slate-200 bg-slate-50/10 shadow-sm gap-0 py-0" : "border-slate-200 gap-0 py-0"} gap-0 py-0`}>
                            <CardHeader className="flex flex-row items-center justify-between border-b p-4 sm:p-5 bg-slate-50/50">
                                <CardTitle className="text-xs font-semibold text-slate-700 tracking-normal flex items-center gap-2"><Pipette className="w-4 h-4 stroke-[1.5]" /> Shade Palette</CardTitle>
                                <FormField control={form.control} name="has_variants" render={({ field }) => <Switch checked={field.value} onCheckedChange={field.onChange} />} />
                            </CardHeader>
                            <CardContent className="p-4 sm:p-5">
                                {hasVariants ? (
                                    <div className="space-y-6">
                                        {vFields.map((field, index) => {
                                            const selectedImages = form.watch(`variants.${index}.variant_image_urls`) || [];
                                            const hexCode = form.watch(`variants.${index}.hex_code`) || "#cbd5e1";
                                            const stockCount = form.watch(`variants.${index}.stock`) || 0;
                                            const isLowStock = stockCount <= STOCK_THRESHOLD;

                                            return (
                                                <div key={field.id} className="group relative p-4 sm:p-6 border border-slate-100 rounded-2xl bg-white space-y-6 hover:shadow-sm transition-colors duration-200">

                                                    <div className="flex flex-col gap-6 lg:flex-row">
                                                        <div className="flex-1 space-y-5">
                                                            <div className="flex items-center gap-2">
                                                                <div className="h-4 w-1 bg-slate-900 rounded-full" />
                                                                <h4 className="text-xs font-semibold tracking-normal text-slate-900">Visual Identity</h4>
                                                            </div>
                                                            <div className="flex flex-col items-start gap-4 sm:flex-row">
                                                                <div className="flex flex-col items-center gap-3 shrink-0">
                                                                    <div className="w-14 h-14 rounded-2xl border-4 border-white shadow-sm transition-transform duration-200" style={{ backgroundColor: hexCode.startsWith('#') ? hexCode : `#${hexCode}` }} />
                                                                    <Input className="w-24 h-10 rounded-xl text-xs font-mono bg-white border-slate-200 text-center focus:bg-white transition-colors shadow-sm min-w-0 font-normal" placeholder="#HEXCODE" {...form.register(`variants.${index}.hex_code`)} />
                                                                </div>
                                                                <div className="min-w-0 flex-1">
                                                                    <FormLabel className="text-xs font-semibold tracking-normal text-slate-500 ml-1 mb-2 block">Shade Designation</FormLabel>
                                                                    <Input className="rounded-xl h-14 bg-white border-slate-200 font-semibold text-slate-900 text-base focus:bg-white focus:ring-4 focus:ring-pink-600 transition-colors min-w-0 font-normal" placeholder="e.g. Midnight Velvet" {...form.register(`variants.${index}.title`)} />
                                                                </div>
                                                            </div>
                                                        </div>

                                                        {/* --- FIXED DIALOG MAPPING --- */}
                                                        <div className="lg:w-48 space-y-5">
                                                            <div className="flex items-center gap-2">
                                                                <div className="h-4 w-1 bg-slate-200 rounded-full" />
                                                                <h4 className="text-xs font-semibold tracking-normal text-slate-900">Media</h4>
                                                            </div>
                                                            <Dialog>
                                                                <DialogTrigger asChild>
                                                                    <button type="button" className={`group relative w-full h-24 rounded-xl border-2 border-dashed transition-colors duration-200 flex flex-col items-center justify-center gap-2 ${selectedImages.length > 0 ? 'border-slate-200 bg-slate-50/40 text-slate-700 shadow-sm' : 'border-slate-200 bg-slate-50 text-slate-500 hover:border-slate-200 hover:bg-white'}`}>
                                                                        {selectedImages.length > 0 ? (
                                                                            <><span className="text-2xl font-semibold tracking-normal leading-none">{selectedImages.length}</span><span className="text-xs font-semibold tracking-normal opacity-70">Assets Linked</span></>
                                                                        ) : (
                                                                            <><PlusCircle className="w-6 h-6 opacity-30 group-hover:opacity-100 transition-colors stroke-[1.5]" /><span className="text-xs font-semibold tracking-normal">Assign Gallery</span></>
                                                                        )}
                                                                    </button>
                                                                </DialogTrigger>
                                                                <DialogContent className="!fixed !inset-0 !m-0 !p-0 !max-w-none !w-screen !h-screen !translate-x-0 !translate-y-0 border-none rounded-none flex flex-col bg-white z-[9999] outline-none overflow-hidden">
                                                                    <div className="h-20 px-4 sm:px-6 flex items-center justify-between border-b border-slate-100 bg-white shrink-0">
                                                                        <div className="space-y-1">
                                                                            <DialogTitle className="text-xl font-semibold tracking-tight text-slate-900">Media Library</DialogTitle>
                                                                            <span className="text-xs font-semibold text-slate-700 tracking-normal">{selectedImages.length} Assets Linked</span>
                                                                        </div>
                                                                        <DialogClose asChild><Button variant="ghost" className="w-14 h-14 rounded-xl bg-slate-50 hover:bg-slate-900 hover:text-white transition-colors duration-300"><X className="w-6 h-6 stroke-[1.5]" /></Button></DialogClose>
                                                                    </div>
                                                                    <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-slate-50 custom-scrollbar">
                                                                        <div className="grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-8 w-full pb-32">
                                                                            {previews.map((url, imgIndex) => {
                                                                                const selectedIdx = selectedImages.indexOf(url);
                                                                                const isSelected = selectedIdx !== -1;
                                                                                return (
                                                                                    <button key={url} type="button" onClick={() => toggleVariantImage(index, url)} className="group relative w-full text-left">
                                                                                        <div className={`relative aspect-square rounded-2xl overflow-hidden transition-colors duration-200 ${isSelected ? 'ring-2 ring-pink-600 ring-offset-4 scale-[0.95] shadow-sm' : 'hover:shadow-sm shadow-sm border border-slate-100 bg-white'}`}>
                                                                                            <img src={url} className={`w-full h-full object-cover transition-colors duration-200 ${isSelected ? 'brightness-[0.3]' : ''}`} alt="preview" loading="lazy" />
                                                                                            <AnimatePresence>
                                                                                                {isSelected && (
                                                                                                    <motion.div initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.8 }} className="absolute inset-0 flex items-center justify-center">
                                                                                                        <div className="w-16 h-16 rounded-full bg-white flex items-center justify-center border-[4px] border-slate-200 shadow-sm">
                                                                                                            <span className="text-2xl font-semibold text-slate-700">{selectedIdx + 1}</span>
                                                                                                        </div>
                                                                                                    </motion.div>
                                                                                                )}
                                                                                            </AnimatePresence>
                                                                                        </div>
                                                                                    </button>
                                                                                )
                                                                            })}
                                                                        </div>
                                                                    </div>
                                                                    <div className="h-20 px-4 sm:px-6 border-t border-slate-100 bg-white flex items-center justify-end shrink-0">
                                                                        <DialogClose asChild><Button className="w-full px-5 h-10 sm:w-auto rounded-xl bg-slate-900 text-white text-xs font-semibold tracking-normal hover:bg-slate-900 transition-colors shadow-sm active:scale-95">Update Workspace</Button></DialogClose>
                                                                    </div>
                                                                </DialogContent>
                                                            </Dialog>
                                                        </div>

                                                        <div className="absolute top-4 right-4">
                                                            <Button type="button" variant="ghost" size="icon" onClick={() => remV(index)} className="text-slate-200 hover:text-rose-500 hover:bg-rose-50 rounded-xl h-12 w-12 transition-colors"><Trash2 className="w-5 h-5 stroke-[1.5]" /></Button>
                                                        </div>
                                                    </div>

                                                    <div className="pt-8 border-t border-slate-50">
                                                        <div className="grid min-w-0 grid-cols-2 gap-3 lg:grid-cols-5">
                                                            <div className="space-y-2"><FormLabel className="text-xs font-semibold tracking-normal text-slate-500 ml-1">Retail Price</FormLabel><div className="relative"><span className="absolute left-4 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-500">₹</span><Input className="rounded-xl h-10 font-semibold text-slate-900 bg-white border-slate-200 pl-8 focus:bg-white min-w-0 font-normal" value={form.watch(`variants.${index}.price`)} onChange={(e) => handleNumberChange(e.target.value, (v) => form.setValue(`variants.${index}.price`, v))} /></div></div>
                                                            <div className="space-y-2"><div className="flex justify-between px-1"><FormLabel className={`text-xs font-semibold tracking-normal ${isLowStock ? 'text-rose-500' : ''}`}>Stock Level</FormLabel>{isLowStock && <AlertTriangle className="w-4 h-4 text-rose-500 stroke-[1.5]" />}</div><Input className={`rounded-xl h-10 font-semibold border-slate-200 px-4 transition-colors  min-w-0 font-normal${isLowStock ? 'bg-rose-50 text-rose-600 min-w-0 font-normal' : 'bg-white text-slate-900 focus:bg-white min-w-0 font-normal'} min-w-0 font-normal`} value={form.watch(`variants.${index}.stock`)} onChange={(e) => handleNumberChange(e.target.value, (v) => form.setValue(`variants.${index}.stock`, v))} /></div>
                                                            <div className="space-y-2"><FormLabel className="text-xs font-semibold tracking-normal text-slate-500 ml-1">Discount Mode</FormLabel><Select onValueChange={(v) => form.setValue(`variants.${index}.discount_type`, v as any)} value={form.watch(`variants.${index}.discount_type`)}><SelectTrigger className="h-10 rounded-xl text-slate-900 bg-slate-50/50 border-none font-semibold text-xs tracking-normal focus:bg-white shadow-none"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">Standard</SelectItem><SelectItem value="percentage">Percentage %</SelectItem><SelectItem value="amount">Fixed Amount</SelectItem></SelectContent></Select></div>
                                                            <div className="space-y-2"><FormLabel className="text-xs font-semibold tracking-normal text-slate-500 ml-1">Reduction Value</FormLabel><Input className="rounded-xl h-10 text-slate-900 bg-white border-slate-200 px-4 font-semibold focus:bg-white min-w-0 font-normal" value={form.watch(`variants.${index}.discount_value`)} onChange={(e) => handleNumberChange(e.target.value, (v) => form.setValue(`variants.${index}.discount_value`, v))} /></div>
                                                            <div className="col-span-2 lg:col-span-1 space-y-2">
                                                                <FormLabel className="text-xs font-semibold tracking-normal text-slate-500 ml-1">Barcode</FormLabel>
                                                                <div className="flex items-center gap-1.5">
                                                                    <Input
                                                                        className="rounded-xl h-10 text-slate-900 bg-white border-slate-200 px-3 font-mono text-xs focus:bg-white min-w-0 font-normal"
                                                                        placeholder="Optional"
                                                                        value={form.watch(`variants.${index}.barcode`) || ""}
                                                                        onChange={(e) => form.setValue(`variants.${index}.barcode`, e.target.value, { shouldDirty: true })}
                                                                    />
                                                                    <BarcodeScanner
                                                                        facingMode="environment"
                                                                        modalTitle={`Scan Shade #${index + 1} Barcode`}
                                                                        triggerTitle="Scan shade barcode"
                                                                        triggerClassName="h-10 w-10 shrink-0 rounded-xl border border-slate-200 bg-white flex items-center justify-center text-slate-600 hover:bg-slate-900 hover:text-white transition-colors"
                                                                        onDetect={(code) => form.setValue(`variants.${index}.barcode`, code, { shouldDirty: true })}
                                                                    />
                                                                </div>
                                                            </div>
                                                        </div>
                                                    </div>
                                                </div>
                                            )
                                        })}
                                        <Button type="button" variant="outline" className="w-full border-2 border-dashed border-slate-100 h-20 rounded-xl font-semibold text-xs tracking-normal text-slate-400 hover:text-slate-700 hover:border-slate-200 hover:bg-slate-50/20 transition-colors duration-200" onClick={() => addV({ title: "", barcode: "", price: 0, stock: 0, discount_type: "none", discount_value: 0, hex_code: "#cbd5e1", variant_image_urls: [] })}><Plus className="w-5 h-5 mr-3 stroke-[1.5]" /> Append New Shade Entry</Button>
                                    </div>
                                ) : (
                                    <div className="py-10 px-4 text-center border-2 border-dashed border-slate-50 rounded-2xl bg-slate-50/20"><p className="text-xs font-semibold tracking-normal text-slate-400">Default Inventory Management Protocol</p></div>
                                )}
                            </CardContent>
                        </Card>
                    </div>

                    <div className="space-y-6">
                        {/* MASTER INVENTORY */}
                        {!hasVariants && (
                            <Card className="rounded-2xl border-blue-100 bg-blue-50/20 shadow-sm gap-0 py-0">
                                <CardHeader className="bg-blue-50/50 border-b border-blue-100"><CardTitle className="text-xs font-semibold tracking-normal text-blue-900 flex items-center gap-2"><IndianRupee className="w-4 h-4 stroke-[1.5]" /> Global Pricing</CardTitle></CardHeader>
                                <CardContent className="space-y-4 p-4 sm:p-5">
                                    <FormField control={form.control} name="base_price" render={({ field }) => <FormItem><FormLabel className="text-xs font-semibold tracking-normal text-slate-900">Retail Price</FormLabel><FormControl><Input className="h-10 rounded-xl bg-white border-blue-100 font-semibold text-slate-900 min-w-0 font-normal" type="text" value={field.value} onChange={(e) => handleNumberChange(e.target.value, field.onChange)} /></FormControl></FormItem>} />
                                    <FormField control={form.control} name="stock" render={({ field }) => <FormItem><FormLabel className="text-xs font-semibold tracking-normal text-slate-900">Total Units</FormLabel><FormControl><Input className="h-10 rounded-xl bg-white border-blue-100 font-semibold text-slate-900 min-w-0 font-normal" type="text" value={field.value} onChange={(e) => handleNumberChange(e.target.value, field.onChange)} /></FormControl></FormItem>} />
                                    <FormField
                                        control={form.control}
                                        name="default_barcode"
                                        render={({ field }) => (
                                            <FormItem>
                                                <FormLabel className="text-xs font-semibold tracking-normal text-slate-900">Barcode (Optional)</FormLabel>
                                                <div className="flex items-center gap-1.5">
                                                    <FormControl>
                                                        <Input
                                                            className="h-10 rounded-xl bg-white border-blue-100 font-mono text-xs text-slate-900 min-w-0 font-normal"
                                                            placeholder="Scan or enter barcode..."
                                                            value={field.value || ""}
                                                            onChange={(e) => field.onChange(e.target.value)}
                                                        />
                                                    </FormControl>
                                                    <BarcodeScanner
                                                        facingMode="environment"
                                                        modalTitle="Scan Product Barcode"
                                                        triggerTitle="Scan product barcode"
                                                        triggerClassName="h-10 w-10 shrink-0 rounded-xl border border-blue-200 bg-white flex items-center justify-center text-slate-600 hover:bg-slate-900 hover:text-white transition-colors"
                                                        onDetect={(code) => field.onChange(code)}
                                                    />
                                                </div>
                                            </FormItem>
                                        )}
                                    />
                                </CardContent>
                            </Card>
                        )}

                        {/* MASTER GALLERY */}
                        <Card className="rounded-2xl border-slate-200 shadow-sm overflow-hidden gap-0 py-0">
                            <CardHeader className="bg-slate-50 border-b p-4 sm:p-5"><CardTitle className="text-xs font-semibold text-slate-500 tracking-normal flex items-center gap-2"><ImageIcon className="w-4 h-4 stroke-[1.5]" /> Global Media Assets</CardTitle></CardHeader>
                            <CardContent className="space-y-4 p-4 sm:p-5">
                                <input type="file" ref={fileInputRef} multiple className="hidden" accept="image/*" onChange={handleImageChange} />
                                <div onClick={() => fileInputRef.current?.click()} className="border-2 border-dashed rounded-xl border-slate-200 p-10 flex flex-col items-center justify-center cursor-pointer hover:bg-slate-50 hover:border-slate-200 transition-colors group">
                                    <Upload className="w-6 h-6 text-slate-500 group-hover:text-slate-700 transition-colors stroke-[1.5]" />
                                    <p className="text-xs font-semibold mt-3 text-slate-500">Import Media</p>
                                </div>
                                <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
                                    <SortableContext items={previews} strategy={rectSortingStrategy}>
                                        <div className="grid grid-cols-2 gap-3">
                                            {previews.map((src, i) => <SortableImage key={src} url={src} index={i} onRemove={removeImage} />)}
                                        </div>
                                    </SortableContext>
                                </DndContext>
                            </CardContent>
                        </Card>

                        {/* CONCERNS */}
                        <Card className="rounded-2xl border-slate-200 shadow-sm overflow-hidden gap-0 py-0">
                            <CardHeader className="bg-slate-50 border-b p-4 sm:p-5">
                                <CardTitle className="text-xs font-semibold text-slate-500 tracking-normal flex items-center gap-2">
                                    Concerns
                                </CardTitle>
                            </CardHeader>
                            <CardContent className="p-4 space-y-1 max-h-[300px] overflow-y-auto">
                                {concerns.length === 0 ? (
                                    <p className="text-xs text-slate-500 text-center py-4 font-medium">No concerns available</p>
                                ) : (
                                    concerns.map((c) => {
                                        const checked = (form.watch("concern_ids") || []).includes(c.id)
                                        return (
                                            <label
                                                key={c.id}
                                                className={`flex items-center gap-3 px-3 py-2.5 rounded-xl cursor-pointer transition-colors ${checked ? "bg-rose-50/40" : "hover:bg-slate-50"}`}
                                            >
                                                <input
                                                    type="checkbox"
                                                    checked={checked}
                                                    onChange={() => {
                                                        const current = form.getValues("concern_ids") || []
                                                        if (current.includes(c.id)) {
                                                            form.setValue("concern_ids", current.filter(id => id !== c.id), { shouldDirty: true })
                                                        } else {
                                                            form.setValue("concern_ids", [...current, c.id], { shouldDirty: true })
                                                        }
                                                    }}
                                                    className="w-4 h-4 rounded border-slate-300 text-rose-500 focus:ring-rose-500/20"
                                                />
                                                <span className="text-xs font-semibold text-slate-700">{c.name}</span>
                                            </label>
                                        )
                                    })
                                )}
                            </CardContent>
                        </Card>
                    </div>
                </div>
            </form>
        </Form>
    )
}
