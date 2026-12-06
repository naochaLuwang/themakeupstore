import { describe, expect, it } from "vitest"
import { sanitizeRichHtml } from "./sanitize-html"

describe("sanitizeRichHtml", () => {
    it("preserves safe formatting markup while stripping scripts, handlers, and javascript URLs", () => {
        const input = `
            <h2>Usage Guide</h2>
            <p onclick="alert(1)">Apply a <strong>thin</strong> layer.</p>
            <img src="https://cdn.example/a.jpg" onerror="fetch('https://evil.test')" />
            <a href="javascript:alert(2)">Click</a>
            <script>window.__hacked = true</script>
            <iframe src="https://evil.test"></iframe>
        `
        const out = sanitizeRichHtml(input)
        expect(out).toContain("<h2>Usage Guide</h2>")
        expect(out).toContain("<strong>thin</strong>")
        expect(out).not.toContain("<script")
        expect(out).not.toContain("__hacked")
        expect(out).not.toContain("<iframe")
        expect(out).not.toContain("onclick")
        expect(out).not.toContain("onerror")
        expect(out).not.toContain("javascript:")
    })
})
