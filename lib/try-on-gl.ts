import type { TryOnGLColor, TryOnGLEllipse, TryOnGLParams } from "@/lib/virtual-try-on"

// Per-pixel port of applyPigmentPass + drawLipDepthAndSpeculars (multiply, color, soft-light, screen, source-over).
// The mask is painted on a small 2D canvas and uploaded as alpha; everything else runs on the GPU.
const VERTEX_SHADER = `#version 300 es
in vec2 aPos;
out vec2 vUv;
void main() {
    vUv = vec2(aPos.x * 0.5 + 0.5, 0.5 - aPos.y * 0.5);
    gl_Position = vec4(aPos, 0.0, 1.0);
}`

const FRAGMENT_SHADER = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uFrame;
uniform sampler2D uMask;
uniform float uActive;
uniform vec2 uSize;
uniform int uMode;
uniform float uSplitX;
uniform vec3 uRgbA;
uniform vec4 uPigA;
uniform vec3 uRgbB;
uniform vec4 uPigB;
uniform float uSeamOn;
uniform vec2 uSeamC;
uniform vec2 uSeamAxis;
uniform vec2 uSeamR;
uniform float uSeamAlpha;
uniform float uSeamSoft;
uniform float uGlossOn;
uniform vec2 uGlossC;
uniform vec2 uGlossAxis;
uniform vec2 uGlossR;
uniform float uGlossAlpha;
uniform float uGlossSoft;

float lum(vec3 c) { return dot(c, vec3(0.3, 0.59, 0.11)); }

vec3 clipColor(vec3 c) {
    float l = lum(c);
    float n = min(c.r, min(c.g, c.b));
    float x = max(c.r, max(c.g, c.b));
    if (n < 0.0) c = l + (c - l) * l / max(l - n, 1e-5);
    if (x > 1.0) c = l + (c - l) * (1.0 - l) / max(x - l, 1e-5);
    return c;
}

vec3 setLum(vec3 c, float l) { return clipColor(c + (l - lum(c))); }

float softChannel(float cb, float cs) {
    float d = cb <= 0.25 ? ((16.0 * cb - 12.0) * cb + 4.0) * cb : sqrt(cb);
    return cs <= 0.5 ? cb - (1.0 - 2.0 * cs) * cb * (1.0 - cb) : cb + (2.0 * cs - 1.0) * (d - cb);
}

vec3 pigment(vec3 cb, vec3 rgb, vec4 p, float ma) {
    vec3 c = mix(cb, rgb, p.x * ma);
    c = mix(c, c * rgb, p.y * ma);
    c = mix(c, setLum(rgb, lum(c)), p.z * ma);
    vec3 sl = vec3(softChannel(c.r, rgb.r), softChannel(c.g, rgb.g), softChannel(c.b, rgb.b));
    return mix(c, sl, p.w * ma);
}

float ellipse(vec2 p, vec2 c, vec2 axis, vec2 r, float soft) {
    vec2 q = p - c;
    vec2 l = vec2(dot(q, axis), dot(q, vec2(-axis.y, axis.x))) / r;
    float k = clamp(soft / min(r.x, r.y), 0.05, 0.5);
    return 1.0 - smoothstep(1.0 - k, 1.0 + k, length(l));
}

