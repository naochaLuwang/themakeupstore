"use client"

import { useState, useEffect, useRef, useMemo, useCallback, type CSSProperties } from "react"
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
    Maximize2,
    Minimize2,
    Download,
    Square,
    Layers,
    ChevronDown,
    ChevronUp,
    type LucideIcon,
} from "lucide-react"
import {
    LandmarkPhysicsFilter,
    buildTryOnGLParams,
    detectTryOnProfile,
    isValidTryOnHex,
    renderTryOnOverlay,
    type FaceLandmark,
    type TryOnProfile,
} from "@/lib/virtual-try-on"
import { TryOnGLCompositor } from "@/lib/try-on-gl"
import { Capacitor } from "@capacitor/core"
import { startFaceWorker, type FaceWorkerClient } from "@/lib/face-worker-client"
import { FACE_LANDMARKER_MODEL_URL, MEDIAPIPE_WASM_URL } from "@/lib/face-model"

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

// Live overlay is drawn at this width; the canvas CSS-scales it up. Cuts per-frame blur/readback cost a lot.
const PROCESS_MAX_W = 540
// Android WebView: smaller processing and throttled face detection keep the UI thread responsive
const NATIVE_PROCESS_MAX_W = 360
const NATIVE_DETECT_INTERVAL_MS = 50
// Full view fills the screen, but the face is never zoomed more than this times the uncropped size
const CAMERA_MAX_ZOOM = 1.6

type SourceMode = "camera" | "photo"
type SplitMode = "single" | "before-after" | "compare"
type CameraFit = "cover" | "contain"

interface RenderedRect {
    left: number
    top: number
    width: number
    height: number
}

