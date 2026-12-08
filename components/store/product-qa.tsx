"use client"

import { useState, useEffect } from "react"
import { MessageCircleQuestion, ShieldCheck, Send, Loader2, CheckCircle2 } from "lucide-react"
import { createClient } from "@/utils/supabase/client"
import {
    askProductQuestion,
    answerProductQuestion,
    type ProductQuestionRow,
} from "@/app/actions/product-qa"

interface ProductQASectionProps {
    productId: string
    initialQuestions?: ProductQuestionRow[]
}

export function ProductQASection({ productId, initialQuestions = [] }: ProductQASectionProps) {
    const [questions, setQuestions] = useState<ProductQuestionRow[]>(initialQuestions)
    const [askOpen, setAskOpen] = useState(false)
    const [questionText, setQuestionText] = useState("")
    const [submittingQuestion, setSubmittingQuestion] = useState(false)
    const [answeringId, setAnsweringId] = useState<string | null>(null)
    const [answerText, setAnswerText] = useState("")
    const [submittingAnswer, setSubmittingAnswer] = useState(false)
    const [userId, setUserId] = useState<string | null>(null)
    const [canAnswer, setCanAnswer] = useState(false)
    const [qaNotice, setQaNotice] = useState<{ type: "error" | "success"; text: string } | null>(null)

    useEffect(() => {
        setQuestions(initialQuestions)
    }, [initialQuestions])

    useEffect(() => {
        let cancelled = false
        const supabase = createClient()
        async function loadCapabilities() {
            try {
                const authRes = await supabase.auth.getUser()
                const user = authRes?.data?.user as { id: string } | null
                if (cancelled || !user) return
                setUserId(user.id)
                const [{ data: profile }, { data: purchase }] = await Promise.all([
                    supabase.from("profiles").select("is_admin, user_type").eq("id", user.id).maybeSingle(),
                    supabase
                        .from("order_items")
                        .select("id, orders!inner(user_id, status)")
                        .eq("product_id", productId)
                        .eq("orders.user_id", user.id)
                        .neq("orders.status", "cancelled")
                        .limit(1),
                ])
                if (!cancelled) {
                    const isAdmin = Boolean(profile?.is_admin || profile?.user_type === "admin")
                    setCanAnswer(isAdmin || Boolean(purchase && purchase.length > 0))
                }
            } catch {
                // Non-critical capability check
            }
        }
        void loadCapabilities()
        return () => {
            cancelled = true
        }
    }, [productId])

    const handleAskSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!userId) {
            setQaNotice({ type: "error", text: "Please sign in to ask a question." })
            return
        }
        const trimmed = questionText.trim()
        if (trimmed.length < 6) {
            setQaNotice({ type: "error", text: "Please enter at least 6 characters." })
            return
        }
        setQaNotice(null)
        setSubmittingQuestion(true)
        try {
            const res = await askProductQuestion({ productId, question: trimmed })
            if (!res.ok) {
                setQaNotice({ type: "error", text: res.error })
                return
            }
            setQuestions((prev) => [res.item, ...prev])
            setQuestionText("")
            setAskOpen(false)
            setQaNotice({ type: "success", text: "Question posted!" })
        } finally {
            setSubmittingQuestion(false)
        }
    }

    const handleAnswerSubmit = async (questionId: string) => {
        const trimmed = answerText.trim()
        if (trimmed.length < 4) {
            setQaNotice({ type: "error", text: "Please write a helpful answer (4+ characters)." })
            return
        }
        setQaNotice(null)
        setSubmittingAnswer(true)
        try {
            const res = await answerProductQuestion({ questionId, answer: trimmed })
            if (!res.ok) {
                setQaNotice({ type: "error", text: res.error })
                return
            }
            setQuestions((prev) =>
                prev.map((q) =>
                    q.id === questionId
                        ? {
                              ...q,
                              answer: res.answer,
                              answered_by: res.answered_by,
                              answered_at: res.answered_at,
                              is_official: res.is_official,
                          }
                        : q
                )
            )
            setAnsweringId(null)
            setAnswerText("")
            setQaNotice({ type: "success", text: "Answer posted!" })
        } finally {
            setSubmittingAnswer(false)
        }
    }

    return (
        <div className="border border-gray-100 rounded-2xl bg-white p-4 md:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                    <MessageCircleQuestion className="w-4 h-4 text-[#fc2779]" />
                    <h3 className="text-sm md:text-base font-semibold text-gray-900">
                        Customer Q&amp;A ({questions.length})
                    </h3>
                </div>
                <button
                    type="button"
                    onClick={() => {
                        if (!userId) {
                            setQaNotice({ type: "error", text: "Sign in to ask a product question." })
                            return
                        }
                        setQaNotice(null)
                        setAskOpen((prev) => !prev)
                    }}
                    className="border border-[#fc2779] text-[#fc2779] hover:bg-pink-50 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors"
                >
                    {askOpen ? "Cancel" : "Ask a Question"}
                </button>
            </div>

            {qaNotice && (
                <p
                    role="status"
                    className={`rounded-lg px-3 py-2 text-xs font-medium ${
                        qaNotice.type === "error"
                            ? "bg-rose-50 text-rose-700 border border-rose-200"
                            : "bg-emerald-50 text-emerald-700 border border-emerald-200"
                    }`}
                >
                    {qaNotice.text}
                </p>
            )}

            {askOpen && (
                <form onSubmit={handleAskSubmit} className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2.5">
                    <textarea
                        rows={2}
                        maxLength={400}
                        value={questionText}
                        onChange={(e) => setQuestionText(e.target.value)}
                        placeholder="Ask about finish, shade undertone, longevity, or skin suitability..."
                        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs md:text-sm text-gray-900 focus:outline-none focus:border-[#fc2779]"
                    />
                    <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] text-slate-400">{questionText.trim().length}/400</span>
                        <button
                            type="submit"
                            disabled={submittingQuestion || questionText.trim().length < 6}
                            className="h-8 px-4 rounded-lg bg-[#fc2779] text-white text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[#e0226b] disabled:opacity-50"
                        >
                            {submittingQuestion ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                            Post Question
                        </button>
                    </div>
                </form>
            )}

            {questions.length === 0 ? (
                <p className="text-xs text-slate-400 py-2">
                    No questions yet. Ask about shade tone, coverage, or usage tips.
                </p>
            ) : (
                <div className="divide-y divide-gray-100">
                    {questions.slice(0, 6).map((q) => (
                        <div key={q.id} className="py-3 first:pt-0 last:pb-0 space-y-2">
                            <div className="flex items-start justify-between gap-2">
                                <p className="text-xs md:text-sm font-semibold text-gray-900">
                                    Q: {q.question}
                                </p>
                                <span className="text-[10px] text-gray-400 shrink-0">
                                    {q.user_name}
                                </span>
                            </div>

                            {q.answer ? (
                                <div className="rounded-lg bg-pink-50/40 border border-pink-100/80 px-3 py-2 space-y-1">
                                    <p className="text-xs text-gray-700 leading-relaxed">
                                        <span className="font-bold text-gray-900">A: </span>
                                        {q.answer}
                                    </p>
                                    <div className="flex items-center gap-1.5 text-[10px] text-gray-500">
                                        {q.is_official ? (
                                            <span className="inline-flex items-center gap-1 font-bold text-[#fc2779]">
                                                <ShieldCheck className="w-3 h-3" /> {q.answered_by || "Store Specialist"}
                                            </span>
                                        ) : (
                                            <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                                                <CheckCircle2 className="w-3 h-3" /> {q.answered_by || "Verified Buyer"}
                                            </span>
                                        )}
                                    </div>
                                </div>
                            ) : canAnswer ? (
                                answeringId === q.id ? (
                                    <div className="flex gap-2">
                                        <input
                                            type="text"
                                            maxLength={600}
                                            value={answerText}
                                            onChange={(e) => setAnswerText(e.target.value)}
                                            placeholder="Write an answer..."
                                            className="flex-1 h-8 rounded-lg border border-slate-200 px-3 text-xs focus:outline-none focus:border-[#fc2779]"
                                        />
                                        <button
                                            type="button"
                                            disabled={submittingAnswer}
                                            onClick={() => { void handleAnswerSubmit(q.id) }}
                                            className="h-8 px-3 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-black disabled:opacity-50"
                                        >
                                            {submittingAnswer ? "..." : "Reply"}
                                        </button>
                                    </div>
                                ) : (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setAnsweringId(q.id)
                                            setAnswerText("")
                                        }}
                                        className="text-[11px] font-semibold text-[#fc2779] hover:underline"
                                    >
                                        Answer this question
                                    </button>
                                )
                            ) : (
                                <p className="text-[11px] text-slate-400">Awaiting specialist or buyer reply</p>
                            )}
                        </div>
                    ))}
                </div>
            )}
        </div>
    )
}