void main() {
    // Live selfie is mirrored: flip the frame sample only
    vec3 cb = texture(uFrame, vec2(1.0 - vUv.x, vUv.y)).rgb;
    if (uActive < 0.5) {
        outColor = vec4(cb, 1.0);
        return;
    }
    vec2 p = vec2(vUv.x * uSize.x, vUv.y * uSize.y);
    float rg = uMode == 1 ? step(uSplitX, p.x) : 1.0;
    bool useB = uMode == 2 && p.x >= uSplitX;
    float ma = texture(uMask, vUv).a * rg;

    vec3 c = pigment(cb, useB ? uRgbB : uRgbA, useB ? uPigB : uPigA, ma);
    if (uSeamOn > 0.5) {
        float e = ellipse(p, uSeamC, uSeamAxis, uSeamR, uSeamSoft) * uSeamAlpha * rg;
        c = mix(c, c * vec3(38.0, 12.0, 18.0) / 255.0, e);
    }
    if (uGlossOn > 0.5) {
        float e = ellipse(p, uGlossC, uGlossAxis, uGlossR, uGlossSoft) * uGlossAlpha * ma;
        vec3 g = vec3(255.0, 250.0, 252.0) / 255.0;
        c = mix(c, c + g - c * g, e);
    }
    outColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}`

const UNIFORM_NAMES = [
    "uFrame",
    "uMask",
    "uActive",
    "uSize",
    "uMode",
    "uSplitX",
    "uRgbA",
    "uPigA",
    "uRgbB",
    "uPigB",
    "uSeamOn",
    "uSeamC",
    "uSeamAxis",
    "uSeamR",
    "uSeamAlpha",
    "uSeamSoft",
    "uGlossOn",
    "uGlossC",
    "uGlossAxis",
    "uGlossR",
    "uGlossAlpha",
    "uGlossSoft",
] as const

type UniformName = (typeof UNIFORM_NAMES)[number]

function compile(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader {
    const shader = gl.createShader(type)
    if (!shader) throw new Error("Unable to create shader")
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        const log = gl.getShaderInfoLog(shader) || "shader compile failed"
        gl.deleteShader(shader)
        throw new Error(log)
    }
    return shader
}

export class TryOnGLCompositor {
    private constructor(
        private readonly canvas: HTMLCanvasElement,
        private readonly gl: WebGL2RenderingContext,
        private readonly program: WebGLProgram,
        private readonly vao: WebGLVertexArrayObject,
        private readonly frameTex: WebGLTexture,
        private readonly maskTex: WebGLTexture,
        private readonly uniforms: Record<UniformName, WebGLUniformLocation | null>
    ) {}

    /** Returns null when WebGL2 is unavailable. Throws if the shader fails to build. */
    static create(canvas: HTMLCanvasElement): TryOnGLCompositor | null {
        const gl = canvas.getContext("webgl2", {
            alpha: false,
            antialias: false,
            depth: false,
            stencil: false,
            premultipliedAlpha: false,
            preserveDrawingBuffer: true,
        }) as WebGL2RenderingContext | null
        if (!gl) return null

        const program = gl.createProgram()
        if (!program) throw new Error("Unable to create WebGL program")
        gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, VERTEX_SHADER))
        gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER))
        gl.bindAttribLocation(program, 0, "aPos")
        gl.linkProgram(program)
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
            throw new Error(gl.getProgramInfoLog(program) || "program link failed")
        }
        gl.useProgram(program)

        const vao = gl.createVertexArray()
        const buffer = gl.createBuffer()
        if (!vao || !buffer) throw new Error("Unable to create WebGL buffers")
        gl.bindVertexArray(vao)
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
        gl.enableVertexAttribArray(0)
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)

        const makeTexture = () => {
            const tex = gl.createTexture()
            if (!tex) throw new Error("Unable to create texture")
            gl.bindTexture(gl.TEXTURE_2D, tex)
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
            return tex
        }
        const frameTex = makeTexture()
        const maskTex = makeTexture()
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)

        const uniforms = {} as Record<UniformName, WebGLUniformLocation | null>
        for (const name of UNIFORM_NAMES) uniforms[name] = gl.getUniformLocation(program, name)

        return new TryOnGLCompositor(canvas, gl, program, vao, frameTex, maskTex, uniforms)
    }

    /** Draws the mirrored camera frame; applies the makeup when params are provided. */
    render(video: HTMLVideoElement, mask: HTMLCanvasElement, width: number, height: number, params: TryOnGLParams | null) {
        const { gl, uniforms: u } = this
        if (this.canvas.width !== width || this.canvas.height !== height) {
            this.canvas.width = width
            this.canvas.height = height
        }
        gl.viewport(0, 0, width, height)
        gl.useProgram(this.program)
        gl.bindVertexArray(this.vao)

        gl.activeTexture(gl.TEXTURE0)
        gl.bindTexture(gl.TEXTURE_2D, this.frameTex)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video)
        gl.uniform1i(u.uFrame, 0)
        gl.uniform1i(u.uMask, 1)
        gl.uniform2f(u.uSize, width, height)
        gl.uniform1f(u.uActive, params ? 1 : 0)

        if (params) {
            gl.activeTexture(gl.TEXTURE1)
            gl.bindTexture(gl.TEXTURE_2D, this.maskTex)
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, mask)

            gl.uniform1i(u.uMode, params.mode)
            gl.uniform1f(u.uSplitX, params.splitX)
            this.setColor("A", params.colorA)
            this.setColor("B", params.colorB)
            this.setEllipse("Seam", params.seam)
            this.setEllipse("Gloss", params.gloss)
        }

        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    }

    dispose() {
        const { gl } = this
        gl.deleteTexture(this.frameTex)
        gl.deleteTexture(this.maskTex)
        gl.deleteVertexArray(this.vao)
        gl.deleteProgram(this.program)
    }

    private setColor(slot: "A" | "B", c: TryOnGLColor) {
        const u = this.uniforms
        const gl = this.gl
        gl.uniform3f(slot === "A" ? u.uRgbA : u.uRgbB, c.rgb[0], c.rgb[1], c.rgb[2])
        gl.uniform4f(slot === "A" ? u.uPigA : u.uPigB, c.veil, c.multiply, c.color, c.softLight)
    }

    private setEllipse(name: "Seam" | "Gloss", e: TryOnGLEllipse) {
        const u = this.uniforms
        const gl = this.gl
        const on = name === "Seam" ? u.uSeamOn : u.uGlossOn
        gl.uniform1f(on, e.on ? 1 : 0)
        if (name === "Seam") {
            gl.uniform2f(u.uSeamC, e.cx, e.cy)
            gl.uniform2f(u.uSeamAxis, e.axisX, e.axisY)
            gl.uniform2f(u.uSeamR, e.rx, e.ry)
            gl.uniform1f(u.uSeamAlpha, e.alpha)
            gl.uniform1f(u.uSeamSoft, e.soft)
        } else {
            gl.uniform2f(u.uGlossC, e.cx, e.cy)
            gl.uniform2f(u.uGlossAxis, e.axisX, e.axisY)
            gl.uniform2f(u.uGlossR, e.rx, e.ry)
            gl.uniform1f(u.uGlossAlpha, e.alpha)
            gl.uniform1f(u.uGlossSoft, e.soft)
        }
    }
}
