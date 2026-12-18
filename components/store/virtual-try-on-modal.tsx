"use client"

import { useState, useEffect, useRef, useMemo, useCallback } from "react"
import {
    X,
    Camera,
    ImageUp,
    Loader2,
    ScanFace,
    Columns2,
    SlidersHorizontal,
    ShoppingBag,
    Check,
    RefreshCw,
} from "lucide-react"
import {
    detectTryOnProfile,
    isValidTryOnHex,
    renderTryOnOverlay,
    type FaceLandmark,
    type TryOnProfile,
} from "@/lib/virtual-try-on"

export interface TryOnVariant {
    id: string
    title?: string | null
    hex_code?: string | null
    image_url?: string | null
    stock?: number | null
    price?: number | null
}

interface VirtualTryOnModalProps {
    open: boolean
    onClose: () => void
    productName: string
    brand?: string | null
    profile: TryOnProfile
    variants: TryOnVariant[]
    selectedVariantId?: string | null
    getVariantPrice: (variant: TryOnVariant) => { salePrice: number; mrp: number }
    onSelectVariant?: (variantId: string) => void
    onQuickAddVariant: (variant: TryOnVariant) => void
}

type SourceMode = "camera" | "photo"
type SplitMode = "single" | "before-after" | "compare"

const MEDIAPIPE_WASM_URL =
    "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.35/wasm"
const FACE_LANDMARKER_MODEL_URL =
    "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task"

interface FaceLandmarkerInstance {
    setOptions: (opts: { runningMode?: "IMAGE" | "VIDEO" }) => Promise<void>
    detect: (image: HTMLImageElement | HTMLCanvasElement) => { faceLandmarks?: FaceLandmark[][] }
    detectForVideo: (
        video: HTMLVideoElement,
        timestampMs: number
    ) => { faceLandmarks?: FaceLandmark[][] }
}

let cachedLandmarker: FaceLandmarkerInstance | null = null
let cachedRunningMode: "IMAGE" | "VIDEO" = "VIDEO"
let landmarkerInitPromise: Promise<FaceLandmarkerInstance> | null = null

async function loadFaceLandmarker(
    mode: "IMAGE" | "VIDEO"
): Promise<FaceLandmarkerInstance> {
    if (!cachedLandmarker) {
        if (!landmarkerInitPromise) {
            landmarkerInitPromise = (async () => {
                const vision = await import("@mediapipe/tasks-vision")
                const fileset = await vision.FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_URL)
                try {
                    const inst = await vision.FaceLandmarker.createFromOptions(fileset, {
                        baseOptions: {
                            modelAssetPath: FACE_LANDMARKER_MODEL_URL,
                            delegate: "GPU",
                        },
                        runningMode: mode,
                        numFaces: 1,
                        minFaceDetectionConfidence: 0.5,
                        minTrackingConfidence: 0.5,
                    })
                    cachedRunningMode = mode
                    cachedLandmarker = inst as unknown as FaceLandmarkerInstance
                    return cachedLandmarker
                } catch {
                    const inst = await vision.FaceLandmarker.createFromOptions(fileset, {
                        baseOptions: {
                            modelAssetPath: FACE_LANDMARKER_MODEL_URL,
                            delegate: "CPU",
                        },
                        runningMode: mode,
                        numFaces: 1,
                        minFaceDetectionConfidence: 0.5,
                        minTrackingConfidence: 0.5,
                    })
                    cachedRunningMode = mode
                    cachedLandmarker = inst as unknown as FaceLandmarkerInstance
                    return cachedLandmarker
                }
            })().catch((err) => {
                landmarkerInitPromise = null
                throw err
            })
        }
        cachedLandmarker = await landmarkerInitPromise
    }

    if (cachedRunningMode !== mode) {
        await cachedLandmarker.setOptions({ runningMode: mode })
        cachedRunningMode = mode
    }
    return cachedLandmarker
}

function smoothLandmarks(
    prev: FaceLandmark[] | null,
    next: FaceLandmark[],
    alpha = 0.65
): FaceLandmark[] {
    if (!prev || prev.length !== next.length) return next
    return next.map((pt, i) => ({
        x: prev[i].x + (pt.x - prev[i].x) * alpha,
        y: prev[i].y + (pt.y - prev[i].y) * alpha,
        z: pt.z,
    }))
}

