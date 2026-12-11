"""Glow Wheel races; only the disposable local wheel cluster is accepted."""
import concurrent.futures
import json
import os
import subprocess
import threading
import uuid

socket = os.environ['TMS_TEST_PG_SOCKET']
assert socket.startswith('/private/tmp/tms-reward-wheel-pg.')
psql = [os.environ['TMS_TEST_PSQL'], '-h', socket, '-p', os.environ['TMS_TEST_PG_PORT'],
        '-d', 'postgres', '-qAt', '-v', 'ON_ERROR_STOP=1']


def query(sql, check=True):
    result = subprocess.run(psql, input='SET ROLE service_role;\n' + sql, text=True, capture_output=True, timeout=25)
    if check and result.returncode:
        raise AssertionError(result.stderr)
    return result


def scalar(sql):
    return query(sql).stdout.strip()


def user():
    ident = str(uuid.uuid4())
    query(f"INSERT INTO auth.users(id) VALUES('{ident}'); INSERT INTO profiles(id) VALUES('{ident}'); INSERT INTO loyalty_points(user_id,balance,lifetime_earned) VALUES('{ident}',0,0);")
    return ident


def order(owner):
    ident = str(uuid.uuid4())
    query(f"INSERT INTO orders(id,user_id,status,total) VALUES('{ident}','{owner}','delivered',1000);")
    return ident


def claim(owner, request):
    return f"SELECT public.claim_reward_wheel_spin('{owner}','{request}');"


def pair(first, second):
    barrier = threading.Barrier(2)

    def execute(sql):
        barrier.wait()
        result = query('SELECT pg_sleep(0.1); ' + sql, check=False)
        assert result.returncode == 0, result.stderr
        return json.loads(result.stdout.strip().splitlines()[-1])

    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
        futures = [pool.submit(execute, sql) for sql in [first, second]]
        return [future.result() for future in futures]


query("UPDATE reward_wheel_config SET monthly_free_spins=1,order_spin_min_amount=1000,is_enabled=true; UPDATE reward_wheel_slices SET is_active=(position=0); UPDATE reward_wheel_slices SET reward_type='coins',reward_value=25,label='Concurrent coins',weight=1 WHERE position=0;")

owner = user()
request = str(uuid.uuid4())
results = pair(claim(owner, request), claim(owner, request))
assert all(result['ok'] for result in results)
assert len({result['spin']['id'] for result in results}) == 1
assert scalar(f"SELECT balance||','||lifetime_earned FROM loyalty_points WHERE user_id='{owner}'") == '25,25'
assert scalar(f"SELECT count(*) FROM reward_wheel_spins WHERE user_id='{owner}'") == '1'
assert scalar(f"SELECT count(*) FROM loyalty_transactions WHERE user_id='{owner}'") == '1'
assert scalar(f"SELECT count(*) FROM user_notifications WHERE user_id='{owner}'") == '1'
print('PASS: concurrent identical requests replay one spin, coin credit and notification')

owner = user()
results = pair(claim(owner, str(uuid.uuid4())), claim(owner, str(uuid.uuid4())))
assert sorted(result['ok'] for result in results) == [False, True]
assert next(result for result in results if not result['ok'])['reason'] == 'no_spins'
assert scalar(f"SELECT count(*) FROM reward_wheel_spins WHERE user_id='{owner}'") == '1'
assert scalar(f"SELECT balance||','||lifetime_earned FROM loyalty_points WHERE user_id='{owner}'") == '25,25'
print('PASS: different concurrent requests cannot claim two monthly spins')

query("UPDATE reward_wheel_config SET monthly_free_spins=0;")
owner = user()
order_id = order(owner)
results = pair(claim(owner, str(uuid.uuid4())), claim(owner, str(uuid.uuid4())))
assert sorted(result['ok'] for result in results) == [False, True]
won = next(result for result in results if result['ok'])
assert won['spin']['claim_source'] == 'order' and won['spin']['order_id'] == order_id
assert scalar(f"SELECT count(*) FROM reward_wheel_spins WHERE order_id='{order_id}'") == '1'
assert scalar(f"SELECT balance FROM loyalty_points WHERE user_id='{owner}'") == '25'
print('PASS: concurrent requests consume one eligible order only once')

query("UPDATE reward_wheel_config SET monthly_free_spins=1;")
owner = user()
order_id = order(owner)
results = pair(claim(owner, str(uuid.uuid4())), claim(owner, str(uuid.uuid4())))
assert all(result['ok'] for result in results), results
assert {result['spin']['claim_source'] for result in results} == {'monthly', 'order'}
assert scalar(f"SELECT count(*) FROM reward_wheel_spins WHERE user_id='{owner}'") == '2'
assert scalar(f"SELECT balance||','||lifetime_earned FROM loyalty_points WHERE user_id='{owner}'") == '50,50'
assert query(claim(owner, str(uuid.uuid4()))).stdout.strip() == '{"ok": false, "reason": "no_spins"}'
print('PASS: concurrent monthly and order claims are distinct, then exhausted')
