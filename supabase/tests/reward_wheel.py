#!/usr/bin/env python3
"""Run Glow Wheel checks in a disposable PostgreSQL database only."""
import os
import pathlib
import shutil
import subprocess
import tempfile

REPO = pathlib.Path(__file__).resolve().parents[2]
binary = pathlib.Path(os.environ.get('PG_BIN', '/opt/homebrew/opt/postgresql@17/bin'))
base = pathlib.Path(tempfile.mkdtemp(prefix='tms-reward-wheel-pg.', dir='/private/tmp'))
socket = base / 'socket'
socket.mkdir()
started = False


def run(args, sql=None, check=True):
    result = subprocess.run([str(arg) for arg in args], input=sql, capture_output=True, text=True)
    if check and result.returncode:
        raise RuntimeError(result.stderr[-8000:] + result.stdout[-2000:])
    return result


try:
    run([binary / 'initdb', '-D', base / 'data', '-A', 'trust', '--no-locale'])
    run([binary / 'pg_ctl', '-D', base / 'data', '-l', base / 'postgres.log',
         '-o', f"-k {socket} -h '' -p 55449", '-w', 'start'])
    started = True
    psql = [binary / 'psql', '-h', socket, '-p', '55449', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1']
    for file in [
        'supabase/tests/fixtures/financial_schema.sql',
        'supabase/tests/fixtures/reward_users_schema.sql',
        'supabase/migrations/20260706_create_loyalty_rewards.sql',
        'supabase/migrations/20260901_fix_loyalty_pending_balance.sql',
        'supabase/migrations/20260706_create_gift_cards.sql',
        'supabase/migrations/20261030072928_financial_checkout_security.sql',
        'supabase/migrations/20261113123408_rewards_users_security.sql',
        'supabase/tests/fixtures/reward_wheel_schema.sql',
    ]:
        run(psql + ['-f', REPO / file])

    migration = REPO / 'supabase/migrations/20261211121922_glow_wheel.sql'
    forced = "BEGIN;\n" + migration.read_text() + """
DO $$ BEGIN
  ASSERT (SELECT count(*) FROM public.reward_wheel_slices) = 8;
  RAISE EXCEPTION 'forced Glow Wheel rollback';
END $$;
COMMIT;
"""
    result = run(psql, forced, check=False)
    assert result.returncode != 0 and 'forced Glow Wheel rollback' in result.stderr, result.stderr
    absent = run(psql + ['-Atc', "SELECT to_regclass('public.reward_wheel_config') IS NULL AND to_regclass('public.reward_wheel_slices') IS NULL AND to_regclass('public.reward_wheel_spins') IS NULL AND NOT EXISTS(SELECT 1 FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname='claim_reward_wheel_spin')"]).stdout.strip()
    assert absent == 't', absent
    print('PASS: a late migration error rolls back every wheel object')

    suite = REPO / 'supabase/tests/reward_wheel.sql'
    run(psql + ['--single-transaction', '-f', migration])
    run(psql + ['-c', "SET ROLE service_role; UPDATE public.reward_wheel_config SET order_spin_min_amount=123; UPDATE public.reward_wheel_slices SET label='Admin preserved' WHERE position=0;"])
    run(psql + ['-c', """
ALTER TABLE public.reward_wheel_spins DROP CONSTRAINT reward_wheel_spins_claim_source_check;
ALTER TABLE public.reward_wheel_spins ADD CONSTRAINT reward_wheel_spins_claim_source_check
  CHECK (claim_source IN ('monthly', 'order'));
ALTER TABLE public.reward_wheel_spins DROP CONSTRAINT reward_wheel_spins_claim_shape;
ALTER TABLE public.reward_wheel_spins ADD CONSTRAINT reward_wheel_spins_claim_shape CHECK (
  (claim_source = 'monthly' AND claim_period ~ '^[0-9]{4}-[0-9]{2}$' AND order_id IS NULL)
  OR (claim_source = 'order' AND claim_period IS NULL)
);
"""])
    run(psql + ['--single-transaction', '-f', migration])
    preserved = run(psql + ['-Atc', "SELECT order_spin_min_amount||'|'||(SELECT label FROM public.reward_wheel_slices WHERE position=0)||'|'||(SELECT count(*) FROM public.reward_wheel_slices) FROM public.reward_wheel_config"]).stdout.strip()
    assert preserved == '123|Admin preserved|8', preserved
    upgraded = run(psql + ['-Atc', """
SELECT (SELECT pg_get_constraintdef(oid) LIKE '%admin_test%' FROM pg_constraint WHERE conname='reward_wheel_spins_claim_source_check')
   AND (SELECT pg_get_constraintdef(oid) LIKE '%admin_test%' FROM pg_constraint WHERE conname='reward_wheel_spins_claim_shape');
"""]).stdout.strip()
    assert upgraded == 't', upgraded
    run(psql + ['-c', "SET ROLE service_role; UPDATE public.reward_wheel_config SET order_spin_min_amount=0; UPDATE public.reward_wheel_slices SET label='10 M Coins' WHERE position=0;"])
    print('PASS: transactional apply and reapplication preserve admin changes')

    calls = [
        'SELECT public.pick_reward_wheel_slice(0);',
        "SELECT public.save_reward_wheel_config(NULL, '{}'::jsonb, '[]'::jsonb);",
        'SELECT public.claim_reward_wheel_spin(NULL, NULL);',
    ]
    for role in ['anon', 'authenticated']:
        for call in calls:
            result = run(psql + ['-c', f'SET ROLE {role}; {call}'], check=False)
            assert result.returncode != 0 and 'permission denied' in result.stderr, (role, call, result.stderr)
    print('PASS: anonymous and authenticated execution denied for all three RPCs')

    # Sections are independent transactions: collect every failure before stopping.
    suite_result = run(psql + ['-v', 'ON_ERROR_STOP=0', '-f', suite], check=False)
    environment = {**os.environ, 'TMS_TEST_PG_SOCKET': str(socket), 'TMS_TEST_PG_PORT': '55449',
                   'TMS_TEST_PSQL': str(binary / 'psql')}
    concurrent = subprocess.run(['python3', str(REPO / 'supabase/tests/reward_wheel_concurrency.py')],
                                env=environment, capture_output=True, text=True)
    errors = []
    if 'ERROR:' in suite_result.stderr:
        errors.append(suite_result.stderr)
    if concurrent.returncode:
        errors.append(concurrent.stderr + concurrent.stdout)
    if errors:
        raise RuntimeError('\n'.join(errors))
    print('PASS: defaults, picker, claims, exact-once rewards, promo, rollback, RLS and admin save')
    print(concurrent.stdout.strip())
finally:
    if started:
        subprocess.run([str(binary / 'pg_ctl'), '-D', str(base / 'data'), '-m', 'immediate', '-w', 'stop'], capture_output=True)
    shutil.rmtree(base)
