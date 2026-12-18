import { readFileSync } from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"
import { extractCameraErrorMessage, formatCameraError } from "./barcode-scanner"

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

    it("allows first-party camera access in Next Permissions-Policy headers", () => {
        const configSource = readFileSync(path.resolve(process.cwd(), "next.config.ts"), "utf8")
        const policyMatch = configSource.match(/key:\s*['"]Permissions-Policy['"],\s*value:\s*['"]([^'"]+)['"]/)
        expect(policyMatch?.[1]).toContain("camera=(self)")
        expect(policyMatch?.[1]).not.toContain("camera=()")
    })
})
