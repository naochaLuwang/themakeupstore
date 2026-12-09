"use client"

import { FileSpreadsheet, FileText } from "lucide-react"
import * as XLSX from "xlsx"
import jsPDF from "jspdf"
import autoTable from "jspdf-autotable"
import { formatIstShortDate, safeSpreadsheetCell, toIstDateStr } from "@/lib/admin-reports"

interface ExportReportRow {
    created_at?: string
    profiles?: { full_name?: string | null } | Array<{ full_name?: string | null }> | null
    status?: string | null
    payment_status?: string | null
    total?: number | null
    name?: string
    currentStock?: number
    unitsSold?: number
}

export function ReportExportButtons({ data, type = "velocity" }: { data: ExportReportRow[], type?: "velocity" | "revenue" }) {

    const exportExcel = () => {
        const reportData = type === "revenue"
            ? data.map(o => {
                const profile = Array.isArray(o.profiles) ? o.profiles[0] : o.profiles;
                return {
                    "Date (IST)": formatIstShortDate(o.created_at || ""),
                    "Customer": safeSpreadsheetCell(profile?.full_name || "Guest User"),
                    "Order Status": safeSpreadsheetCell(o.status),
                    "Payment Status": safeSpreadsheetCell(o.payment_status),
                    "Total Amount": Number(o.total || 0)
                }
            })
            : data.map(item => ({
                "Product": safeSpreadsheetCell(item.name),
                "Current Stock": Number(item.currentStock ?? 0),
                "Units Sold": Number(item.unitsSold ?? 0),
                "Status": (item.unitsSold ?? 0) > (item.currentStock ?? 0) ? "Refill" : "Stable"
            }));

        const worksheet = XLSX.utils.json_to_sheet(reportData);
        const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, worksheet, "Report Data");
        XLSX.writeFile(workbook, `${type}-audit-${toIstDateStr(Date.now())}.xlsx`);
    }

    const exportPDF = () => {
        const doc = new jsPDF();
        doc.setFontSize(14);
        doc.text(`${type.toUpperCase()} AUDIT (IST)`, 14, 15);

        const headers = type === "revenue"
            ? [['Date (IST)', 'Customer', 'Status', 'Total']]
            : [['Product', 'Stock', 'Sold', 'Status']];

        const body = type === "revenue"
            ? data.map(o => {
                const profile = Array.isArray(o.profiles) ? o.profiles[0] : o.profiles;
                return [
                    formatIstShortDate(o.created_at || ""),
                    profile?.full_name || "Guest",
                    o.status || "",
                    `Rs. ${Number(o.total || 0)}`
                ]
            })
            : data.map(i => {
                const stock = Number(i.currentStock ?? 0);
                const sold = Number(i.unitsSold ?? 0);
                return [i.name || "", stock, sold, sold > stock ? "Refill" : "Stable"];
            });

        autoTable(doc, {
            startY: 25,
            head: headers,
            body: body,
            theme: 'striped',
            headStyles: { fillColor: [0, 0, 0] }
        });
        doc.save(`${type}-report.pdf`);
    }

    return (
        <div className="flex gap-1">
            <button onClick={exportExcel} className="flex items-center gap-1 px-3 py-1.5 bg-emerald-50 text-emerald-700 rounded-lg text-xs font-semibold border border-emerald-100 hover:bg-emerald-100 transition-colors">
                <FileSpreadsheet className="w-4 h-4 stroke-[1.5]" /> Excel
            </button>
            <button onClick={exportPDF} className="flex items-center gap-1 px-3 py-1.5 bg-red-50 text-red-700 rounded-lg text-xs font-semibold border border-red-100 hover:bg-red-100 transition-colors">
                <FileText className="w-4 h-4 stroke-[1.5]" /> PDF
            </button>
        </div>
    )
}