export function VirtualTryOnModal({
    open,
    onClose,
    productName,
    brand,
    profile,
    variants,
    selectedVariantId,
    getVariantPrice,
    onSelectVariant,
    onQuickAddVariant,
}: VirtualTryOnModalProps) {
    const validVariants = useMemo(
        () => variants.filter((v) => isValidTryOnHex(v.hex_code)),
        [variants]
    )

    const initialPrimaryId = useMemo(() => {
        if (selectedVariantId && validVariants.some((v) => v.id === selectedVariantId)) {
            return selectedVariantId
        }
        return validVariants[0]?.id || ""
    }, [selectedVariantId, validVariants])

    const [primaryId, setPrimaryId] = useState(initialPrimaryId)
    const [compareId, setCompareId] = useState(
        () => validVariants.find((v) => v.id !== initialPrimaryId)?.id || initialPrimaryId
    )
    const [activeCompareSlot, setActiveCompareSlot] = useState<"left" | "right">("left")
    const [sourceMode, setSourceMode] = useState<SourceMode>("camera")
    const [splitMode, setSplitMode] = useState<SplitMode>("single")
    const [splitRatio, setSplitRatio] = useState(0.5)
    const [intensity, setIntensity] = useState(profile.defaultIntensity)
    const [loadingAI, setLoadingAI] = useState(false)
    const [cameraError, setCameraError] = useState("")
    const [faceDetected, setFaceDetected] = useState(true)
    const [justAdded, setJustAdded] = useState(false)

    // Photo mode state
    const [uploadedPhoto, setUploadedPhoto] = useState<HTMLImageElement | null>(null)
    const [photoLandmarks, setPhotoLandmarks] = useState<FaceLandmark[] | null>(null)

    const canvasRef = useRef<HTMLCanvasElement>(null)
    const videoRef = useRef<HTMLVideoElement | null>(null)
    const streamRef = useRef<MediaStream | null>(null)
    const rafRef = useRef<number | null>(null)
    const smoothedRef = useRef<FaceLandmark[] | null>(null)
    const lastVideoTimeRef = useRef<number>(-1)
    const lastTsRef = useRef<number>(0)
    const photoInputRef = useRef<HTMLInputElement>(null)
    const draggingSplitRef = useRef(false)

    const primaryVariant = useMemo(
        () => validVariants.find((v) => v.id === primaryId) || validVariants[0] || null,
        [validVariants, primaryId]
    )
    const compareVariant = useMemo(
        () => validVariants.find((v) => v.id === compareId) || primaryVariant,
        [validVariants, compareId, primaryVariant]
    )

    // Keep render config synced inside refs so the 60fps video loop reads latest state cleanly
    const renderConfigRef = useRef({
        zone: profile.zone,
        finish: profile.finish,
        primaryHex: primaryVariant?.hex_code || "",
        compareHex: compareVariant?.hex_code || null,
        intensity,
        splitMode,
        splitRatio,
    })

    useEffect(() => {
        renderConfigRef.current = {
            zone: profile.zone,
            finish: profile.finish,
            primaryHex: primaryVariant?.hex_code || "",
            compareHex: compareVariant?.hex_code || null,
            intensity,
            splitMode,
            splitRatio,
        }
    }, [profile.zone, profile.finish, primaryVariant, compareVariant, intensity, splitMode, splitRatio])

    const stopCamera = useCallback(() => {
        if (rafRef.current !== null) {
            cancelAnimationFrame(rafRef.current)
            rafRef.current = null
        }
        if (streamRef.current) {
            streamRef.current.getTracks().forEach((track) => track.stop())
            streamRef.current = null
        }
        if (videoRef.current) {
            videoRef.current.srcObject = null
        }
        smoothedRef.current = null
        lastVideoTimeRef.current = -1
    }, [])

    useEffect(() => {
        if (!open) {
            stopCamera()
            return
        }
        setIntensity(profile.defaultIntensity)
        setPrimaryId(initialPrimaryId)
    }, [open, initialPrimaryId, profile.defaultIntensity, stopCamera])

    // Live Camera + FaceLandmarker loop
    useEffect(() => {
        if (!open || sourceMode !== "camera") {
            stopCamera()
            return
        }

        let cancelled = false
        setCameraError("")
        setLoadingAI(true)

        const startLiveSession = async () => {
            try {
                if (typeof window !== "undefined" && !window.isSecureContext) {
                    throw new Error("Live camera requires HTTPS or localhost. Try Daylight Selfie photo instead.")
                }
                if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
                    throw new Error("Camera streaming is unavailable here. Use Daylight Selfie photo instead.")
                }

                const isPortrait = typeof window !== "undefined" && window.innerHeight > window.innerWidth
                const [landmarker, stream] = await Promise.all([
                    loadFaceLandmarker("VIDEO"),
                    navigator.mediaDevices
                        .getUserMedia({
                            video: {
                                facingMode: "user",
                                width: { ideal: isPortrait ? 720 : 1280 },
                                height: { ideal: isPortrait ? 1280 : 720 },
                            },
                            audio: false,
                        })
                        .catch(() => navigator.mediaDevices.getUserMedia({ video: true, audio: false })),
                ])

                if (cancelled) {
                    stream.getTracks().forEach((t) => t.stop())
                    return
                }

                streamRef.current = stream
                const video = videoRef.current || document.createElement("video")
                video.playsInline = true
                video.muted = true
                video.srcObject = stream
                videoRef.current = video
                await video.play()

                if (cancelled) return
                setLoadingAI(false)

                const tick = () => {
                    if (cancelled) return
                    const canvas = canvasRef.current
                    if (canvas && video.readyState >= 2 && video.videoWidth > 0) {
                        const vw = video.videoWidth
                        const vh = video.videoHeight
                        if (canvas.width !== vw || canvas.height !== vh) {
                            canvas.width = vw
                            canvas.height = vh
                        }

                        const ctx = canvas.getContext("2d")
                        if (ctx) {
                            // Draw mirrored selfie frame
                            ctx.save()
                            ctx.translate(vw, 0)
                            ctx.scale(-1, 1)
                            ctx.drawImage(video, 0, 0, vw, vh)
                            ctx.restore()

                            if (video.currentTime !== lastVideoTimeRef.current) {
                                lastVideoTimeRef.current = video.currentTime
                                const ts = Math.max(lastTsRef.current + 1, Math.round(performance.now()))
                                lastTsRef.current = ts
                                try {
                                    const res = landmarker.detectForVideo(video, ts)
                                    const raw = res.faceLandmarks?.[0]
                                    if (raw && raw.length >= 450) {
                                        smoothedRef.current = smoothLandmarks(smoothedRef.current, raw, 0.68)
                                        setFaceDetected(true)
                                    } else {
                                        smoothedRef.current = null
                                        setFaceDetected(false)
                                    }
                                } catch {
                                    // Keep last valid frame smoothly
                                }
                            }

                            const landmarks = smoothedRef.current
                            const cfg = renderConfigRef.current
                            if (landmarks && isValidTryOnHex(cfg.primaryHex)) {
                                renderTryOnOverlay(ctx, {
                                    width: vw,
                                    height: vh,
                                    landmarks,
                                    zone: cfg.zone,
                                    finish: cfg.finish,
                                    primaryHex: cfg.primaryHex,
                                    compareHex: cfg.compareHex,
                                    intensity: cfg.intensity,
                                    splitMode: cfg.splitMode,
                                    splitRatio: cfg.splitRatio,
                                    mirrored: true,
                                })
                            }
                        }
                    }
                    rafRef.current = requestAnimationFrame(tick)
                }

                rafRef.current = requestAnimationFrame(tick)
            } catch (err: unknown) {
                if (cancelled) return
                setLoadingAI(false)
                setCameraError(
                    err instanceof Error
                        ? err.message
                        : "Unable to open camera. You can upload a Daylight Selfie instead."
                )
            }
        }

        void startLiveSession()

        return () => {
            cancelled = true
            stopCamera()
        }
    }, [open, sourceMode, stopCamera])

    // Re-render uploaded selfie whenever shade, intensity, or split changes
    useEffect(() => {
        if (!open || sourceMode !== "photo" || !uploadedPhoto) return
        const canvas = canvasRef.current
        if (!canvas) return

        const maxDim = 1080
        const scale = Math.min(1, maxDim / Math.max(uploadedPhoto.naturalWidth, uploadedPhoto.naturalHeight))
        const w = Math.max(1, Math.round(uploadedPhoto.naturalWidth * scale))
        const h = Math.max(1, Math.round(uploadedPhoto.naturalHeight * scale))
        if (canvas.width !== w || canvas.height !== h) {
            canvas.width = w
            canvas.height = h
        }

        const ctx = canvas.getContext("2d")
        if (!ctx) return
        ctx.clearRect(0, 0, w, h)
        ctx.drawImage(uploadedPhoto, 0, 0, w, h)

        if (photoLandmarks && primaryVariant?.hex_code && isValidTryOnHex(primaryVariant.hex_code)) {
            renderTryOnOverlay(ctx, {
                width: w,
                height: h,
                landmarks: photoLandmarks,
                zone: profile.zone,
                finish: profile.finish,
                primaryHex: primaryVariant.hex_code,
                compareHex: compareVariant?.hex_code || null,
                intensity,
                splitMode,
                splitRatio,
                mirrored: false,
            })
        }
    }, [
        open,
        sourceMode,
        uploadedPhoto,
        photoLandmarks,
        primaryVariant,
        compareVariant,
        profile.zone,
        profile.finish,
        intensity,
        splitMode,
        splitRatio,
    ])

    const handleUploadPhoto = async (file: File | undefined) => {
        if (!file) return
        setSourceMode("photo")
        setCameraError("")
        setLoadingAI(true)
        setPhotoLandmarks(null)

        try {
            const url = URL.createObjectURL(file)
            const img = new Image()
            await new Promise<void>((resolve, reject) => {
                img.onload = () => resolve()
                img.onerror = () => reject(new Error("Unable to load photo"))
                img.src = url
            })
            URL.revokeObjectURL(url)
            setUploadedPhoto(img)

            const landmarker = await loadFaceLandmarker("IMAGE")
            const result = landmarker.detect(img)
            const detected = result.faceLandmarks?.[0] || null
            setPhotoLandmarks(detected)
            setFaceDetected(Boolean(detected))
            setLoadingAI(false)
        } catch (err: unknown) {
            setLoadingAI(false)
            setCameraError(err instanceof Error ? err.message : "Could not analyze photo")
        } finally {
            if (photoInputRef.current) photoInputRef.current.value = ""
        }
    }

    const updateSplitFromPointer = (clientX: number, rect: DOMRect) => {
        if (rect.width <= 0) return
        const ratio = Math.max(0.08, Math.min(0.92, (clientX - rect.left) / rect.width))
        setSplitRatio(ratio)
    }

    const handleSelectSwatch = (v: TryOnVariant) => {
        if (splitMode === "compare" && activeCompareSlot === "right") {
            setCompareId(v.id)
            return
        }
        setPrimaryId(v.id)
        onSelectVariant?.(v.id)
    }

    if (!open) return null

    const activePricing = primaryVariant ? getVariantPrice(primaryVariant) : null
    const primaryStock = Number(primaryVariant?.stock ?? 0)
    const isOOS = !primaryVariant || primaryStock <= 0
    const zoneLabel =
        profile.zone === "lip" ? "Lips" : profile.zone === "cheek" ? "Cheeks" : "Eyes"
    const finishLabel = profile.finish.charAt(0).toUpperCase() + profile.finish.slice(1)

    return (
        <div
            role="dialog"
            aria-modal="true"
            aria-label={`Virtual Try On for ${productName}`}
            className="fixed inset-0 h-[100dvh] w-screen z-[999] bg-black flex flex-col overflow-hidden text-white"
        >
            <input
                ref={photoInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => handleUploadPhoto(e.target.files?.[0])}
            />

            {/* Header (floating transparent on mobile full-screen, solid bar on desktop) */}
            <div className="absolute top-0 inset-x-0 z-30 md:relative flex items-center justify-between px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 bg-gradient-to-b from-black/80 via-black/45 to-transparent md:bg-none md:bg-zinc-950/90 md:border-b md:border-white/10 shrink-0 gap-3">
                <div className="min-w-0">
                    <div className="flex items-center gap-2">
                        <span className="inline-flex items-center gap-1 rounded-full bg-black/50 md:bg-[#fc2779]/20 backdrop-blur-md border border-white/15 md:border-[#fc2779]/40 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-pink-300">
                            <ScanFace className="w-3 h-3" />
                            {zoneLabel} · {finishLabel}
                        </span>
                        {brand && (
                            <span className="text-[11px] font-semibold text-white/75 md:text-white/50 truncate drop-shadow">{brand}</span>
                        )}
                    </div>
                    <h2 className="text-sm font-bold text-white truncate mt-0.5 drop-shadow">{productName}</h2>
                </div>

                <button
                    type="button"
                    onClick={onClose}
                    aria-label="Close virtual try on"
                    className="w-9 h-9 rounded-full bg-black/50 backdrop-blur-md border border-white/15 md:border-transparent md:bg-white/10 hover:bg-white/20 flex items-center justify-center shrink-0 transition-colors"
                >
                    <X className="w-4 h-4 text-white" />
                </button>
            </div>

            {/* Viewport (full 100dvh edge-to-edge on mobile) */}
            <div
                className="relative flex-1 h-full w-full bg-black md:bg-zinc-950 flex items-center justify-center overflow-hidden select-none"
                onPointerDown={(e) => {
                    if (splitMode !== "before-after") return
                    draggingSplitRef.current = true
                    updateSplitFromPointer(e.clientX, e.currentTarget.getBoundingClientRect())
                }}
                onPointerMove={(e) => {
                    if (!draggingSplitRef.current || splitMode !== "before-after") return
                    updateSplitFromPointer(e.clientX, e.currentTarget.getBoundingClientRect())
                }}
                onPointerUp={() => {
                    draggingSplitRef.current = false
                }}
                onPointerCancel={() => {
                    draggingSplitRef.current = false
                }}
            >
                <canvas
                    ref={canvasRef}
                    className={
                        sourceMode === "camera"
                            ? "w-full h-full object-cover md:object-contain"
                            : "max-h-full max-w-full w-auto h-full object-contain"
                    }
                />

                {/* Top Floating Source + Mode Bar */}
                <div className="absolute top-[max(4.4rem,calc(env(safe-area-inset-top)+3.6rem))] md:top-3 inset-x-3 z-20 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
                    <div className="inline-flex rounded-full bg-black/60 backdrop-blur-md border border-white/15 p-1 gap-1 pointer-events-auto">
                        <button
                            type="button"
                            onClick={() => setSourceMode("camera")}
                            className={`h-7 px-3 rounded-full text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors ${
                                sourceMode === "camera"
                                    ? "bg-[#fc2779] text-white"
                                    : "text-white/75 hover:text-white"
                            }`}
                        >
                            <Camera className="w-3.5 h-3.5" />
                            Live
                        </button>
                        <button
                            type="button"
                            onClick={() => photoInputRef.current?.click()}
                            className={`h-7 px-3 rounded-full text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors ${
                                sourceMode === "photo"
                                    ? "bg-[#fc2779] text-white"
                                    : "text-white/75 hover:text-white"
                            }`}
                        >
                            <ImageUp className="w-3.5 h-3.5" />
                            {uploadedPhoto ? "Change Photo" : "Daylight Selfie"}
                        </button>
                    </div>

                    <div className="inline-flex rounded-full bg-black/60 backdrop-blur-md border border-white/15 p-1 gap-1 pointer-events-auto">
                        {(
                            [
                                { id: "single", label: "Single" },
                                { id: "before-after", label: "Before / After" },
                                ...(validVariants.length > 1 ? [{ id: "compare", label: "Compare 2" }] : []),
                            ] as { id: SplitMode; label: string }[]
                        ).map((tab) => (
                            <button
                                key={tab.id}
                                type="button"
                                onClick={() => setSplitMode(tab.id)}
                                className={`h-7 px-2.5 rounded-full text-[11px] font-semibold transition-colors ${
                                    splitMode === tab.id
                                        ? "bg-white text-slate-950"
                                        : "text-white/75 hover:text-white"
                                }`}
                            >
                                {tab.label}
                            </button>
                        ))}
                    </div>
                </div>

                {/* Before/After Interactive Split Line */}
                {splitMode === "before-after" && !loadingAI && !cameraError && (
                    <div
                        className="absolute inset-y-0 z-10 pointer-events-none"
                        style={{ left: `${splitRatio * 100}%` }}
                    >
                        <div className="w-0.5 h-full bg-white/90 shadow-[0_0_8px_rgba(0,0,0,0.6)]" />
                        <div className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-8 h-8 rounded-full bg-white text-slate-900 shadow-lg flex items-center justify-center">
                            <Columns2 className="w-4 h-4" />
                        </div>
                        <span className="absolute bottom-[215px] md:bottom-4 right-3 rounded-full bg-black/65 px-2.5 py-0.5 text-[10px] font-semibold text-white">
                            Before
                        </span>
                        <span className="absolute bottom-[215px] md:bottom-4 left-3 rounded-full bg-[#fc2779]/90 px-2.5 py-0.5 text-[10px] font-semibold text-white">
                            After
                        </span>
                    </div>
                )}

                {/* Compare 2 Shades Labels */}
                {splitMode === "compare" && !loadingAI && !cameraError && (
                    <div className="absolute bottom-[215px] md:bottom-3 inset-x-4 z-20 flex items-center justify-between gap-2 pointer-events-none">
                        <button
                            type="button"
                            onClick={() => setActiveCompareSlot("left")}
                            className={`pointer-events-auto rounded-full px-3 py-1 text-[11px] font-semibold border backdrop-blur-md flex items-center gap-1.5 ${
                                activeCompareSlot === "left"
                                    ? "bg-black/80 border-[#fc2779] text-white"
                                    : "bg-black/55 border-white/20 text-white/75"
                            }`}
                        >
                            {primaryVariant?.hex_code && (
                                <span
                                    className="w-2.5 h-2.5 rounded-full border border-white/50"
                                    style={{ backgroundColor: primaryVariant.hex_code }}
                                />
                            )}
                            Left: {primaryVariant?.title || "Shade A"}
                        </button>
                        <button
                            type="button"
                            onClick={() => setActiveCompareSlot("right")}
                            className={`pointer-events-auto rounded-full px-3 py-1 text-[11px] font-semibold border backdrop-blur-md flex items-center gap-1.5 ${
                                activeCompareSlot === "right"
                                    ? "bg-black/80 border-[#fc2779] text-white"
                                    : "bg-black/55 border-white/20 text-white/75"
                            }`}
                        >
                            {compareVariant?.hex_code && (
                                <span
                                    className="w-2.5 h-2.5 rounded-full border border-white/50"
                                    style={{ backgroundColor: compareVariant.hex_code }}
                                />
                            )}
                            Right: {compareVariant?.title || "Shade B"}
                        </button>
                    </div>
                )}

                {/* No face warning pill */}
                {!loadingAI && !cameraError && !faceDetected && (
                    <div className="absolute bottom-[230px] md:bottom-14 left-1/2 -translate-x-1/2 z-20 rounded-full bg-black/75 border border-white/15 px-4 py-1.5 text-xs font-medium text-white/90 whitespace-nowrap">
                        Center your face in good light
                    </div>
                )}

                {/* AI / Camera Loading */}
                {loadingAI && (
                    <div className="absolute inset-0 z-30 bg-zinc-950/90 flex flex-col items-center justify-center gap-3 text-white/80">
                        <Loader2 className="w-8 h-8 animate-spin text-[#fc2779]" />
                        <p className="text-xs font-medium">
                            {sourceMode === "camera"
                                ? "Preparing face mesh try-on..."
                                : "Detecting facial landmarks..."}
                        </p>
                    </div>
                )}

                {/* Camera Unavailable Fallback */}
                {cameraError && (
                    <div className="absolute inset-0 z-30 bg-zinc-950/95 flex flex-col items-center justify-center gap-3 p-6 text-center">
                        <Camera className="w-10 h-10 text-[#fc2779]" />
                        <p className="text-sm font-semibold text-white">Camera Unavailable</p>
                        <p className="text-xs text-white/70 max-w-xs leading-relaxed">{cameraError}</p>
                        <div className="flex flex-wrap items-center justify-center gap-2 mt-2">
                            <button
                                type="button"
                                onClick={() => {
                                    setCameraError("")
                                    setSourceMode("camera")
                                }}
                                className="h-10 px-4 rounded-full bg-white/10 border border-white/15 text-xs font-semibold text-white hover:bg-white/20 inline-flex items-center gap-1.5"
                            >
                                <RefreshCw className="w-3.5 h-3.5" />
                                Retry Camera
                            </button>
                            <button
                                type="button"
                                onClick={() => photoInputRef.current?.click()}
                                className="h-10 px-5 rounded-full bg-[#fc2779] text-xs font-semibold text-white hover:bg-pink-500 inline-flex items-center gap-1.5"
                            >
                                <ImageUp className="w-3.5 h-3.5" />
                                Upload Daylight Selfie
                            </button>
                        </div>
                    </div>
                )}
            </div>

            {/* Bottom Controls: Floating gradient over full-screen camera on mobile, docked on desktop */}
            <div className="absolute bottom-0 inset-x-0 z-30 md:relative bg-gradient-to-t from-black/95 via-black/75 to-transparent md:bg-none md:bg-zinc-950 md:border-t md:border-white/10 px-4 pt-6 md:pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] space-y-3 shrink-0">
                {/* Intensity Slider */}
                <div className="flex items-center gap-3">
                    <SlidersHorizontal className="w-3.5 h-3.5 text-white/50 shrink-0" />
                    <span className="text-[11px] font-medium text-white/60 w-10">Sheer</span>
                    <input
                        type="range"
                        min={0.25}
                        max={0.95}
                        step={0.05}
                        value={intensity}
                        onChange={(e) => setIntensity(parseFloat(e.target.value))}
                        aria-label="Shade intensity"
                        className="flex-1 accent-[#fc2779] h-1.5 rounded-lg cursor-pointer"
                    />
                    <span className="text-[11px] font-medium text-white/60 w-8 text-right">Bold</span>
                </div>

                {/* Shade Swatch Carousel */}
                <div className="flex gap-2.5 overflow-x-auto no-scrollbar pb-1">
                    {validVariants.map((v) => {
                        const isPrimary = v.id === primaryVariant?.id
                        const isCompare = splitMode === "compare" && v.id === compareVariant?.id
                        const vOOS = v.stock != null && Number(v.stock) <= 0
                        return (
                            <button
                                key={v.id}
                                type="button"
                                onClick={() => handleSelectSwatch(v)}
                                className="flex flex-col items-center gap-1 shrink-0 max-w-[68px]"
                            >
                                <div
                                    className={`relative w-9 h-9 rounded-full border-2 transition-all ${
                                        isPrimary || isCompare
                                            ? "border-[#fc2779] scale-110 shadow-[0_0_0_2px_rgba(252,39,121,0.35)]"
                                            : "border-white/25 hover:border-white/60"
                                    }`}
                                    style={{ backgroundColor: v.hex_code || "#fc2779" }}
                                >
                                    {vOOS && (
                                        <span className="absolute inset-0 rounded-full bg-black/45 flex items-center justify-center text-[9px] font-bold text-white">
                                            OOS
                                        </span>
                                    )}
                                </div>
                                <span
                                    className={`text-[10px] leading-tight text-center line-clamp-1 ${
                                        isPrimary || isCompare ? "text-white font-semibold" : "text-white/60"
                                    }`}
                                >
                                    {v.title || "Shade"}
                                </span>
                            </button>
                        )
                    })}
                </div>

                {/* Selected Shade + Add to Bag CTA */}
                {primaryVariant && activePricing && (
                    <div className="flex items-center justify-between gap-3 pt-1">
                        <div className="min-w-0">
                            <div className="text-xs font-semibold text-white truncate">
                                {primaryVariant.title || "Selected Shade"}
                            </div>
                            <div className="flex items-baseline gap-1.5">
                                <span className="text-sm font-black text-white">
                                    ₹{Math.round(activePricing.salePrice).toLocaleString()}
                                </span>
                                {activePricing.mrp > activePricing.salePrice && (
                                    <span className="text-[11px] text-white/40 line-through">
                                        ₹{Math.round(activePricing.mrp).toLocaleString()}
                                    </span>
                                )}
                            </div>
                        </div>

                        <button
                            type="button"
                            disabled={isOOS}
                            onClick={() => {
                                onQuickAddVariant(primaryVariant)
                                setJustAdded(true)
                                setTimeout(() => setJustAdded(false), 1600)
                            }}
                            className={`h-10 px-5 rounded-full text-xs font-bold inline-flex items-center gap-2 shrink-0 transition-colors ${
                                justAdded
                                    ? "bg-emerald-600 text-white"
                                    : "bg-[#fc2779] hover:bg-pink-500 text-white disabled:opacity-40 disabled:pointer-events-none"
                            }`}
                        >
                            {justAdded ? (
                                <>
                                    <Check className="w-4 h-4" />
                                    Added
                                </>
                            ) : (
                                <>
                                    <ShoppingBag className="w-4 h-4" />
                                    {isOOS ? "Out of Stock" : "Add to Bag"}
                                </>
                            )}
                        </button>
                    </div>
                )}
            </div>
        </div>
    )
}

export { detectTryOnProfile }
