-- Dedicated retail barcode column on product_variants (separate from internal slug-based sku).
-- Enforces uniqueness for non-null barcodes while leaving unmapped variants NULL.

ALTER TABLE public.product_variants
    ADD COLUMN IF NOT EXISTS barcode text;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'product_variants_barcode_nonempty_check'
          AND conrelid = 'public.product_variants'::regclass
    ) THEN
        ALTER TABLE public.product_variants
            ADD CONSTRAINT product_variants_barcode_nonempty_check
            CHECK (barcode IS NULL OR btrim(barcode) <> '');
    END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS product_variants_barcode_unique_idx
    ON public.product_variants (barcode)
    WHERE barcode IS NOT NULL;
