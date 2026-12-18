-- Structured beauty tags for product fit checks (idempotent).
-- skin_types: empty array = not tagged yet (keyword fallback is used instead).
-- fragrance_free: null = unknown, true = fragrance-free, false = contains fragrance.
alter table public.products add column if not exists skin_types text[] not null default '{}';
alter table public.products add column if not exists fragrance_free boolean;

alter table public.products drop constraint if exists products_skin_types_valid;
alter table public.products add constraint products_skin_types_valid
    check (skin_types <@ array['Oily','Dry','Combination','Sensitive','Normal']::text[]);
