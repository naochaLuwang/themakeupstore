import { describe, expect, it } from "vitest"
import { extractCameraErrorMessage, formatCameraError } from "./barcode-scanner"
import nextConfig from "@/next.config"

describe("BarcodeScanner camera diagnostics", () => {
    it("extracts messages from html5-qrcode string rejections and Error instances", () => {
        expect(extractCameraErrorMessage("Error getting userMedia, error = NotFoundError")).toContain(
            "NotFoundError"
        )
        expect(extractCameraErrorMessage(new Error("Permission denied"))).toBe("Permission denied")
    })

    it("maps browser camera failures into actionable user guidance", () => {
        expect(formatCameraError("NotAllowedError: Permission denied")).toMatch(/permission is blocked/i)
        expect(formatCameraError("NotFoundError: Requested device not found")).toMatch(/No live camera/i)
        expect(formatCameraError("NotReadableError: Could not start video source")).toMatch(/another app/i)
        expect(formatCameraError("Camera streaming not supported by the browser.")).toMatch(/HTTPS/i)
    })

    it("allows first-party camera access in Next Permissions-Policy headers", async () => {
        const rules = await nextConfig.headers?.()
        const globalRule = rules?.find((rule) => rule.source === "/(.*)")
        const permissionsPolicy = globalRule?.headers.find((h) => h.key === "Permissions-Policy")?.value
        expect(permissionsPolicy).toContain("camera=(self)")
        expect(permissionsPolicy).not.toContain("camera=()")
    })
})
