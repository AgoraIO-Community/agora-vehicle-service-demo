import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { POST as startAgent } from '../app/api/invite-agent/route';
import { POST as service } from '../app/api/service/route';
import { limitSessionStart } from '../lib/session-limits';
import { StartLimited } from '../lib/service-client';
import { checkRedisUsage } from './redis-usage.mjs';
import { mockService } from './mock-service';

async function main() {
  const traffic = mockService();
  Object.assign(process.env, {
    VERCEL: '1',
    SERVICE_STARTS_PER_MINUTE: '3',
    SERVICE_STARTS_PER_DAY: '4',
    SERVICE_STARTS_PER_IP_PER_MINUTE: '2',
  });
  const input = (ip: string) =>
    new Request('http://localhost/', { headers: { 'x-vercel-forwarded-for': ip } });
  const a = input('192.0.2.2'),
    b = input('192.0.2.3');
  const now = Date.UTC(2026, 10, 5, 18, 56, 11);
  assert.equal(await limitSessionStart(a, now), null);
  assert.equal(await limitSessionStart(a, now), null);
  const blocked = await limitSessionStart(a, now);
  assert.equal(blocked?.status, 429);
  assert.equal(blocked.headers.get('retry-after'), '49');
  assert.match(new StartLimited(blocked).message, /in 1 minute\./);
  assert.equal(await limitSessionStart(b, now), null);
  assert.equal((await limitSessionStart(b, now))?.status, 429);
  assert.equal(await limitSessionStart(a, now + 60000), null);
  assert.equal(
    (await limitSessionStart(b, now + 60000))?.headers.get('retry-after'),
    String(5 * 3600 + 2 * 60 + 49),
  );
  assert.equal(await limitSessionStart(a, now + 86400000), null);
  delete process.env.VERCEL;
  process.env.SERVICE_STARTS_PER_MINUTE = '2';
  const submit = (body: object, token = '') =>
    service(
      new Request('http://localhost/api/service', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify(body),
      }),
    );
  const starts = await Promise.all(Array.from({ length: 8 }, () => submit({ action: 'start' })));
  assert.equal(starts.filter((r) => r.status === 200).length, 2);
  assert.equal(starts.filter((r) => r.status === 429).length, 6);
  const token = (await starts.find((r) => r.status === 200)!.json()).session.token;
  const voice = await startAgent(
    new NextRequest('http://localhost/api/invite-agent', {
      method: 'POST',
      body: JSON.stringify({ channel_name: 'limited', requester_id: '1122' }),
    }),
  );
  assert.equal(voice.status, 429);
  assert.ok(Number(voice.headers.get('retry-after')) > 0);
  assert.deepEqual(traffic.unexpected, []);
  for (const action of ['snapshot', 'end']) assert.equal((await submit({ action }, token)).status, 200);
  console.log(
    'PASS shared voice and click limits, concurrency, IP isolation, UTC window resets, retry hints and existing session access',
  );

  const env = {
    UPSTASH_EMAIL: 'offline@example.test',
    UPSTASH_API_KEY: 'offline',
    UPSTASH_DATABASE_ID: 'test',
  };
  const fixture = (value: unknown) => async (url: string, options: RequestInit) => {
    assert.equal(url, 'https://api.upstash.com/v2/redis/stats/test');
    assert.equal(options.method, 'GET');
    assert.equal(options.redirect, 'error');
    return Response.json({ total_monthly_requests: value });
  };
  for (const [used, status] of [
    [0, 'ok'],
    [399999, 'ok'],
    [400000, 'warning'],
    [500001, 'warning'],
  ] as const) {
    const result = await checkRedisUsage(env, fixture(used));
    assert.equal(result.status, status);
    assert.equal(result.threshold, 400000);
    assert.equal(JSON.stringify(result).includes('offline'), false);
  }
  for (const value of [undefined, null, -1, '400000'])
    await assert.rejects(checkRedisUsage(env, fixture(value)), /monthly usage/);
  await assert.rejects(checkRedisUsage({}, fixture(0)), /Missing/);
  await assert.rejects(
    checkRedisUsage(env, async () => new Response(null, { status: 403 })),
    /403/,
  );
  console.log(
    'PASS simulated shared usage at 399999, 400000 and over quota, unknown on missing data or authentication failure',
  );
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
