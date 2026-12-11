-- Default campaign and all eight seed rows.
BEGIN;
SET LOCAL ROLE service_role;
DO $$ BEGIN
 ASSERT (SELECT is_enabled AND monthly_free_spins=1 AND order_spin_min_amount=0 AND updated_by IS NULL FROM public.reward_wheel_config WHERE id='default');
 ASSERT (SELECT count(*) FROM public.reward_wheel_slices)=8;
 ASSERT (SELECT array_agg(label ORDER BY position) FROM public.reward_wheel_slices)=ARRAY['10 M Coins','Better Luck Next Time','₹50 Off','20 M Coins','5% Off','50 M Coins','₹100 Off','Spin Again Next Month'];
 ASSERT (SELECT jsonb_agg(jsonb_build_array(reward_type,reward_value,min_order_amount,expiry_days,weight,color) ORDER BY position) FROM public.reward_wheel_slices)='[["coins",10,0,30,22,"#FC2779"],["none",0,0,30,24,"#3B2432"],["promo_fixed",50,999,30,12,"#F4A7C3"],["coins",20,0,30,16,"#6D3B56"],["promo_percent",5,1499,30,8,"#E9C46A"],["coins",50,0,30,5,"#C25585"],["promo_fixed",100,1999,30,3,"#2D1423"],["none",0,0,30,10,"#E9D8E1"]]'::jsonb;
 ASSERT (SELECT bool_and(is_active AND position BETWEEN 0 AND 7) FROM public.reward_wheel_slices);
END $$;
ROLLBACK;

-- Exact cumulative-weight boundaries, clamping, null input and inactive-slice gaps.
BEGIN;
SET LOCAL ROLE service_role;
DELETE FROM public.reward_wheel_slices;
INSERT INTO public.reward_wheel_slices(position,label,reward_type,reward_value,weight)
 SELECT g,'Slice '||g,'none',0,CASE g WHEN 1 THEN 2 ELSE 1 END FROM generate_series(0,2) g;
DO $$ DECLARE
 draws double precision[]:=ARRAY[0,0.249999999,0.25,0.749999999,0.75,1,-5];
 expected integer[]:=ARRAY[0,0,1,1,2,2,0];
 selected public.reward_wheel_slices%ROWTYPE;
 i integer;
BEGIN
 FOR i IN 1..array_length(draws,1) LOOP
  SELECT * INTO selected FROM public.pick_reward_wheel_slice(draws[i]);
  ASSERT selected.position=expected[i],format('draw %s selected %s, expected %s',draws[i],selected.position,expected[i]);
 END LOOP;
 SELECT * INTO selected FROM public.pick_reward_wheel_slice(NULL);
 ASSERT selected.position=0;
 UPDATE public.reward_wheel_slices SET is_active=false WHERE position=1;
 SELECT * INTO selected FROM public.pick_reward_wheel_slice(0.499999999);
 ASSERT selected.position=0;
 SELECT * INTO selected FROM public.pick_reward_wheel_slice(0.5);
 ASSERT selected.position=2;
 SELECT * INTO selected FROM public.pick_reward_wheel_slice(1);
 ASSERT selected.position=2;
END $$;
ROLLBACK;

-- Monthly replay/double prevention, monthly-to-order fallback, and real current loyalty triggers.
BEGIN;
SET LOCAL ROLE service_role;
UPDATE public.reward_wheel_slices SET is_active=(position=0);
UPDATE public.reward_wheel_slices SET label='25 Coin Test',reward_value=25,weight=1 WHERE position=0;
DO $$ DECLARE
 u uuid:='12121212-0000-4000-8000-000000000001';
 o uuid:='12121212-0000-4000-8000-000000000002';
 request uuid:='12121212-0000-4000-8000-000000000003';
 monthly uuid;
 order_spin uuid;
 r jsonb;
