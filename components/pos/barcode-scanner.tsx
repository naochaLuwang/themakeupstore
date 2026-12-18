"use client"

import { useState, useRef, useEffect, useCallback, type ReactNode } from "react"
import { Html5Qrcode, Html5QrcodeSupportedFormats } from "html5-qrcode"
import { X, Scan, ScanBarcode, Camera, Loader2, RefreshCw, CheckCircle2, Flashlight, SkipForward, ImageUp } from "lucide-react"

export function extractCameraErrorMessage(err: unknown): string {
    if (typeof err === "string") return err
    if (err instanceof Error) return err.message || err.name
    if (err && typeof err === "object" && "message" in err && typeof err.message === "string") {
        return err.message
    }
    return ""
}

export function formatCameraError(err: unknown): string {
    const raw = extractCameraErrorMessage(err).trim()
    if (/NotAllowedError|Permission denied|PermissionDeniedError|permission/i.test(raw)) {
        return "Camera permission is blocked. Allow camera access for this site in your browser settings, then tap Try Again — or scan using a photo below."
    }
    if (/NotReadableError|TrackStartError|could not start video source|in use/i.test(raw)) {
        return "Camera is currently in use by another app or tab. Close it and tap Try Again."
    }
    if (/NotFoundError|Requested device not found|no camera/i.test(raw)) {
        return "No live camera was found on this device. You can still upload a barcode photo below."
    }
    if (/streaming not supported|secure context|mediaDevices/i.test(raw)) {
        return "Live camera requires HTTPS (or localhost). Open the HTTPS URL, or use Scan Photo below."
    }
    return raw || "Camera access denied or not available"
}

interface ContinuousTargetInfo {
    title: string
    subtitle?: string
    onSkip?: () => void
}

interface BarcodeScannerProps {
    onDetect: (value: string) => void
    facingMode?: "user" | "environment"
    theme?: "default" | "boutique"
    triggerClassName?: string
    triggerIcon?: ReactNode
    triggerLabel?: string
    triggerTitle?: string
    modalTitle?: string
    disabled?: boolean
    continuous?: boolean
    continuousTarget?: ContinuousTargetInfo | null
}

type Direction = "left" | "right" | "up" | "down" | "center"
type Proximity = "too-close" | "too-far" | "good"

interface Guidance {
    direction: Direction
    proximity: Proximity
    confidence: number
}

const SCAN_W = 280
const SCAN_H = 180
const ANALYSIS_W = 160
const ANALYSIS_H = 120
let sharedAnalysisCanvas: HTMLCanvasElement | null = null

function analyzeVideoFrame(video: HTMLVideoElement): Guidance {
    const vw = video.videoWidth || 640
    const vh = video.videoHeight || 480
    if (vw < 10 || vh < 10) {
        return { direction: "center", proximity: "good", confidence: 0 }
    }

    if (!sharedAnalysisCanvas) {
        sharedAnalysisCanvas = document.createElement("canvas")
        sharedAnalysisCanvas.width = ANALYSIS_W
        sharedAnalysisCanvas.height = ANALYSIS_H
    }
    const ctx = sharedAnalysisCanvas.getContext("2d", { willReadFrequently: true })
    if (!ctx) return { direction: "center", proximity: "good", confidence: 0 }

    const cw = ANALYSIS_W
    const ch = ANALYSIS_H
    ctx.drawImage(video, 0, 0, cw, ch)

    const cols = 5
    const rows = 5
    const cellW = Math.floor(cw / cols)
    const cellH = Math.floor(ch / rows)
    const contrastMap: number[][] = []

    let maxContrast = 0
    let maxR = 2
    let maxC = 2

    for (let r = 0; r < rows; r++) {
        contrastMap[r] = []
        for (let c = 0; c < cols; c++) {
            const x = c * cellW
            const y = r * cellH
            const data = ctx.getImageData(x, y, cellW, cellH).data
            let sum = 0
            let sumSq = 0
            const count = data.length / 4
            for (let i = 0; i < data.length; i += 4) {
                const val = (data[i] + data[i + 1] + data[i + 2]) / 3
                sum += val
                sumSq += val * val
            }
            const mean = sum / count
            const variance = sumSq / count - mean * mean
            const std = Math.sqrt(variance)
            contrastMap[r][c] = std
            if (std > maxContrast) {
                maxContrast = std
                maxR = r
                maxC = c
            }
        }
    }

    const centerR = 2
    const centerC = 2

    const dx = maxC - centerC
    const dy = maxR - centerR

    let direction: Direction = "center"
    if (Math.abs(dx) > Math.abs(dy)) {
        if (dx < -1) direction = "left"
        else if (dx > 1) direction = "right"
    } else {
        if (dy < -1) direction = "up"
        else if (dy > 1) direction = "down"
    }

    const overallBrightness = (() => {
        const data = ctx.getImageData(0, 0, cw, ch).data
        let sum = 0
        const count = data.length / 4
        for (let i = 0; i < data.length; i += 4) {
            sum += (data[i] + data[i + 1] + data[i + 2]) / 3
        }
        return sum / count
    })()

    const avgContrast = contrastMap.flat().reduce((a, b) => a + b, 0) / (cols * rows)

    let proximity: Proximity = "good"
    if (overallBrightness > 200 && avgContrast < 30) {
        proximity = "too-close"
    } else if (overallBrightness < 60 && avgContrast < 20) {
        proximity = "too-far"
    }

    const confidence = Math.min(1, (maxContrast - 15) / 60)

    return { direction, proximity, confidence }
}

