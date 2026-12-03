"use client"

import { useCart } from "@/components/store/use-cart";
import { ShoppingCart } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

export function CartButton() {
    const [mounted, setMounted] = useState(false);
    const total = useCart((state) => state.totalItems());

    // Fix hydration mismatch
    useEffect(() => { setMounted(true) }, []);

    if (!mounted) return <ShoppingCart className="w-5 h-5 text-slate-400" />;

    return (
        <Link href="/cart" aria-label={mounted && total > 0 ? `Shopping bag, ${total} items` : "Shopping bag"} className="relative flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 md:border-0 transition-colors">
            <div className="relative">
                <ShoppingCart className="w-5 h-5" />
                {total > 0 && (
                    <span className="absolute -top-1.5 -right-1.5 bg-primary text-white text-[9px] font-bold w-4 h-4 flex items-center justify-center rounded-full animate-in zoom-in">
                        {total}
                    </span>
                )}
            </div>
        </Link>
    );
}