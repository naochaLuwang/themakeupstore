// Runs MediaPipe face detection off the main thread. Loaded by lib/face-worker-client.ts.
import { FaceLandmarker, FilesetResolver } from "@mediapipe/tasks-vision"
import { FACE_LANDMARKER_MODEL_URL, MEDIAPIPE_WASM_URL } from "@/lib/face-model"

// Worker global without the DOM lib (the app tsconfig includes DOM)
const scope = self as unknown as {
    postMessage: (message: unknown, transfer?: Transferable[]) => void
    onmessage: ((event: MessageEvent) => void) | null
}

type InMessage = { type: "init" } | { type: "detect"; bitmap: ImageBitmap; t: number }

let landmarker: FaceLandmarker | null = null
let lastTs = 0

async function createLandmarker(): Promise<FaceLandmarker> {
    const fileset = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_URL)
    const common = {
        runningMode: "VIDEO" as const,
        numFaces: 1,
        minFaceDetectionConfidence: 0.5,
        minTrackingConfidence: 0.5,
    }
    try {
        return await FaceLandmarker.createFromOptions(fileset, {
            baseOptions: { modelAssetPath: FACE_LANDMARKER_MODEL_URL, delegate: "GPU" },
            ...common,
        })
    } catch {
        return await FaceLandmarker.createFromOptions(fileset, {
            baseOptions: { modelAssetPath: FACE_LANDMARKER_MODEL_URL, delegate: "CPU" },
            ...common,
        })
    }
}

scope.onmessage = async (event: MessageEvent) => {
    const msg = event.data as InMessage
    if (msg.type === "init") {
        try {
            landmarker = await createLandmarker()
            scope.postMessage({ type: "ready" })
        } catch (err) {
            scope.postMessage({ type: "error", message: err instanceof Error ? err.message : "init failed" })
        }
        return
    }

    const { bitmap, t } = msg
    try {
        if (!landmarker) throw new Error("detector not ready")
        // MediaPipe needs strictly increasing timestamps; this clock is the worker's own
        const ts = Math.max(lastTs + 1, Math.round(performance.now()))
        lastTs = ts
        const res = landmarker.detectForVideo(bitmap, ts)
        scope.postMessage({ type: "result", t, landmarks: res.faceLandmarks?.[0] ?? null })
    } catch {
        scope.postMessage({ type: "result", t, landmarks: null, failed: true })
    } finally {
        bitmap.close()
    }
}