BEGIN
 INSERT INTO auth.users(id) VALUES(u);
 INSERT INTO public.profiles(id) VALUES(u);
 INSERT INTO public.loyalty_points(user_id,balance,lifetime_earned) VALUES(u,100,500);
 r:=public.claim_reward_wheel_spin(u,request);
 ASSERT (r->>'ok')::boolean AND r->'spin'->>'claim_source'='monthly';
 ASSERT r->'spin'->>'claim_period'=to_char(now() AT TIME ZONE 'Asia/Kolkata','YYYY-MM');
 monthly:=(r->'spin'->>'id')::uuid;
 ASSERT public.claim_reward_wheel_spin(u,request)=r;
 ASSERT public.claim_reward_wheel_spin(u,gen_random_uuid())->>'reason'='no_spins';
 ASSERT (SELECT count(*) FROM public.reward_wheel_spins WHERE user_id=u)=1;
 INSERT INTO public.orders(id,user_id,status,total) VALUES(o,u,'delivered',1000);
 r:=public.claim_reward_wheel_spin(u,gen_random_uuid());
 ASSERT (r->>'ok')::boolean AND r->'spin'->>'claim_source'='order' AND (r->'spin'->>'order_id')::uuid=o;
 order_spin:=(r->'spin'->>'id')::uuid;
 ASSERT (public.claim_reward_wheel_spin(u,request)->'spin'->>'id')::uuid=monthly;
 ASSERT public.claim_reward_wheel_spin(u,gen_random_uuid())->>'reason'='no_spins';
 ASSERT (SELECT balance FROM public.loyalty_points WHERE user_id=u)=150;
 ASSERT (SELECT lifetime_earned FROM public.loyalty_points WHERE user_id=u)=550;
 ASSERT (SELECT count(*) FROM public.loyalty_transactions WHERE user_id=u AND type='bonus' AND reference_type='wheel' AND status='available' AND amount=25)=2;
 ASSERT (SELECT count(DISTINCT reference_id) FROM public.loyalty_transactions WHERE user_id=u)=2;
 ASSERT (SELECT balance_before||','||balance_after FROM public.loyalty_transactions WHERE reference_id=monthly)='100,125';
 ASSERT (SELECT balance_before||','||balance_after FROM public.loyalty_transactions WHERE reference_id=order_spin)='125,150';
 ASSERT (SELECT count(*) FROM public.user_notifications WHERE user_id=u AND type='reward' AND link_url='/rewards/wheel')=2;
END $$;
ROLLBACK;

-- Admins receive five database-enforced test spins per IST month without an order.
BEGIN;
SET LOCAL ROLE service_role;
UPDATE public.reward_wheel_config SET monthly_free_spins=0,order_spin_min_amount=1000;
DO $$ DECLARE
 u uuid:='12121212-0000-4000-8000-000000000020';
 r jsonb;
 i integer;
BEGIN
 INSERT INTO auth.users(id) VALUES(u);
 INSERT INTO public.profiles(id) VALUES(u);
 UPDATE public.profiles SET is_admin=true,user_type='admin' WHERE id=u;
 FOR i IN 1..5 LOOP
  r:=public.claim_reward_wheel_spin(u,gen_random_uuid());
  ASSERT (r->>'ok')::boolean,format('admin test spin %s failed: %s',i,r);
  ASSERT r->'spin'->>'claim_source'='admin_test';
  ASSERT r->'spin'->>'claim_period'=to_char(now() AT TIME ZONE 'Asia/Kolkata','YYYY-MM');
 END LOOP;
 ASSERT public.claim_reward_wheel_spin(u,gen_random_uuid())->>'reason'='no_spins';
 ASSERT (SELECT count(*) FROM public.reward_wheel_spins WHERE user_id=u AND claim_source='admin_test')=5;
END $$;
ROLLBACK;

-- Fulfilment, amount threshold, ownership, deterministic order choice and once-per-order eligibility.
BEGIN;
SET LOCAL ROLE service_role;
UPDATE public.reward_wheel_config SET monthly_free_spins=0,order_spin_min_amount=1000;
UPDATE public.reward_wheel_slices SET is_active=(position=1);
DO $$ DECLARE
 low uuid:='22222222-0000-4000-8000-000000000001';
 u uuid:='22222222-0000-4000-8000-000000000002';
 other uuid:='22222222-0000-4000-8000-000000000003';
 delivered uuid:='22222222-0000-4000-8000-000000000010';
 picked uuid:='22222222-0000-4000-8000-000000000011';
 request uuid:=gen_random_uuid();
 r jsonb;
