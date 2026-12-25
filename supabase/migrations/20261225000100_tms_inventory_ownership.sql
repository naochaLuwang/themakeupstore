-- TMS inventory ownership integration (website side, additive).
-- Enables TMS-managed variant stock ownership, signed cache updates, durable
-- outbound TMS retries and replay protection.

alter table public.product_variants
  add column if not exists inventory_owner text not null default 'website';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'product_variants_inventory_owner_check'
      and conrelid = 'public.product_variants'::regclass
  ) then
    alter table public.product_variants
      add constraint product_variants_inventory_owner_check
      check (inventory_owner in ('website', 'tms'));
  end if;
end $$;

create or replace function public.guard_tms_owned_stock()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.inventory_owner = 'tms'
     and new.stock is distinct from old.stock
     and current_setting('app.tms_stock_cache_write', true) is distinct from 'on' then
    new.stock := old.stock;
  end if;
  return new;
end;
$$;

drop trigger if exists guard_tms_owned_stock on public.product_variants;
create trigger guard_tms_owned_stock
before update on public.product_variants
for each row execute function public.guard_tms_owned_stock();

create or replace function public.apply_tms_stock_cache(p_items jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item record;
  v_updated integer := 0;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) > 5000 then
    raise exception 'VALIDATION_FAILED: invalid stock cache payload'
      using errcode = 'P0001';
  end if;

  perform set_config('app.tms_stock_cache_write', 'on', true);

  for v_item in
    select * from jsonb_to_recordset(p_items)
      as x(external_variant_id uuid, qty integer)
  loop
    if v_item.external_variant_id is null
       or v_item.qty is null or v_item.qty < 0 or v_item.qty > 1000000 then
      raise exception 'VALIDATION_FAILED: invalid stock cache item'
        using errcode = 'P0001';
    end if;
    update public.product_variants
    set stock = v_item.qty
    where id = v_item.external_variant_id
      and inventory_owner = 'tms';
    if found then
      v_updated := v_updated + 1;
    end if;
  end loop;

  return v_updated;
end;
$$;

revoke all on function public.apply_tms_stock_cache(jsonb)
  from public, anon, authenticated;
grant execute on function public.apply_tms_stock_cache(jsonb)
  to service_role;

create table if not exists public.tms_request_nonces (
  nonce text primary key,
  request_timestamp bigint not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists tms_request_nonces_expiry_idx
  on public.tms_request_nonces (expires_at);
alter table public.tms_request_nonces enable row level security;
revoke all on table public.tms_request_nonces
  from public, anon, authenticated;

create or replace function public.register_tms_nonce(
  p_nonce text,
  p_timestamp bigint
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inserted boolean := false;
begin
  if p_nonce is null
     or char_length(p_nonce) not between 16 and 128
     or p_timestamp is null
     or abs(extract(epoch from now())::bigint - p_timestamp) > 300 then
    raise exception 'VALIDATION_FAILED: invalid TMS request timestamp or nonce'
      using errcode = 'P0001';
  end if;

  delete from public.tms_request_nonces where expires_at <= now();

  insert into public.tms_request_nonces (nonce, request_timestamp, expires_at)
  values (p_nonce, p_timestamp, to_timestamp(p_timestamp) + interval '10 minutes')
  on conflict (nonce) do nothing
  returning true into v_inserted;

  return coalesce(v_inserted, false);
end;
$$;

revoke all on function public.register_tms_nonce(text, bigint)
  from public, anon, authenticated;
grant execute on function public.register_tms_nonce(text, bigint)
  to service_role;

create table if not exists public.tms_inventory_outbox (
  id bigint generated always as identity primary key,
  command text not null check (command in ('bind', 'release', 'return')),
  payload jsonb not null default '{}'::jsonb,
  idempotency_key text not null unique,
  status text not null default 'pending'
    check (status in ('pending', 'processing', 'sent', 'failed')),
  attempts integer not null default 0 check (attempts >= 0),
  next_attempt_at timestamptz not null default now(),
  locked_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index if not exists tms_inventory_outbox_claim_idx
  on public.tms_inventory_outbox (status, next_attempt_at, id);
alter table public.tms_inventory_outbox enable row level security;
revoke all on table public.tms_inventory_outbox
  from public, anon, authenticated;
grant select, insert, update on table public.tms_inventory_outbox
  to service_role;

create or replace function public.enqueue_tms_return_from_order_item()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_delta integer := greatest(
    0,
    coalesce(new.stock_restored_quantity, 0) - coalesce(old.stock_restored_quantity, 0)
  );
begin
  if v_delta > 0
     and new.product_variant_id is not null
     and exists (
       select 1 from public.product_variants v
       where v.id = new.product_variant_id and v.inventory_owner = 'tms'
     ) then
    insert into public.tms_inventory_outbox (command, payload, idempotency_key)
    values (
      'return',
      jsonb_build_object(
        'websiteOrderId', new.order_id::text,
        'lines', jsonb_build_array(
          jsonb_build_object('externalVariantId', new.product_variant_id::text, 'qty', v_delta)
        )
      ),
      'return:' || new.id::text || ':' || new.stock_restored_quantity::text
    )
    on conflict (idempotency_key) do nothing;
  end if;
  return new;
end;
$$;

drop trigger if exists enqueue_tms_return_from_order_item on public.order_items;
create trigger enqueue_tms_return_from_order_item
after update of stock_restored_quantity on public.order_items
for each row execute function public.enqueue_tms_return_from_order_item();

create or replace function public.claim_tms_inventory_outbox(p_limit integer default 20)
returns setof public.tms_inventory_outbox
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_limit is null or p_limit < 1 or p_limit > 100 then
    raise exception 'VALIDATION_FAILED: invalid outbox limit' using errcode = 'P0001';
  end if;
  return query
  with claimed as (
    update public.tms_inventory_outbox o
    set status = 'processing',
        locked_at = now(),
        attempts = o.attempts + 1
    where o.id in (
      select id from public.tms_inventory_outbox
      where (status = 'pending' and next_attempt_at <= now())
         or (status = 'processing' and locked_at < now() - interval '5 minutes')
      order by id
      limit p_limit
      for update skip locked
    )
    returning o.*
  )
  select * from claimed order by id;
end;
$$;

create or replace function public.finish_tms_inventory_outbox(p_id bigint)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.tms_inventory_outbox
  set status = 'sent', sent_at = now(), locked_at = null, last_error = null
  where id = p_id and status = 'processing';
$$;

create or replace function public.fail_tms_inventory_outbox(p_id bigint, p_error text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.tms_inventory_outbox
  set status = case when attempts >= 10 then 'failed' else 'pending' end,
      next_attempt_at = now() + make_interval(mins => least(60, greatest(1, attempts * attempts))),
      locked_at = null,
      last_error = left(coalesce(p_error, 'Unknown error'), 1000)
  where id = p_id and status = 'processing';
$$;

revoke all on function public.claim_tms_inventory_outbox(integer)
  from public, anon, authenticated;
revoke all on function public.finish_tms_inventory_outbox(bigint)
  from public, anon, authenticated;
revoke all on function public.fail_tms_inventory_outbox(bigint, text)
  from public, anon, authenticated;
grant execute on function public.claim_tms_inventory_outbox(integer) to service_role;
grant execute on function public.finish_tms_inventory_outbox(bigint) to service_role;
grant execute on function public.fail_tms_inventory_outbox(bigint, text) to service_role;