export default function BarcodeScanner({
    onDetect,
    facingMode = "user",
    theme = "default",
    triggerClassName,
    triggerIcon,
    triggerLabel,
    triggerTitle = "Scan barcode",
    modalTitle = "Scan Barcode",
    disabled = false,
    continuous = false,
    continuousTarget = null,
}: BarcodeScannerProps) {
    const [open, setOpen] = useState(false)
    const [activeFacingMode, setActiveFacingMode] = useState<"user" | "environment">(facingMode)
    const [error, setError] = useState("")
    const [initializing, setInitializing] = useState(false)
    const [detected, setDetected] = useState(false)
    const [cooldownActive, setCooldownActive] = useState(false)
    const [torchSupported, setTorchSupported] = useState(false)
    const [torchOn, setTorchOn] = useState(false)
    const [guidance, setGuidance] = useState<Guidance | null>(null)
    const scannerRef = useRef<Html5Qrcode | null>(null)
    const containerRef = useRef<HTMLDivElement>(null)
    const photoInputRef = useRef<HTMLInputElement>(null)
    const fileScannerIdRef = useRef<string>(`qr-file-${Math.random().toString(36).slice(2)}`)
    const startCalledRef = useRef(false)
    const cooldownRef = useRef(false)
    const lastDecodedRef = useRef<{ value: string; time: number }>({ value: "", time: 0 })
    const detectedTimeoutRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
    const cooldownTimeoutRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
    const analysisTimerRef = useRef<ReturnType<typeof setInterval> | undefined>(undefined)
    const onDetectRef = useRef(onDetect)
    const continuousRef = useRef(continuous)

    useEffect(() => {
        onDetectRef.current = onDetect
    }, [onDetect])

    useEffect(() => {
        continuousRef.current = continuous
    }, [continuous])

    useEffect(() => {
        setActiveFacingMode(facingMode)
    }, [facingMode])

    useEffect(() => {
        return () => {
            if (scannerRef.current) {
                try { scannerRef.current.stop() } catch {}
            }
        }
    }, [])

    const stopScanner = useCallback(async () => {
        startCalledRef.current = false
        cooldownRef.current = false
        setCooldownActive(false)
        setTorchOn(false)
        setTorchSupported(false)
        if (cooldownTimeoutRef.current) {
            clearTimeout(cooldownTimeoutRef.current)
            cooldownTimeoutRef.current = undefined
        }
        if (analysisTimerRef.current) {
            clearInterval(analysisTimerRef.current)
            analysisTimerRef.current = undefined
        }
        if (scannerRef.current) {
            try { await scannerRef.current.stop() } catch {}
        }
    }, [])

    const flashDetected = useCallback(() => {
        setDetected(true)
        if (detectedTimeoutRef.current) clearTimeout(detectedTimeoutRef.current)
        detectedTimeoutRef.current = setTimeout(() => setDetected(false), 550)
    }, [])

    const startAnalysis = useCallback(() => {
        if (analysisTimerRef.current) clearInterval(analysisTimerRef.current)

        const findVideo = (): HTMLVideoElement | null => {
            const el = containerRef.current
            if (!el) return null
            return el.querySelector<HTMLVideoElement>("video")
        }

        let retries = 0
        const tryStart = () => {
            const vid = findVideo()
            if (vid && vid.readyState >= 2 && vid.videoWidth > 0) {
                analysisTimerRef.current = setInterval(() => {
                    const v = findVideo()
                    if (v && v.readyState >= 2) {
                        const g = analyzeVideoFrame(v)
                        setGuidance(g)
                    }
                }, 450)
            } else if (retries < 20) {
                retries++
                setTimeout(tryStart, 250)
            }
        }
        setTimeout(tryStart, 350)
    }, [])

    const startScanner = useCallback(async () => {
        if (startCalledRef.current) return
        startCalledRef.current = true

        setError("")
        setInitializing(true)

        try {
            if (typeof window !== "undefined" && !window.isSecureContext) {
                throw new Error("Live camera requires HTTPS (or localhost).")
            }
            if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
                throw new Error("Camera streaming not supported by the browser.")
            }

            if (scannerRef.current) {
                try { await scannerRef.current.stop() } catch {}
            }

            const el = containerRef.current
            if (!el) throw new Error("Container not found")

            el.innerHTML = ""
            const id = `qr-${Date.now()}`
            const readerEl = document.createElement("div")
            readerEl.id = id
            readerEl.style.width = "100%"
            readerEl.style.height = "100%"
            el.appendChild(readerEl)

            const formatsToSupport = [
                Html5QrcodeSupportedFormats.EAN_13,
                Html5QrcodeSupportedFormats.EAN_8,
                Html5QrcodeSupportedFormats.UPC_A,
                Html5QrcodeSupportedFormats.UPC_E,
                Html5QrcodeSupportedFormats.CODE_128,
                Html5QrcodeSupportedFormats.CODE_39,
                Html5QrcodeSupportedFormats.CODE_93,
                Html5QrcodeSupportedFormats.CODABAR,
                Html5QrcodeSupportedFormats.ITF,
                Html5QrcodeSupportedFormats.QR_CODE,
                Html5QrcodeSupportedFormats.DATA_MATRIX,
                Html5QrcodeSupportedFormats.AZTEC,
                Html5QrcodeSupportedFormats.PDF_417,
            ]

            const createFreshScanner = () => {
                const s = new Html5Qrcode(id, {
                    verbose: false,
                    experimentalFeatures: {
                        useBarCodeDetectorIfSupported: true,
                    },
                    formatsToSupport,
                })
                scannerRef.current = s
                return s
            }

            let scanner = createFreshScanner()

            const scanConfig = {
                fps: 20,
                qrbox: (viewfinderWidth: number, viewfinderHeight: number) => ({
                    width: Math.min(SCAN_W, Math.max(180, Math.floor(viewfinderWidth * 0.85))),
                    height: Math.min(SCAN_H, Math.max(120, Math.floor(viewfinderHeight * 0.55))),
                }),
            }

            const onDecoded = (decodedText: string) => {
                if (cooldownRef.current) return
                const now = Date.now()
                if (
                    continuousRef.current &&
                    lastDecodedRef.current.value === decodedText &&
                    now - lastDecodedRef.current.time < 2600
                ) {
                    return
                }
                lastDecodedRef.current = { value: decodedText, time: now }
                cooldownRef.current = true
                flashDetected()

                if (continuousRef.current) {
                    setCooldownActive(true)
                    onDetectRef.current(decodedText)
                    if (cooldownTimeoutRef.current) clearTimeout(cooldownTimeoutRef.current)
                    cooldownTimeoutRef.current = setTimeout(() => {
                        cooldownRef.current = false
                        setCooldownActive(false)
                    }, 1300)
                } else {
                    setTimeout(() => {
                        onDetectRef.current(decodedText)
                        stopScanner()
                        setOpen(false)
                    }, 220)
                }
            }

            try {
                await scanner.start(
                    { facingMode: activeFacingMode },
                    scanConfig,
                    onDecoded,
                    () => {},
                )
            } catch (firstErr: unknown) {
                const rawMsg = extractCameraErrorMessage(firstErr)
                if (/NotAllowedError|Permission denied|PermissionDeniedError/i.test(rawMsg)) {
                    throw firstErr
                }

                // Fallback for laptops/devices without a rear camera or strict constraint support
                const cameras = await Html5Qrcode.getCameras().catch(() => [])
                const preferred = cameras.find((cam) =>
                    activeFacingMode === "environment"
                        ? /back|rear|environment/i.test(cam.label)
                        : /front|user|facetime/i.test(cam.label)
                )
                const fallbackTarget: string | { facingMode: "user" | "environment" } =
                    preferred?.id ||
                    cameras[0]?.id || {
                        facingMode: activeFacingMode === "environment" ? "user" : "environment",
                    }

                scanner = createFreshScanner()
                await scanner.start(
                    fallbackTarget,
                    { fps: 15, qrbox: { width: 220, height: 140 } },
                    onDecoded,
                    () => {},
                )
            }

            try {
                const caps = scanner.getRunningTrackCapabilities() as MediaTrackCapabilities & { torch?: boolean }
                if (caps?.torch) setTorchSupported(true)
            } catch {
                // Torch capabilities unavailable on desktop/iOS Safari
            }

            setInitializing(false)
            if (theme !== "boutique") {
                startAnalysis()
            }
        } catch (err: unknown) {
            console.error("Barcode scanner error:", err)
            setError(formatCameraError(err))
            setInitializing(false)
            startCalledRef.current = false
        }
    }, [activeFacingMode, stopScanner, flashDetected, startAnalysis, theme])

    const handlePhotoScan = async (file: File | undefined) => {
        if (!file) return
        setError("")
        setInitializing(true)
        try {
            let fileEl = document.getElementById(fileScannerIdRef.current)
            if (!fileEl) {
                fileEl = document.createElement("div")
                fileEl.id = fileScannerIdRef.current
                fileEl.style.display = "none"
                document.body.appendChild(fileEl)
            }
            const fileScanner = new Html5Qrcode(fileScannerIdRef.current, { verbose: false })
            const decodedText = await fileScanner.scanFile(file, false)
            flashDetected()
            setInitializing(false)
            onDetectRef.current(decodedText)
            if (!continuousRef.current) {
                await stopScanner()
                setOpen(false)
            }
        } catch {
            setInitializing(false)
            setError("No barcode could be read from that photo. Hold closer with good lighting and try again.")
        } finally {
            if (photoInputRef.current) photoInputRef.current.value = ""
        }
    }

    const handleToggleTorch = async () => {
        if (!scannerRef.current || !torchSupported) return
        const nextTorch = !torchOn
        try {
            await scannerRef.current.applyVideoConstraints({
                advanced: [{ torch: nextTorch } as MediaTrackConstraintSet],
            } as MediaTrackConstraints)
            setTorchOn(nextTorch)
        } catch {
            toastTorchFallback()
        }
    }

    const toastTorchFallback = () => {
        setTorchSupported(false)
    }

    const handleOpen = () => {
        if (disabled) return
        setOpen(true)
    }

    const handleFlipCamera = async () => {
        await stopScanner()
        setActiveFacingMode((prev) => (prev === "environment" ? "user" : "environment"))
    }

    useEffect(() => {
        if (!open) return
        setGuidance(null)
        const t = setTimeout(() => startScanner(), 60)
        return () => {
            clearTimeout(t)
            stopScanner()
        }
    }, [open, startScanner, stopScanner])

    const handleClose = async () => {
        await stopScanner()
        setOpen(false)
        setError("")
        setInitializing(false)
        setDetected(false)
        setGuidance(null)
    }

    const handleRetry = () => {
        startScanner()
    }

    const directionArrow = (dir: Direction) => {
        if (dir === "center") return null
        const arrows: Record<Direction, string> = {
            left: "→",
            right: "←",
            up: "↓",
            down: "↑",
            center: "",
        }
        return arrows[dir]
    }

    const proximityLabel = (p: Proximity) => {
        if (p === "good") return null
        return p === "too-close" ? "Move away" : "Move closer"
    }

    return (
        <>
            <button
                type="button"
                onClick={handleOpen}
                disabled={disabled}
                className={
                    triggerClassName ||
                    "h-10 w-10 rounded-xl bg-slate-100 flex items-center justify-center hover:bg-slate-200 transition-all disabled:opacity-40 disabled:pointer-events-none"
                }
                title={triggerTitle}
                aria-label={triggerTitle}
            >
                {triggerIcon ?? <Scan className="w-4 h-4 shrink-0" />}
                {triggerLabel && <span>{triggerLabel}</span>}
            </button>

            {open && (
                <div className="fixed inset-0 h-[100dvh] w-screen z-[999] bg-black flex flex-col overflow-hidden">
                    <input
                        ref={photoInputRef}
                        type="file"
                        accept="image/*"
                        capture="environment"
                        className="hidden"
                        onChange={(e) => handlePhotoScan(e.target.files?.[0])}
                    />
                    <style>{`
                        @keyframes scanLine {
                            0%, 100% { top: 8%; }
                            50% { top: 88%; }
                        }
                        @keyframes flashGreen {
                            0% { box-shadow: inset 0 0 80px rgba(34,197,94,0.5); }
                            100% { box-shadow: inset 0 0 0px rgba(34,197,94,0); }
                        }
                        @keyframes pulseArrow {
                            0%, 100% { opacity: 0.4; transform: translateX(0); }
                            50% { opacity: 1; transform: translateX(4px); }
                        }
                        @keyframes pulseArrowLeft {
                            0%, 100% { opacity: 0.4; transform: translateX(0); }
                            50% { opacity: 1; transform: translateX(-4px); }
                        }
                        @keyframes pulseArrowUp {
                            0%, 100% { opacity: 0.4; transform: translateY(0); }
                            50% { opacity: 1; transform: translateY(-4px); }
                        }
                        @keyframes pulseArrowDown {
                            0%, 100% { opacity: 0.4; transform: translateY(0); }
                            50% { opacity: 1; transform: translateY(4px); }
                        }
                        @keyframes confidenceBar {
                            0% { width: 0%; }
                        }
                        .boutique-scanner-host,
                        .boutique-scanner-host > div,
                        .boutique-scanner-host > div > div {
                            width: 100% !important;
                            height: 100% !important;
                        }
                        .boutique-scanner-host video {
                            width: 100% !important;
                            height: 100% !important;
                            object-fit: cover !important;
                        }
                        .boutique-scanner-host #qr-shaded-region {
                            display: none !important;
                        }
                    `}</style>

                    {theme === "boutique" ? (
                        <div className="relative flex-1 overflow-hidden bg-black">
                            <div
                                ref={containerRef}
                                className="boutique-scanner-host absolute inset-0 h-full w-full bg-black"
                            />

                            {/* Top floating frosted header */}
                            <div className="absolute top-0 inset-x-0 z-30 flex items-center justify-between px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-6 bg-gradient-to-b from-black/65 via-black/25 to-transparent">
                                <div className="inline-flex items-center gap-2 rounded-full bg-black/45 backdrop-blur-md border border-white/15 px-3.5 py-2 text-white shadow-lg">
                                    <ScanBarcode className="w-4 h-4 text-[#fc2779] shrink-0" />
                                    <span className="text-xs font-semibold tracking-wide">{modalTitle}</span>
                                </div>

                                <div className="flex items-center gap-2">
                                    {torchSupported && (
                                        <button
                                            type="button"
                                            onClick={handleToggleTorch}
                                            className={`w-10 h-10 rounded-full backdrop-blur-md border flex items-center justify-center transition-all shadow-lg ${
                                                torchOn
                                                    ? "bg-[#fc2779] border-[#fc2779] text-white"
                                                    : "bg-black/45 border-white/15 text-white hover:bg-black/65"
                                            }`}
                                            aria-label="Toggle flashlight"
                                            title="Toggle flashlight"
                                        >
                                            <Flashlight className="w-4 h-4" />
                                        </button>
                                    )}
                                    <button
                                        type="button"
                                        onClick={handleFlipCamera}
                                        className="w-10 h-10 rounded-full bg-black/45 backdrop-blur-md border border-white/15 text-white hover:bg-black/65 flex items-center justify-center transition-all shadow-lg"
                                        aria-label="Switch camera"
                                        title="Switch camera"
                                    >
                                        <RefreshCw className="w-4 h-4" />
                                    </button>
                                    <button
                                        type="button"
                                        onClick={handleClose}
                                        className="w-10 h-10 rounded-full bg-black/45 backdrop-blur-md border border-white/15 text-white hover:bg-black/65 flex items-center justify-center transition-all shadow-lg"
                                        aria-label="Close scanner"
                                    >
                                        <X className="w-4 h-4" />
                                    </button>
                                </div>
                            </div>

                            {/* Center rounded boutique reticle */}
                            {!initializing && !error && (
                                <div className="absolute inset-0 z-20 pointer-events-none flex items-center justify-center px-6">
                                    <div
                                        className="relative w-full max-w-[300px] h-[185px] rounded-3xl overflow-visible"
                                        style={{ boxShadow: "0 0 0 9999px rgba(9, 9, 11, 0.56)" }}
                                    >
                                        {/* Crisp white/emerald corners */}
                                        <div className={`absolute -top-0.5 -left-0.5 w-8 h-8 border-t-[3px] border-l-[3px] rounded-tl-3xl transition-colors ${detected ? "border-emerald-400" : "border-white/95"}`} />
                                        <div className={`absolute -top-0.5 -right-0.5 w-8 h-8 border-t-[3px] border-r-[3px] rounded-tr-3xl transition-colors ${detected ? "border-emerald-400" : "border-white/95"}`} />
                                        <div className={`absolute -bottom-0.5 -left-0.5 w-8 h-8 border-b-[3px] border-l-[3px] rounded-bl-3xl transition-colors ${detected ? "border-emerald-400" : "border-white/95"}`} />
                                        <div className={`absolute -bottom-0.5 -right-0.5 w-8 h-8 border-b-[3px] border-r-[3px] rounded-br-3xl transition-colors ${detected ? "border-emerald-400" : "border-white/95"}`} />

                                        {/* Soft #fc2779 pink shimmer scan line */}
                                        {!detected && (
                                            <div
                                                className="absolute left-4 right-4 h-[2px] rounded-full"
                                                style={{
                                                    animation: "scanLine 2.1s ease-in-out infinite",
                                                    background: "linear-gradient(90deg, transparent, #fc2779, #ff7eb3, #fc2779, transparent)",
                                                    boxShadow: "0 0 14px rgba(252,39,121,0.85)",
                                                }}
                                            />
                                        )}

                                        {detected && (
                                            <div className="absolute inset-0 rounded-3xl bg-emerald-500/15 border-2 border-emerald-400 flex items-center justify-center">
                                                <div className="rounded-full bg-emerald-500/25 p-3 backdrop-blur-sm">
                                                    <CheckCircle2 className="w-10 h-10 text-emerald-300" />
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            )}

                            {initializing && (
                                <div className="absolute inset-0 z-20 bg-zinc-950/90 flex flex-col items-center justify-center text-white/75 gap-3">
                                    <Loader2 className="w-8 h-8 animate-spin text-[#fc2779]" />
                                    <p className="text-sm font-medium">Opening camera...</p>
                                </div>
                            )}

                            {error && (
                                <div className="absolute inset-0 z-20 bg-zinc-950/95 flex flex-col items-center justify-center text-white/80 gap-3 p-6 text-center">
                                    <div className="w-14 h-14 rounded-full bg-white/10 flex items-center justify-center mb-1">
                                        <Camera className="w-7 h-7 text-[#fc2779]" />
                                    </div>
                                    <p className="text-base font-semibold text-white">Camera Unavailable</p>
                                    <p className="text-xs text-white/70 max-w-xs leading-relaxed">{error}</p>
                                    <div className="flex flex-wrap items-center justify-center gap-2.5 mt-2">
                                        <button
                                            type="button"
                                            onClick={handleRetry}
                                            className="h-10 px-5 rounded-full bg-white/10 border border-white/15 text-xs font-semibold text-white hover:bg-white/20 flex items-center gap-2"
                                        >
                                            <RefreshCw className="w-3.5 h-3.5" />
                                            Try Again
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => photoInputRef.current?.click()}
                                            className="h-10 px-5 rounded-full bg-[#fc2779] text-xs font-semibold text-white hover:bg-pink-500 flex items-center gap-2"
                                        >
                                            <ImageUp className="w-3.5 h-3.5" />
                                            Scan Photo
                                        </button>
                                    </div>
                                </div>
                            )}

                            {/* Bottom floating frosted pill bar */}
                            <div className="absolute bottom-0 inset-x-0 z-30 px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-8 bg-gradient-to-t from-black/75 via-black/30 to-transparent flex items-center justify-center">
                                <div className="inline-flex items-center gap-3 rounded-full bg-black/55 backdrop-blur-md border border-white/15 pl-4 pr-2 py-1.5 shadow-xl">
                                    <span className="text-xs font-medium text-white/90">
                                        Point at product barcode
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() => photoInputRef.current?.click()}
                                        className="h-8 px-3.5 rounded-full bg-[#fc2779] hover:bg-pink-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors shrink-0"
                                    >
                                        <ImageUp className="w-3.5 h-3.5" />
                                        <span>Photo</span>
                                    </button>
                                </div>
                            </div>
                        </div>
                    ) : (
                        <>

                    <div className="h-14 sm:h-16 bg-black/90 flex items-center justify-between px-4 sm:px-6 shrink-0 border-b border-white/10">
                        <div className="flex items-center gap-2.5 text-white min-w-0">
                            <Camera className="w-5 h-5 shrink-0" />
                            <span className="text-sm sm:text-base font-bold truncate">{modalTitle}</span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                            {torchSupported && (
                                <button
                                    type="button"
                                    onClick={handleToggleTorch}
                                    className={`h-10 px-3 rounded-xl flex items-center gap-1.5 text-xs font-semibold transition-all ${
                                        torchOn
                                            ? "bg-amber-400 text-slate-950"
                                            : "bg-white/10 text-white hover:bg-white/20"
                                    }`}
                                    title="Toggle flashlight"
                                >
                                    <Flashlight className="w-4 h-4" />
                                </button>
                            )}
                            <button
                                type="button"
                                onClick={handleFlipCamera}
                                className="h-10 px-3 rounded-xl bg-white/10 flex items-center gap-1.5 text-xs font-semibold text-white hover:bg-white/20 transition-all"
                                title="Switch camera"
                            >
                                <RefreshCw className="w-3.5 h-3.5" />
                                <span className="hidden sm:inline">
                                    {activeFacingMode === "environment" ? "Back cam" : "Front cam"}
                                </span>
                            </button>
                            <button
                                type="button"
                                onClick={handleClose}
                                className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center hover:bg-white/20 transition-all"
                                aria-label="Close scanner"
                            >
                                <X className="w-5 h-5 text-white" />
                            </button>
                        </div>
                    </div>

                    {continuous && continuousTarget && (
                        <div className="bg-slate-900 border-b border-white/10 px-4 py-3 flex items-center justify-between gap-3 shrink-0">
                            <div className="min-w-0">
                                <div className="text-[11px] font-bold uppercase tracking-wider text-pink-400">
                                    {cooldownActive ? "Saved — move to next box..." : "Now Scanning"}
                                </div>
                                <div className="text-sm font-bold text-white truncate">
                                    {continuousTarget.title}
                                </div>
                                {continuousTarget.subtitle && (
                                    <div className="text-xs text-white/60 truncate">
                                        {continuousTarget.subtitle}
                                    </div>
                                )}
                            </div>
                            {continuousTarget.onSkip && (
                                <button
                                    type="button"
                                    onClick={continuousTarget.onSkip}
                                    className="h-9 px-3 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold text-white inline-flex items-center gap-1.5 shrink-0"
                                >
                                    <SkipForward className="w-3.5 h-3.5" />
                                    Skip
                                </button>
                            )}
                        </div>
                    )}

                    <div className="flex-1 flex items-center justify-center bg-black p-4 sm:p-8 relative">
                        <div className="w-full max-w-md aspect-square relative">
                            <div
                                ref={containerRef}
                                className="w-full h-full rounded-2xl overflow-hidden bg-black"
                            />

                            {initializing && (
                                <div className="absolute inset-0 rounded-2xl bg-slate-900/95 flex flex-col items-center justify-center text-white/60 gap-3 z-10">
                                    <Loader2 className="w-8 h-8 animate-spin" />
                                    <p className="text-sm font-medium">Starting camera...</p>
                                </div>
                            )}

                            {error && (
                                <div className="absolute inset-0 rounded-2xl bg-slate-900/95 flex flex-col items-center justify-center text-white/75 gap-3 p-6 text-center z-10">
                                    <Camera className="w-10 h-10 text-white/70" />
                                    <p className="text-sm font-semibold text-white">Camera Unavailable</p>
                                    <p className="text-xs text-white/70 max-w-xs leading-relaxed">{error}</p>
                                    <div className="flex flex-wrap items-center justify-center gap-2 mt-2">
                                        <button
                                            type="button"
                                            onClick={handleRetry}
                                            className="h-10 px-5 bg-white/10 rounded-xl text-xs font-bold text-white hover:bg-white/20 flex items-center gap-2"
                                        >
                                            <RefreshCw className="w-3.5 h-3.5" />
                                            Try Again
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => photoInputRef.current?.click()}
                                            className="h-10 px-5 bg-pink-600 rounded-xl text-xs font-bold text-white hover:bg-pink-500 flex items-center gap-2"
                                        >
                                            <ImageUp className="w-3.5 h-3.5" />
                                            Scan Photo
                                        </button>
                                    </div>
                                </div>
                            )}

                            {!initializing && !error && (
                                <>
                                    {/* Dark overlay outside scan area */}
                                    <div className="absolute inset-0 rounded-2xl pointer-events-none z-10 overflow-hidden">
                                        <div className="absolute inset-0 bg-black/40" />
                                        <div
                                            className="absolute bg-transparent"
                                            style={{
                                                top: "50%",
                                                left: "50%",
                                                transform: "translate(-50%, -50%)",
                                                width: SCAN_W,
                                                height: SCAN_H,
                                                boxShadow: "0 0 0 9999px rgba(0,0,0,0.5)",
                                            }}
                                        />
                                    </div>

                                    {/* Scanning line */}
                                    <div
                                        className="absolute z-20 left-1/2 -translate-x-1/2 pointer-events-none"
                                        style={{
                                            width: SCAN_W - 20,
                                            height: 2,
                                            animation: "scanLine 2s ease-in-out infinite",
                                        }}
                                    >
                                        <div
                                            className="w-full h-full rounded-full"
                                            style={{
                                                background: "linear-gradient(90deg, transparent, #ef4444, #ef4444, transparent)",
                                                boxShadow: "0 0 12px #ef4444, 0 0 24px rgba(239,68,68,0.4)",
                                            }}
                                        />
                                    </div>

                                    {/* Red corner brackets */}
                                    <div className="absolute inset-0 rounded-2xl pointer-events-none z-20">
                                        <div className="absolute top-[calc(50%-90px-2px)] left-[calc(50%-140px-2px)] w-10 h-10 border-t-[4px] border-l-[4px] border-red-500 rounded-tl-lg" />
                                        <div className="absolute top-[calc(50%-90px-2px)] right-[calc(50%-140px-2px)] w-10 h-10 border-t-[4px] border-r-[4px] border-red-500 rounded-tr-lg" />
                                        <div className="absolute bottom-[calc(50%-90px-2px)] left-[calc(50%-140px-2px)] w-10 h-10 border-b-[4px] border-l-[4px] border-red-500 rounded-bl-lg" />
                                        <div className="absolute bottom-[calc(50%-90px-2px)] right-[calc(50%-140px-2px)] w-10 h-10 border-b-[4px] border-r-[4px] border-red-500 rounded-br-lg" />
                                    </div>

                                    {/* Guidance overlay */}
                                    {guidance && (
                                        <div className="absolute inset-0 pointer-events-none z-30">
                                            {/* Direction arrow */}
                                            <div
                                                className="absolute flex items-center justify-center"
                                                style={{
                                                    top: "50%",
                                                    left: "50%",
                                                    transform: "translate(-50%, -50%)",
                                                }}
                                            >
                                                {guidance.direction !== "center" && (
                                                    <span
                                                        className="text-5xl font-black text-white drop-shadow-lg"
                                                        style={{
                                                            opacity: 0.8,
                                                            textShadow: "0 0 30px rgba(239,68,68,0.6)",
                                                            animation:
                                                                guidance.direction === "left"
                                                                        ? "pulseArrow 1s ease-in-out infinite"
                                                                        : guidance.direction === "right"
                                                                        ? "pulseArrowLeft 1s ease-in-out infinite"
                                                                        : guidance.direction === "up"
                                                                        ? "pulseArrowDown 1s ease-in-out infinite"
                                                                        : "pulseArrowUp 1s ease-in-out infinite",
                                                        }}
                                                    >
                                                        {directionArrow(guidance.direction)}
                                                    </span>
                                                )}
                                            </div>

                                            {/* Proximity label */}
                                            {guidance.proximity !== "good" && (
                                                <div
                                                    className="absolute left-1/2 -translate-x-1/2"
                                                    style={{ bottom: 12 }}
                                                >
                                                    <span className="text-xs font-bold text-amber-400 bg-black/60 px-3 py-1.5 rounded-full whitespace-nowrap border border-amber-500/30">
                                                        {proximityLabel(guidance.proximity)}
                                                    </span>
                                                </div>
                                            )}

                                            {/* Confidence bar at bottom */}
                                            <div
                                                className="absolute left-1/2 -translate-x-1/2 flex items-center gap-2"
                                                style={{ bottom: 40 }}
                                            >
                                                <div className="w-24 h-1.5 bg-white/10 rounded-full overflow-hidden">
                                                    <div
                                                        className="h-full rounded-full transition-all duration-300"
                                                        style={{
                                                            width: `${Math.max(4, guidance.confidence * 100)}%`,
                                                            background:
                                                                guidance.confidence > 0.6
                                                                    ? "rgb(34,197,94)"
                                                                    : guidance.confidence > 0.3
                                                                    ? "rgb(251,191,36)"
                                                                    : "rgb(239,68,68)",
                                                        }}
                                                    />
                                                </div>
                                                <span
                                                    className="text-[10px] font-semibold min-w-[36px] text-right"
                                                    style={{
                                                        color:
                                                            guidance.confidence > 0.6
                                                                ? "rgb(34,197,94)"
                                                                : guidance.confidence > 0.3
                                                                ? "rgb(251,191,36)"
                                                                : "rgb(239,68,68)",
                                                    }}
                                                >
                                                    {Math.round(guidance.confidence * 100)}%
                                                </span>
                                            </div>

                                            {/* Direction text */}
                                            {guidance.direction !== "center" && (
                                                <div
                                                    className="absolute left-1/2 -translate-x-1/2"
                                                    style={{ bottom: 64 }}
                                                >
                                                    <span className="text-[11px] text-white/50 font-medium">
                                                        Move{" "}
                                                        {guidance.direction === "left"
                                                            ? "right"
                                                            : guidance.direction === "right"
                                                            ? "left"
                                                            : guidance.direction === "up"
                                                            ? "down"
                                                            : "up"}
                                                    </span>
                                                </div>
                                            )}

                                            {/* Green indicators when all good */}
                                            {guidance.direction === "center" &&
                                                guidance.proximity === "good" &&
                                                guidance.confidence > 0.5 && (
                                                    <div
                                                        className="absolute left-1/2 -translate-x-1/2"
                                                        style={{ bottom: 8 }}
                                                    >
                                                        <span className="text-xs font-semibold text-green-400 bg-green-500/10 px-3 py-1.5 rounded-full border border-green-500/30">
                                                            Hold steady ✓
                                                        </span>
                                                    </div>
                                                )}
                                        </div>
                                    )}

                                    {/* Green flash overlay on successful scan */}
                                    {detected && (
                                        <div
                                            className="absolute inset-0 rounded-2xl pointer-events-none z-40"
                                            style={{
                                                animation: "flashGreen 0.6s ease-out forwards",
                                                border: "3px solid rgb(34,197,94)",
                                            }}
                                        >
                                            <div className="absolute inset-0 flex items-center justify-center">
                                                <div className="bg-green-500/20 rounded-full p-4">
                                                    <CheckCircle2 className="w-12 h-12 text-green-400" />
                                                </div>
                                            </div>
                                        </div>
                                    )}
                                </>
                            )}
                        </div>
                    </div>

                    <div className="h-20 bg-black/90 flex items-center justify-between px-4 sm:px-6 shrink-0 border-t border-white/5 gap-3">
                        <div className="text-left sm:text-center flex-1">
                            <p className="text-xs text-white/70">
                                Position barcode inside the{" "}
                                <span className="text-red-400 font-semibold">red guide</span>
                            </p>
                            <p className="text-[11px] text-white/40 mt-0.5">
                                Hold steady — auto-detects or tap photo scan
                            </p>
                        </div>
                        <button
                            type="button"
                            onClick={() => photoInputRef.current?.click()}
                            className="h-9 px-3 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold text-white inline-flex items-center gap-1.5 shrink-0"
                        >
                            <ImageUp className="w-3.5 h-3.5" />
                            <span>Photo</span>
                        </button>
                    </div>
                        </>
                    )}
                </div>
            )}
        </>
    )
}
