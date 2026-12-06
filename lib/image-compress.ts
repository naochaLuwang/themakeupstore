const MAX_DIMENSION = 1280
const COMPRESS_THRESHOLD_BYTES = 400 * 1024

/**
 * Downscales large phone camera images client-side before FormData upload so
 * multi-photo review submissions stay well below Next.js body-size limits.
 */
export async function compressImageForUpload(file: File): Promise<File> {
    if (
        typeof window === "undefined" ||
        typeof document === "undefined" ||
        file.size <= COMPRESS_THRESHOLD_BYTES ||
        file.type === "image/gif" ||
        !file.type.startsWith("image/")
    ) {
        return file
    }

    const objectUrl = URL.createObjectURL(file)
    try {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
            const el = new Image()
            el.onload = () => resolve(el)
            el.onerror = () => reject(new Error("Could not decode image"))
            el.src = objectUrl
        })

        const { naturalWidth: w, naturalHeight: h } = img
        if (!w || !h) return file

        const scale = Math.min(1, MAX_DIMENSION / Math.max(w, h))
        const targetW = Math.max(1, Math.round(w * scale))
        const targetH = Math.max(1, Math.round(h * scale))

        const canvas = document.createElement("canvas")
        canvas.width = targetW
        canvas.height = targetH
        const ctx = canvas.getContext("2d")
        if (!ctx) return file

        ctx.drawImage(img, 0, 0, targetW, targetH)
        const targetType = file.type === "image/webp" ? "image/webp" : "image/jpeg"
        const blob = await new Promise<Blob | null>((resolve) =>
            canvas.toBlob((result) => resolve(result), targetType, 0.82)
        )
        if (!blob || blob.size >= file.size) return file

        const ext = targetType === "image/webp" ? "webp" : "jpg"
        const baseName = file.name.replace(/\.[^.]+$/, "") || "review-photo"
        return new File([blob], `${baseName}.${ext}`, {
            type: targetType,
            lastModified: Date.now(),
        })
    } catch {
        return file
    } finally {
        URL.revokeObjectURL(objectUrl)
    }
}