BEGIN
 INSERT INTO auth.users(id) VALUES(low),(u),(other);
 INSERT INTO public.profiles(id) VALUES(low),(u),(other);
 INSERT INTO public.orders(user_id,status,total) VALUES(low,'pending',2000),(low,'delivered',999);
 ASSERT public.claim_reward_wheel_spin(low,gen_random_uuid())->>'reason'='no_spins';
 INSERT INTO public.orders(id,user_id,status,total,created_at) VALUES
  (delivered,u,'delivered',1000,now()-interval '2 hours'),
  (picked,u,'picked_up',1001,now()-interval '1 hour'),
  (gen_random_uuid(),u,'pending',5000,now()-interval '3 hours'),
  (gen_random_uuid(),u,'cancelled',5000,now()-interval '4 hours'),
  (gen_random_uuid(),other,'delivered',5000,now()-interval '5 hours');
 r:=public.claim_reward_wheel_spin(u,request);
 ASSERT (r->>'ok')::boolean AND (r->'spin'->>'order_id')::uuid=delivered;
 r:=public.claim_reward_wheel_spin(u,gen_random_uuid());
 ASSERT (r->>'ok')::boolean AND (r->'spin'->>'order_id')::uuid=picked;
 ASSERT public.claim_reward_wheel_spin(u,gen_random_uuid())->>'reason'='no_spins';
 ASSERT (SELECT count(*) FROM public.reward_wheel_spins WHERE user_id=u AND claim_source='order')=2;
 ASSERT (SELECT count(DISTINCT order_id) FROM public.reward_wheel_spins WHERE user_id=u)=2;
 BEGIN
  PERFORM public.claim_reward_wheel_spin(other,request);
  RAISE EXCEPTION 'Expected cross-user request replay rejection';
 EXCEPTION WHEN raise_exception THEN
  IF SQLERRM<>'Spin request was already used' THEN RAISE; END IF;
 END;
END $$;
ROLLBACK;

-- Personal fixed promo shape, SPIN code, limits, owner, expiry/minimum and reward inbox entry.
BEGIN;
SET LOCAL ROLE service_role;
UPDATE public.reward_wheel_slices SET is_active=(position=2);
UPDATE public.reward_wheel_slices SET expiry_days=7 WHERE position=2;
DO $$ DECLARE
 u uuid:='33333333-0000-4000-8000-000000000001';
 request uuid:='33333333-0000-4000-8000-000000000002';
 spin public.reward_wheel_spins%ROWTYPE;
 promo public.promo_codes%ROWTYPE;
BEGIN
 INSERT INTO auth.users(id) VALUES(u);
 INSERT INTO public.profiles(id) VALUES(u);
 ASSERT (public.claim_reward_wheel_spin(u,request)->>'ok')::boolean;
 SELECT * INTO spin FROM public.reward_wheel_spins WHERE request_id=request;
 SELECT * INTO promo FROM public.promo_codes WHERE id=spin.promo_code_id;
 ASSERT spin.reward_type='promo_fixed' AND spin.promo_code=promo.code;
 ASSERT promo.code~'^SPIN[0-9A-F]{12}$';
 ASSERT promo.assigned_user_id=u AND promo.welcome_source='wheel';
 ASSERT promo.discount_type='fixed' AND promo.discount_value=50 AND promo.max_discount_amount=50;
 ASSERT promo.min_order_amount=999 AND promo.usage_limit=1 AND promo.used_count=0 AND promo.once_per_user AND promo.is_active AND promo.apply_to='all';
 ASSERT promo.expires_at>now()+interval '6 days 23 hours' AND promo.expires_at<now()+interval '7 days 1 hour';
 ASSERT (SELECT count(*) FROM public.user_notifications WHERE user_id=u AND type='reward' AND body LIKE '%'||promo.code||'%' AND link_url='/rewards/wheel')=1;
END $$;
ROLLBACK;

-- A late inbox failure must undo the spin and either kind of issued reward.
BEGIN;
CREATE FUNCTION public.reject_wheel_notification() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Injected notification failure'; END $$;
CREATE TRIGGER reject_wheel_notification BEFORE INSERT ON public.user_notifications FOR EACH ROW EXECUTE FUNCTION public.reject_wheel_notification();
SET LOCAL ROLE service_role;
DO $$ DECLARE
 coin_user uuid:='44444444-0000-4000-8000-000000000001';
 promo_user uuid:='44444444-0000-4000-8000-000000000002';
