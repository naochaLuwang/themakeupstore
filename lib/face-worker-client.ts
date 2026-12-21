import type { FaceLandmark } from "@/lib/virtual-try-on"

// Model download can be slow on first load; past this we fall back to main-thread detection
const READY_TIMEOUT_MS = 25000

export interface FaceWorkerClient {
    /** Starts one detection on the current video frame. Ignored while a previous one is in flight. */
    detect: (video: HTMLVideoElement, capturedMs: number) => void
    terminate: () => void
}

/**
 * Resolves to a client once the worker has loaded the model, or null when workers
 * or the model are unavailable. Callers must then use main-thread detection.
 */
export function startFaceWorker(
    onResult: (landmarks: FaceLandmark[] | null, capturedMs: number) => void
): Promise<FaceWorkerClient | null> {
    if (typeof Worker === "undefined" || typeof createImageBitmap !== "function") {
        return Promise.resolve(null)
    }

    return new Promise((resolve) => {
        let worker: Worker
        try {
            worker = new Worker(new URL("./face-worker.ts", import.meta.url), { type: "module" })
        } catch {
            resolve(null)
            return
        }

        let ready = false
        let dead = false
        let busy = false

        const timer = window.setTimeout(() => {
            if (!ready) fail()
        }, READY_TIMEOUT_MS)

        const fail = () => {
            window.clearTimeout(timer)
            dead = true
            worker.terminate()
            resolve(null)
        }

        const client: FaceWorkerClient = {
            detect(video, capturedMs) {
                if (!ready || dead || busy || video.readyState < 2) return
                busy = true
                createImageBitmap(video)
                    .then((bitmap) => {
                        if (dead) {
                            bitmap.close()
                            return
                        }
                        worker.postMessage({ type: "detect", bitmap, t: capturedMs }, [bitmap])
                    })
                    .catch(() => {
                        busy = false
                    })
            },
            terminate() {
                dead = true
                worker.terminate()
            },
        }

        worker.onmessage = (event: MessageEvent) => {
            const msg = event.data as
                | { type: "ready" }
                | { type: "error" }
                | { type: "result"; t: number; landmarks: FaceLandmark[] | null; failed?: boolean }

            if (msg.type === "ready") {
                ready = true
                window.clearTimeout(timer)
                resolve(client)
                return
            }
            if (msg.type === "error") {
                if (!ready) fail()
                return
            }
            busy = false
            if (!msg.failed) onResult(msg.landmarks, msg.t)
        }

        worker.onerror = () => {
            if (!ready) {
                fail()
                return
            }
            // Worker crashed after starting: stop detection and report no face
            dead = true
            onResult(null, performance.now())
        }

        worker.postMessage({ type: "init" })
    })
}