function getRenderedMediaRect(
    containerWidth: number,
    containerHeight: number,
    mediaWidth: number,
    mediaHeight: number,
    fit: CameraFit
): RenderedRect {
    if (containerWidth <= 0 || containerHeight <= 0 || mediaWidth <= 0 || mediaHeight <= 0) {
        return { left: 0, top: 0, width: containerWidth, height: containerHeight }
    }
    const scale =
        fit === "cover"
            ? Math.max(containerWidth / mediaWidth, containerHeight / mediaHeight)
            : Math.min(containerWidth / mediaWidth, containerHeight / mediaHeight)
    const width = mediaWidth * scale
    const height = mediaHeight * scale
    return {
        left: (containerWidth - width) * 0.5,
        top: (containerHeight - height) * 0.5,
        width,
        height,
    }
}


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
    const [panelOpen, setPanelOpen] = useState(true)
    const [panelHeight, setPanelHeight] = useState(0)
    const bottomPanelRef = useRef<HTMLDivElement>(null)

    // Photo mode state
    const [uploadedPhoto, setUploadedPhoto] = useState<HTMLImageElement | null>(null)
    const [photoLandmarks, setPhotoLandmarks] = useState<FaceLandmark[] | null>(null)

    const canvasRef = useRef<HTMLCanvasElement>(null)
    const glCanvasRef = useRef<HTMLCanvasElement>(null)
    const compositorRef = useRef<TryOnGLCompositor | null>(null)
    const maskCanvasRef = useRef<HTMLCanvasElement | null>(null)
    const sampleCanvasRef = useRef<HTMLCanvasElement | null>(null)
    const stageRef = useRef<HTMLDivElement>(null)
    const videoRef = useRef<HTMLVideoElement | null>(null)
    const streamRef = useRef<MediaStream | null>(null)
    const rafRef = useRef<number | null>(null)
    const physicsFilterRef = useRef<LandmarkPhysicsFilter | null>(null)
    const detectClientRef = useRef<FaceWorkerClient | null>(null)
    // Last two detections, blended per display frame so the overlay glides between ~30fps detections
    const interpRef = useRef<{
        prev: FaceLandmark[] | null
        curr: FaceLandmark[] | null
        prevT: number
        currT: number
        out: FaceLandmark[]
    }>({ prev: null, curr: null, prevT: 0, currT: 0, out: [] })
    const trackingRef = useRef<{ landmarks: FaceLandmark[] | null; opacity: number }>({
        landmarks: null,
        opacity: 0,
    })
    const lastDetectedRef = useRef<boolean>(true)
    const lastVideoTimeRef = useRef<number>(-1)
    const lastTsRef = useRef<number>(0)
    const mediaDimsRef = useRef<{ w: number; h: number }>({ w: 0, h: 0 })
    const photoInputRef = useRef<HTMLInputElement>(null)
    const draggingSplitRef = useRef(false)
    const userChoseFitRef = useRef(false)
    const backdropRef = useRef<HTMLCanvasElement>(null)
    const [cameraFit, setCameraFit] = useState<CameraFit>("cover")
    const [containedBox, setContainedBox] = useState<RenderedRect | null>(null)
    const [frameSize, setFrameSize] = useState<{ w: number; h: number } | null>(null)
    const [viewport, setViewport] = useState({ w: 0, h: 0 })

    useEffect(() => {
        if (!open) return
        const update = () => setViewport({ w: window.innerWidth, h: window.innerHeight })
        update()
        window.addEventListener("resize", update)
        return () => window.removeEventListener("resize", update)
    }, [open])

    const effectiveFit: CameraFit = useMemo(() => {
        if (sourceMode !== "camera") return "contain"
        if (typeof window !== "undefined" && window.innerWidth >= 768) return "contain"
        return cameraFit
    }, [sourceMode, cameraFit])

    // Ref keeps syncContainedBox stable so fit changes never restart the camera effect
    const effectiveFitRef = useRef<CameraFit>(effectiveFit)
    effectiveFitRef.current = effectiveFit

    const syncContainedBox = useCallback(() => {
        const stage = stageRef.current
        const canvas = glCanvasRef.current ?? canvasRef.current
        if (!stage || !canvas || canvas.width <= 0 || canvas.height <= 0) return
        const sRect = stage.getBoundingClientRect()
        const cRect = canvas.getBoundingClientRect()
        const rect = getRenderedMediaRect(
            cRect.width,
            cRect.height,
            canvas.width,
            canvas.height,
            effectiveFitRef.current
        )
        setContainedBox({
            left: cRect.left - sRect.left + rect.left,
            top: cRect.top - sRect.top + rect.top,
            width: rect.width,
            height: rect.height,
        })
    }, [])

    useEffect(() => {
        if (!open) return
        syncContainedBox()
        const handleResize = () => syncContainedBox()
        window.addEventListener("resize", handleResize)
        return () => window.removeEventListener("resize", handleResize)
    }, [open, effectiveFit, syncContainedBox])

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
        physicsFilterRef.current?.reset()
        detectClientRef.current?.terminate()
        detectClientRef.current = null
        compositorRef.current?.dispose()
        compositorRef.current = null
        trackingRef.current = { landmarks: null, opacity: 0 }
        interpRef.current = { prev: null, curr: null, prevT: 0, currT: 0, out: [] }
        lastDetectedRef.current = true
        lastVideoTimeRef.current = -1
        mediaDimsRef.current = { w: 0, h: 0 }
    }, [])

    // Track bottom panel height so floating labels sit just above it (no hardcoded offsets)
    useEffect(() => {
        const el = bottomPanelRef.current
        if (!open || !el) return
        const update = () => setPanelHeight(el.offsetHeight)
        update()
        const ro = new ResizeObserver(update)
        ro.observe(el)
        return () => ro.disconnect()
    }, [open])

    useEffect(() => {
        if (!open) {
            stopCamera()
            return
        }
        userChoseFitRef.current = false
        setCameraFit("cover")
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
            let workerPromise: Promise<FaceWorkerClient | null> = Promise.resolve(null)
            try {
                if (typeof window !== "undefined" && !window.isSecureContext) {
                    throw new Error("Live camera requires HTTPS or localhost. Try Daylight Selfie photo instead.")
                }
                if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
                    throw new Error("Camera streaming is unavailable here. Use Daylight Selfie photo instead.")
                }

                const isPortrait = typeof window !== "undefined" && window.innerHeight > window.innerWidth

                // Shared by the worker and the main-thread fallback
                const applyDetection = (raw: FaceLandmark[] | null | undefined, nowMs: number) => {
                    const filtered = physicsFilterRef.current!.update(raw, nowMs)
                    trackingRef.current = { landmarks: filtered.landmarks, opacity: filtered.opacity }
                    const ip = interpRef.current
                    if (filtered.landmarks) {
                        ip.prev = ip.curr
                        ip.prevT = ip.currT
                        ip.curr = filtered.landmarks
                        ip.currT = nowMs
                    } else {
                        ip.prev = null
                        ip.curr = null
                    }
                    if (filtered.detected !== lastDetectedRef.current) {
                        lastDetectedRef.current = filtered.detected
                        setFaceDetected(filtered.detected)
                    }
                }

                workerPromise = startFaceWorker(applyDetection)
                const [worker, stream] = await Promise.all([
                    workerPromise.catch(() => null),
                    navigator.mediaDevices
                        .getUserMedia({
                            video: {
                                facingMode: "user",
                                width: { ideal: isPortrait ? 720 : 1280 },
                                height: { ideal: isPortrait ? 1280 : 720 },
                                // Asking for a portrait aspect stops Android from sending a landscape frame that gets cropped (zoomed) on a phone
                                aspectRatio: { ideal: isPortrait ? 9 / 16 : 16 / 9 },
                                frameRate: { ideal: 30, max: 30 },
                            },
                            audio: false,
                        })
                        .catch(() =>
                            navigator.mediaDevices.getUserMedia({
                                video: { facingMode: "user" },
                                audio: false,
                            })
                        )
                        .catch(() => navigator.mediaDevices.getUserMedia({ video: true, audio: false })),
                ])

                if (cancelled) {
                    stream.getTracks().forEach((t) => t.stop())
                    worker?.terminate()
                    return
                }

                // Main-thread detector only when the worker is unavailable
                const landmarker = worker ? null : await loadFaceLandmarker("VIDEO")
                detectClientRef.current = worker

                // Reset hardware digital zoom to widest 1x FOV if supported by the device camera
                const [videoTrack] = stream.getVideoTracks()
                if (videoTrack && typeof videoTrack.getCapabilities === "function") {
                    try {
                        const caps = videoTrack.getCapabilities() as MediaTrackCapabilities & {
                            zoom?: { min?: number; max?: number }
                        }
                        if (typeof caps?.zoom?.min === "number") {
                            await videoTrack.applyConstraints({
                                advanced: [{ zoom: caps.zoom.min } as MediaTrackConstraintSet],
                            })
                        }
                    } catch {
                        // Hardware does not expose adjustable zoom; safe to ignore
                    }
                }

                if (!physicsFilterRef.current) {
                    physicsFilterRef.current = new LandmarkPhysicsFilter()
                } else {
                    physicsFilterRef.current.reset()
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

                const glCanvas = glCanvasRef.current
                if (glCanvas && !compositorRef.current) {
                    compositorRef.current = TryOnGLCompositor.create(glCanvas)
                }

                // Lighting samples only read a small mirrored frame every 16 frames (getImageData is the expensive part)
                const getSampleCtx = () => {
                    const s = sampleCanvasRef.current ?? (sampleCanvasRef.current = document.createElement("canvas"))
                    const pw = Math.min(video.videoWidth, Capacitor.isNativePlatform() ? NATIVE_PROCESS_MAX_W : PROCESS_MAX_W)
                    const ph = Math.round((pw * video.videoHeight) / video.videoWidth)
                    if (s.width !== pw || s.height !== ph) {
                        s.width = pw
                        s.height = ph
                    }
                    const sctx = s.getContext("2d", { willReadFrequently: true })!
                    sctx.save()
                    sctx.setTransform(-1, 0, 0, 1, pw, 0)
                    sctx.drawImage(video, 0, 0, pw, ph)
                    sctx.restore()
                    return sctx
                }

                const isNative = Capacitor.isNativePlatform()
                const maxW = isNative ? NATIVE_PROCESS_MAX_W : PROCESS_MAX_W
                let lastDetectMs = 0

                const tick = () => {
                    if (cancelled) return
                    const canvas = glCanvasRef.current
                    if (canvas && video.readyState >= 2 && video.videoWidth > 0) {
                        const vw = video.videoWidth
                        const vh = video.videoHeight
                        const pw = Math.min(vw, maxW)
                        const ph = Math.round((pw * vh) / vw)
                        if (canvas.width !== pw || canvas.height !== ph) {
                            canvas.width = pw
                            canvas.height = ph
                        }
                        const backdrop = backdropRef.current
                        if (backdrop && backdrop.width !== 160) {
                            backdrop.width = 160
                            backdrop.height = Math.round((160 * vh) / vw)
                        }
                        if (mediaDimsRef.current.w !== vw || mediaDimsRef.current.h !== vh) {
                            mediaDimsRef.current = { w: vw, h: vh }
                            setFrameSize({ w: vw, h: vh })
                            // Mobile stays full screen by default; the Wide button is the only way to switch
                            syncContainedBox()
                        }

                        // Detect on the new decoded frame BEFORE drawing so video & overlay share exact frame timing
                        const detectNow = performance.now()
                        if (
                            video.currentTime !== lastVideoTimeRef.current &&
                            detectNow - lastDetectMs >= (isNative ? NATIVE_DETECT_INTERVAL_MS : 0)
                        ) {
                            lastVideoTimeRef.current = video.currentTime
                            lastDetectMs = detectNow
                            const worker = detectClientRef.current
                            if (worker) {
                                // Non-blocking: result arrives later via applyDetection
                                worker.detect(video, detectNow)
                            } else if (landmarker) {
                                try {
                                    const ts = Math.max(lastTsRef.current + 1, Math.round(detectNow))
                                    lastTsRef.current = ts
                                    const res = landmarker.detectForVideo(video, ts)
                                    applyDetection(res.faceLandmarks?.[0], detectNow)
                                } catch {
                                    // Keep last valid frame smoothly
                                }
                            }
                        }

                        if (backdrop && effectiveFitRef.current === "contain" && !isNative) {
                            backdrop.getContext("2d")?.drawImage(video, 0, 0, backdrop.width, backdrop.height)
                        }

                        const { landmarks: tracked, opacity } = trackingRef.current
                        const cfg = renderConfigRef.current
                        let landmarks = tracked
                        const ip = interpRef.current
                        if (tracked && ip.prev && ip.curr && ip.prev.length === tracked.length) {
                            // Blend previous -> latest detection by display time (clamped; holds at latest)
                            const span = Math.max(1, ip.currT - ip.prevT)
                            const s = Math.min(1, Math.max(0, (performance.now() - ip.prevT) / span))
                            const out = ip.out.length === tracked.length ? ip.out : (ip.out = tracked.map(() => ({ x: 0, y: 0, z: 0 })))
                            for (let i = 0; i < tracked.length; i++) {
                                const a = ip.prev[i]
                                const b = ip.curr[i]
                                out[i].x = a.x + (b.x - a.x) * s
                                out[i].y = a.y + (b.y - a.y) * s
                                out[i].z = (a.z ?? 0) + ((b.z ?? 0) - (a.z ?? 0)) * s
                            }
                            landmarks = out
                        }
                        const live = Boolean(landmarks) && opacity > 0.01 && isValidTryOnHex(cfg.primaryHex)

                        const compositor = compositorRef.current
                        if (compositor) {
                            // GPU path: frame + makeup composited in one shader pass
                            const params =
                                live && landmarks
                                    ? buildTryOnGLParams(
                                          {
                                              width: pw,
                                              height: ph,
                                              landmarks,
                                              zone: cfg.zone,
                                              finish: cfg.finish,
                                              primaryHex: cfg.primaryHex,
                                              compareHex: cfg.compareHex,
                                              intensity: cfg.intensity,
                                              splitMode: cfg.splitMode,
                                              splitRatio: cfg.splitRatio,
                                              mirrored: true,
                                              opacity,
                                          },
                                          maskCanvasRef.current ?? (maskCanvasRef.current = document.createElement("canvas")),
                                          getSampleCtx
                                      )
                                    : null
                            compositor.render(video, maskCanvasRef.current!, pw, ph, params)
                        } else {
                            // 2D fallback for browsers without WebGL2
                            const ctx = canvas.getContext("2d")
                            if (ctx) {
                                ctx.save()
                                ctx.translate(pw, 0)
                                ctx.scale(-1, 1)
                                ctx.drawImage(video, 0, 0, pw, ph)
                                ctx.restore()
                                if (live && landmarks) {
                                    renderTryOnOverlay(ctx, {
                                        width: pw,
                                        height: ph,
                                        landmarks,
                                        zone: cfg.zone,
                                        finish: cfg.finish,
                                        primaryHex: cfg.primaryHex,
                                        compareHex: cfg.compareHex,
                                        intensity: cfg.intensity,
                                        splitMode: cfg.splitMode,
                                        splitRatio: cfg.splitRatio,
                                        mirrored: true,
                                        opacity,
                                    })
                                }
                            }
                        }
                    }
                    rafRef.current = requestAnimationFrame(tick)
                }

                rafRef.current = requestAnimationFrame(tick)
            } catch (err: unknown) {
                void workerPromise.then((w) => w?.terminate())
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
    }, [open, sourceMode, stopCamera, syncContainedBox])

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
        syncContainedBox()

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
        syncContainedBox,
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
        const canvas = glCanvasRef.current ?? canvasRef.current
        if (canvas && canvas.width > 0 && canvas.height > 0) {
            const cRect = canvas.getBoundingClientRect()
            const inner = getRenderedMediaRect(
                cRect.width,
                cRect.height,
                canvas.width,
                canvas.height,
                effectiveFit
            )
            if (inner.width > 0) {
                const mediaLeft = cRect.left + inner.left
                const ratio = Math.max(0.08, Math.min(0.92, (clientX - mediaLeft) / inner.width))
                setSplitRatio(ratio)
                return
            }
        }
        if (rect.width <= 0) return
        const ratio = Math.max(0.08, Math.min(0.92, (clientX - rect.left) / rect.width))
        setSplitRatio(ratio)
    }

    const handleSnapshot = async () => {
        const canvas = glCanvasRef.current ?? canvasRef.current
        if (!canvas || canvas.width <= 0) return
        const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.92))
        if (!blob) return
        const name = `${productName.replace(/\s+/g, "-").toLowerCase()}-try-on.jpg`
        const file = new File([blob], name, { type: "image/jpeg" })
        if (navigator.canShare?.({ files: [file] })) {
            try {
                await navigator.share({ files: [file], title: productName })
                return
            } catch (err) {
                if ((err as Error).name === "AbortError") return
            }
        }
        const url = URL.createObjectURL(blob)
        const a = document.createElement("a")
        a.href = url
        a.download = name
        a.click()
        setTimeout(() => URL.revokeObjectURL(url), 1000)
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

    // Full camera view: cover the screen, but cap the zoom so the face is not magnified too much.
    // Only the Full view is capped; Wide (contain) and desktop use the classes below.
    let cameraStyle: CSSProperties | undefined
    if (sourceMode === "camera" && effectiveFit === "cover" && frameSize && viewport.w > 0) {
        const contain = Math.min(viewport.w / frameSize.w, viewport.h / frameSize.h)
        const cover = Math.max(viewport.w / frameSize.w, viewport.h / frameSize.h)
        const scale = Math.min(cover, contain * CAMERA_MAX_ZOOM)
        const w = frameSize.w * scale
        const h = frameSize.h * scale
        cameraStyle = { position: "absolute", width: w, height: h, left: (viewport.w - w) / 2, top: (viewport.h - h) / 2 }
    }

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
            style={{ "--panel-h": `${panelHeight}px` } as CSSProperties}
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

                <div className="flex items-center gap-2 shrink-0">
                    {sourceMode === "camera" && !loadingAI && !cameraError && (
                        <button
                            type="button"
                            onClick={() => {
                                userChoseFitRef.current = true
                                setCameraFit((prev) => (prev === "cover" ? "contain" : "cover"))
                            }}
                            aria-label={cameraFit === "cover" ? "Switch to wide uncropped view" : "Switch to full screen view"}
                            className="md:hidden h-9 px-2.5 rounded-full bg-black/50 backdrop-blur-md border border-white/15 text-[11px] font-semibold text-white inline-flex items-center gap-1 transition-colors hover:bg-white/15"
                        >
                            {cameraFit === "cover" ? (
                                <>
                                    <Minimize2 className="w-3.5 h-3.5" />
                                    Wide
                                </>
                            ) : (
                                <>
                                    <Maximize2 className="w-3.5 h-3.5" />
                                    Full
                                </>
                            )}
                        </button>
                    )}

                    {!loadingAI && !cameraError && (
                        <button
                            type="button"
                            onClick={handleSnapshot}
                            aria-label="Save photo"
                            title="Save photo"
                            className="w-9 h-9 rounded-full bg-black/50 backdrop-blur-md border border-white/15 md:border-transparent md:bg-white/10 hover:bg-white/20 flex items-center justify-center shrink-0 transition-colors"
                        >
                            <Download className="w-4 h-4 text-white" />
                        </button>
                    )}

                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Close virtual try on"
                        className="w-9 h-9 rounded-full bg-black/50 backdrop-blur-md border border-white/15 md:border-transparent md:bg-white/10 hover:bg-white/20 flex items-center justify-center shrink-0 transition-colors"
                    >
                        <X className="w-4 h-4 text-white" />
                    </button>
                </div>
            </div>

            {/* Viewport (edge-to-edge full screen on mobile, contained frame on desktop/photo/Wide mode) */}
            <div
                ref={stageRef}
                className="relative flex-1 min-h-0 h-full w-full bg-black md:bg-zinc-950 flex items-center justify-center overflow-hidden select-none"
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
                {sourceMode === "camera" && effectiveFit === "contain" && !Capacitor.isNativePlatform() && (
                    <canvas
                        ref={backdropRef}
                        aria-hidden="true"
                        className="absolute inset-0 w-full h-full object-cover scale-110 blur-2xl opacity-60 pointer-events-none"
                    />
                )}
                {sourceMode === "camera" ? (
                    <canvas
                        ref={glCanvasRef}
                        style={cameraStyle}
                        className={cameraStyle ? "z-[1]" : "relative z-[1] w-full h-full object-contain"}
                    />
                ) : (
                    <canvas ref={canvasRef} className="relative z-[1] max-h-full max-w-full w-auto h-full object-contain" />
                )}

                {/* Top Floating Source + Mode Bar */}
                <div className="absolute top-[max(4.4rem,calc(env(safe-area-inset-top)+3.6rem))] md:top-3 inset-x-3 z-20 flex items-center justify-between gap-2 pointer-events-none">
                    <div className="inline-flex rounded-full bg-black/60 backdrop-blur-md border border-white/15 p-1 gap-1 pointer-events-auto">
                        <button
                            type="button"
                            onClick={() => setSourceMode("camera")}
                            className={`h-7 px-3 rounded-full text-[11px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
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
                            className={`h-7 px-3 rounded-full text-[11px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                                sourceMode === "photo"
                                    ? "bg-[#fc2779] text-white"
                                    : "text-white/75 hover:text-white"
                            }`}
                        >
                            <ImageUp className="w-3.5 h-3.5" />
                            <span className="md:hidden">{uploadedPhoto ? "Change" : "Selfie"}</span>
                            <span className="hidden md:inline">{uploadedPhoto ? "Change Photo" : "Daylight Selfie"}</span>
                        </button>
                    </div>

                    <div className="inline-flex rounded-full bg-black/60 backdrop-blur-md border border-white/15 p-1 gap-1 pointer-events-auto">
                        {(
                            [
                                { id: "single", label: "Single", Icon: Square },
                                { id: "before-after", label: "Before / After", Icon: Columns2 },
                                ...(validVariants.length > 1 ? [{ id: "compare", label: "Compare 2", Icon: Layers }] : []),
                            ] as { id: SplitMode; label: string; Icon: LucideIcon }[]
                        ).map((tab) => (
                            <button
                                key={tab.id}
                                type="button"
                                onClick={() => setSplitMode(tab.id)}
                                aria-label={tab.label}
                                aria-pressed={splitMode === tab.id}
                                title={tab.label}
                                className={`h-7 px-2 md:px-2.5 rounded-full text-[11px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                                    splitMode === tab.id
                                        ? "bg-white text-slate-950"
                                        : "text-white/75 hover:text-white"
                                }`}
                            >
                                <tab.Icon className="w-3.5 h-3.5" />
                                <span className="hidden md:inline">{tab.label}</span>
                            </button>
                        ))}
                    </div>
                </div>

                {/* Before/After Interactive Split Line */}
                {splitMode === "before-after" && !loadingAI && !cameraError && (
                    <div
                        className="absolute z-10 pointer-events-none"
                        style={
                            containedBox && containedBox.width > 0
                                ? {
                                      left: `${containedBox.left + containedBox.width * splitRatio}px`,
                                      top: `${containedBox.top}px`,
                                      height: `${containedBox.height}px`,
                                  }
                                : { left: `${splitRatio * 100}%`, top: 0, bottom: 0 }
                        }
                    >
                        <div className="w-0.5 h-full bg-white/90 shadow-[0_0_8px_rgba(0,0,0,0.6)]" />
                        <div className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-8 h-8 rounded-full bg-white text-slate-900 shadow-lg flex items-center justify-center">
                            <Columns2 className="w-4 h-4" />
                        </div>
                        <span className="absolute bottom-[calc(var(--panel-h,215px)+12px)] md:bottom-4 right-3 rounded-full bg-black/65 px-2.5 py-0.5 text-[10px] font-semibold text-white">
                            Before
                        </span>
                        <span className="absolute bottom-[calc(var(--panel-h,215px)+12px)] md:bottom-4 left-3 rounded-full bg-[#fc2779]/90 px-2.5 py-0.5 text-[10px] font-semibold text-white">
                            After
                        </span>
                    </div>
                )}

                {/* Compare 2 Shades Labels */}
                {splitMode === "compare" && !loadingAI && !cameraError && (
                    <div className="absolute bottom-[calc(var(--panel-h,215px)+12px)] md:bottom-3 inset-x-4 z-20 flex items-center justify-between gap-2 pointer-events-none">
                        <button
                            type="button"
                            onClick={() => setActiveCompareSlot("left")}
                            className={`pointer-events-auto min-w-0 max-w-[48%] rounded-full px-3 py-1 text-[11px] font-semibold border backdrop-blur-md flex items-center gap-1.5 ${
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
                            <span className="truncate">Left: {primaryVariant?.title || "Shade A"}</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => setActiveCompareSlot("right")}
                            className={`pointer-events-auto min-w-0 max-w-[48%] rounded-full px-3 py-1 text-[11px] font-semibold border backdrop-blur-md flex items-center gap-1.5 ${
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
                            <span className="truncate">Right: {compareVariant?.title || "Shade B"}</span>
                        </button>
                    </div>
                )}

                {/* No face warning pill */}
                {!loadingAI && !cameraError && !faceDetected && (
                    <div className="absolute bottom-[calc(var(--panel-h,215px)+24px)] md:bottom-14 left-1/2 -translate-x-1/2 z-20 rounded-full bg-black/75 border border-white/15 px-4 py-1.5 text-xs font-medium text-white/90 whitespace-nowrap">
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
            <div
                ref={bottomPanelRef}
                className="absolute bottom-0 inset-x-0 z-30 md:relative bg-gradient-to-t from-black/95 via-black/75 to-transparent md:bg-none md:bg-zinc-950 md:border-t md:border-white/10 px-4 pt-6 md:pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] space-y-3 shrink-0"
            >
                {/* Mobile collapse handle keeps the camera view clear; desktop always shows the panel */}
                <div className="flex justify-center md:hidden">
                    <button
                        type="button"
                        onClick={() => setPanelOpen((o) => !o)}
                        aria-expanded={panelOpen}
                        className="h-8 px-3 rounded-full bg-black/50 backdrop-blur-md border border-white/15 text-[11px] font-semibold text-white inline-flex items-center gap-1.5"
                    >
                        {panelOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
                        {panelOpen ? "Hide shades" : "Shades"}
                    </button>
                </div>

                <div className={`space-y-3 ${panelOpen ? "" : "hidden md:block"}`}>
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
                        className="flex-1 accent-[#fc2779] h-11 cursor-pointer"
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
                                    className={`relative w-11 h-11 rounded-full border-2 transition-all ${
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
        </div>
    )
}

export { detectTryOnProfile }