BEGIN
 INSERT INTO auth.users(id) VALUES(coin_user),(promo_user);
 INSERT INTO public.profiles(id) VALUES(coin_user),(promo_user);
 INSERT INTO public.loyalty_points(user_id,balance,lifetime_earned) VALUES(coin_user,100,400);
 UPDATE public.reward_wheel_slices SET is_active=(position=2);
 BEGIN
  PERFORM public.claim_reward_wheel_spin(promo_user,gen_random_uuid());
  RAISE EXCEPTION 'Expected notification failure';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'Injected notification failure' THEN RAISE; END IF;
 END;
 ASSERT NOT EXISTS(SELECT 1 FROM public.reward_wheel_spins WHERE user_id=promo_user);
 ASSERT NOT EXISTS(SELECT 1 FROM public.promo_codes WHERE assigned_user_id=promo_user);
 UPDATE public.reward_wheel_slices SET is_active=(position=0);
 BEGIN
  PERFORM public.claim_reward_wheel_spin(coin_user,gen_random_uuid());
  RAISE EXCEPTION 'Expected notification failure';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'Injected notification failure' THEN RAISE; END IF;
 END;
 ASSERT NOT EXISTS(SELECT 1 FROM public.reward_wheel_spins WHERE user_id=coin_user);
 ASSERT NOT EXISTS(SELECT 1 FROM public.loyalty_transactions WHERE user_id=coin_user);
 ASSERT (SELECT balance||','||lifetime_earned FROM public.loyalty_points WHERE user_id=coin_user)='100,400';
 ASSERT NOT EXISTS(SELECT 1 FROM public.user_notifications WHERE user_id IN(coin_user,promo_user));
END $$;
ROLLBACK;

-- Authenticated RLS: active campaign rows, own spin history only, and no direct writes.
BEGIN;
SET LOCAL ROLE service_role;
INSERT INTO public.profiles(id) VALUES('55555555-0000-4000-8000-000000000001'),('55555555-0000-4000-8000-000000000002');
INSERT INTO public.reward_wheel_spins(request_id,user_id,claim_source,claim_period,slice_label,reward_type) VALUES
 ('55555555-0000-4000-8000-000000000011','55555555-0000-4000-8000-000000000001','monthly',to_char(now() AT TIME ZONE 'Asia/Kolkata','YYYY-MM'),'Own','none'),
 ('55555555-0000-4000-8000-000000000012','55555555-0000-4000-8000-000000000002','monthly',to_char(now() AT TIME ZONE 'Asia/Kolkata','YYYY-MM'),'Other','none');
RESET ROLE;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub='55555555-0000-4000-8000-000000000001';
DO $$ DECLARE statement text; BEGIN
 ASSERT (SELECT count(*) FROM public.reward_wheel_config)=1;
 ASSERT (SELECT count(*) FROM public.reward_wheel_slices)=8;
 ASSERT (SELECT count(*) FROM public.reward_wheel_spins)=1;
 ASSERT (SELECT slice_label FROM public.reward_wheel_spins)='Own';
 FOREACH statement IN ARRAY ARRAY[
  'INSERT INTO public.reward_wheel_config(id) VALUES(''default'')',
  'UPDATE public.reward_wheel_config SET is_enabled=false',
  'DELETE FROM public.reward_wheel_config',
  'INSERT INTO public.reward_wheel_slices(position,label,reward_type,reward_value,weight) VALUES(8,''Client'',''none'',0,1)',
  'UPDATE public.reward_wheel_slices SET label=''Client''',
  'DELETE FROM public.reward_wheel_slices',
  'INSERT INTO public.reward_wheel_spins(request_id,user_id,claim_source,claim_period,slice_label,reward_type) VALUES(gen_random_uuid(),auth.uid(),''monthly'',''2026-12'',''Client'',''none'')',
  'UPDATE public.reward_wheel_spins SET slice_label=''Client''',
  'DELETE FROM public.reward_wheel_spins'
 ] LOOP
  BEGIN
   EXECUTE statement;
   RAISE EXCEPTION 'Expected client write denial: %',statement;
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
 END LOOP;
END $$;
SET LOCAL request.jwt.claim.sub='55555555-0000-4000-8000-000000000002';
DO $$ BEGIN ASSERT (SELECT count(*) FROM public.reward_wheel_spins)=1; ASSERT (SELECT slice_label FROM public.reward_wheel_spins)='Other'; END $$;
RESET ROLE;
SET LOCAL ROLE service_role;
UPDATE public.reward_wheel_config SET is_enabled=false;
UPDATE public.reward_wheel_slices SET is_active=false WHERE position=0;
RESET ROLE;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub='55555555-0000-4000-8000-000000000001';
DO $$ BEGIN
 ASSERT (SELECT count(*) FROM public.reward_wheel_config)=0;
 ASSERT (SELECT count(*) FROM public.reward_wheel_slices)=7;
 ASSERT NOT has_table_privilege('anon','public.reward_wheel_config','SELECT');
 ASSERT NOT has_table_privilege('anon','public.reward_wheel_spins','SELECT');
END $$;
ROLLBACK;

-- Service-only save RPC: actor and payload validation plus deferred-position reorder.
BEGIN;
SET LOCAL ROLE service_role;
DO $$ DECLARE
 actor uuid:='99999999-0000-4000-8000-000000000001';
 ordinary uuid:='66666666-0000-4000-8000-000000000001';
 deleted uuid:='66666666-0000-4000-8000-000000000002';
 config jsonb:='{"is_enabled":true,"monthly_free_spins":1,"order_spin_min_amount":0}'::jsonb;
 payload jsonb;
 reordered jsonb;
BEGIN
 INSERT INTO public.profiles(id) VALUES(ordinary),(deleted);
 UPDATE public.profiles SET is_admin=true,user_type='admin',deleted_at=now() WHERE id=deleted;
 SELECT jsonb_agg(to_jsonb(s) ORDER BY position) INTO payload FROM public.reward_wheel_slices s;
 BEGIN PERFORM public.save_reward_wheel_config(ordinary,NULL::jsonb,NULL::jsonb); RAISE EXCEPTION 'Expected non-admin rejection'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'Administrative access required' THEN RAISE; END IF; END;
 BEGIN PERFORM public.save_reward_wheel_config(deleted,config,payload); RAISE EXCEPTION 'Expected deleted-admin rejection'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'Administrative access required' THEN RAISE; END IF; END;
 BEGIN PERFORM public.save_reward_wheel_config(actor,jsonb_set(config,'{monthly_free_spins}','2'),payload); RAISE EXCEPTION 'Expected settings rejection'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'Invalid Glow Wheel campaign settings' THEN RAISE; END IF; END;
 BEGIN PERFORM public.save_reward_wheel_config(actor,config,'[]'); RAISE EXCEPTION 'Expected count rejection'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'Glow Wheel requires 2 to 12 slices' THEN RAISE; END IF; END;
 SELECT jsonb_agg(to_jsonb(s)||'{"is_active":false}' ORDER BY position) INTO reordered FROM public.reward_wheel_slices s;
 BEGIN PERFORM public.save_reward_wheel_config(actor,config,reordered); RAISE EXCEPTION 'Expected active-count rejection'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'At least two slices must be active' THEN RAISE; END IF; END;
 reordered:=jsonb_set(payload,'{0,label}','""');
 BEGIN PERFORM public.save_reward_wheel_config(actor,config,reordered); RAISE EXCEPTION 'Expected slice rejection'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'Invalid Glow Wheel slice' THEN RAISE; END IF; END;
 reordered:=jsonb_set(payload,'{1,id}',payload->0->'id');
 BEGIN PERFORM public.save_reward_wheel_config(actor,config,reordered); RAISE EXCEPTION 'Expected duplicate rejection'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'Duplicate Glow Wheel slice ID' THEN RAISE; END IF; END;
 SELECT jsonb_agg(to_jsonb(s) ORDER BY position DESC) INTO reordered FROM public.reward_wheel_slices s;
 PERFORM public.save_reward_wheel_config(actor,'{"is_enabled":false,"monthly_free_spins":0,"order_spin_min_amount":250}',reordered);
 ASSERT NOT EXISTS(SELECT 1 FROM public.reward_wheel_slices s WHERE s.id<>((reordered->s.position->>'id')::uuid));
 ASSERT (SELECT label FROM public.reward_wheel_slices WHERE position=0)='Spin Again Next Month';
 ASSERT (SELECT label FROM public.reward_wheel_slices WHERE position=7)='10 M Coins';
 ASSERT (SELECT NOT is_enabled AND monthly_free_spins=0 AND order_spin_min_amount=250 AND updated_by=actor FROM public.reward_wheel_config);
END $$;
ROLLBACK;
