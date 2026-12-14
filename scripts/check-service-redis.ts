// Two Node processes, one private Redis socket. No credentials, network port or on-disk Redis data.
import assert from 'node:assert/strict';
import { fork, spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import Redis from 'ioredis';
import { POST } from '../app/api/service/route';
import { createCall, findCall } from '../lib/service-session';
import { mockService } from './mock-service';
import type { ServiceView } from '../types/service';

const traffic = mockService();
type Input = { token: string; body: Record<string, unknown> };
async function request({ token, body }: Input) {
  const response = await POST(
    new Request('http://localhost/api/service', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  );
  const data = await response.json();
  return { code: response.status, view: (data.view ?? data) as ServiceView, writes: traffic.writes.length };
}

function configure(socket: string) {
  process.env.REDIS_URL = socket;
  process.env.VERCEL_ENV = 'preview';
  process.env.SERVICE_STARTS_PER_DAY = '4';
  process.env.SERVICE_STARTS_PER_MINUTE = '8';
}

async function main() {
  mkdirSync('.cache', { recursive: true });
  const dir = mkdtempSync(resolve('.cache/rs-'));
  const socket = dir + '/db';
  const server = spawn(
    'redis-server',
    [
      '--dir',
      dir,
      '--port',
      '0',
      '--save',
      '',
      '--appendonly',
      'no',
      '--unixsocket',
      socket,
      '--unixsocketperm',
      '700',
    ],
    { stdio: 'ignore' },
  );
  let startError: Error | undefined;
  server.on('error', (err) => {
    startError = err;
  });
  let redis: Redis | undefined;
  let worker: ReturnType<typeof fork> | undefined;
  try {
    for (let i = 0; i < 100 && !existsSync(socket) && !startError && server.exitCode === null; i++)
      await delay(30);
    if (startError) throw startError;
    assert.ok(existsSync(socket), 'Isolated Redis did not start');
    configure(socket);
    redis = new Redis(socket, { maxRetriesPerRequest: 0 });
    assert.equal(await redis.ping(), 'PONG');
    worker = fork(resolve('scripts/check-service-redis.ts'), [socket], {
      execArgv: ['--import', 'tsx'],
      env: { NODE_ENV: 'test', PATH: process.env.PATH, TSX_DISABLE_CACHE: '1' },
      serialization: 'json',
    });
    async function peer(token: string, body: Input['body']) {
      const response = once(worker!, 'message', { signal: AbortSignal.timeout(7000) });
      worker!.send({ token, body });
      const [result] = await response;
      return result as Awaited<ReturnType<typeof request>>;
    }
    const call = await createCall('shared-test', true);
    const { token, id } = call.browser;
    const key = 'auto-service:v1:preview:' + id;
    const ttl = await redis.pttl(key);
    assert.ok(ttl > 0 && ttl <= 600000);
    const snap = { action: 'snapshot' };
    assert.equal((await peer(token, snap)).code, 200);
    assert.equal((await peer(call.voiceToken, { action: 'list_service_options' })).code, 200);
    assert.equal((await peer(id + '.' + id, snap)).code, 401);
    process.env.VERCEL_ENV = 'production';
    assert.equal(await findCall(token), undefined);
    process.env.VERCEL_ENV = 'preview';
    process.env.SERVICE_STARTS_PER_DAY = '4';
    process.env.SERVICE_STARTS_PER_MINUTE = '8';
    console.log(
      'PASS A to B browser snapshot and voice catalog HTTP 200, forged token 401, isolated environment keys',
    );
    const voice = (body: Input['body']) => request({ token: call.voiceToken, body });
    await voice({
      action: 'search_vehicle_guidance',
      year: '2023',
      make: 'Mazda',
      model: 'CX-5',
      symptom: 'Rattle over bumps',
    });
    const slots = (await voice({ action: 'find_service_slots', service: 'maintenance', date: '' })).view
      .slots!;
    const select = (index: number) => ({
      action: 'prepare_service_booking',
      slotId: slots[index].id,
      name: 'Test Driver',
      email: 'test@example.test',
    });
    const a = (await peer(call.voiceToken, select(0))).view.review!;
    const current = (await voice(select(1))).view;
    const confirm = (reviewId: string) => ({
      action: 'confirm_service_booking',
      reviewId,
      decision: 'confirm',
    });
    const old = await peer(call.voiceToken, confirm(a.id));
    assert.equal(old.view.review?.id, current.review!.id);
    assert.equal(old.writes, 0);
    const raw = await redis.get(key);
    assert.ok(raw && !raw.includes(token) && !raw.includes('test@example.test') && !raw.includes('Rattle'));
    const decision = confirm(current.review!.id);
    const [, b] = await Promise.all([
      voice(decision),
      peer(token, { ...decision, revision: current.revision }),
    ]);
    const replay = await peer(call.voiceToken, decision);
    assert.equal(replay.view.status, 'booked');
    assert.equal(replay.view.selected?.id, slots[1].id);
    assert.equal(traffic.writes.length + b.writes, 1);
    assert.equal(traffic.writes.length + replay.writes, 1);
    assert.ok((await redis.pttl(key)) < ttl);
    console.log(
      'PASS cross-process correction, simultaneous voice/click and replay, one mock POST, encrypted state with fixed expiry',
    );
    await peer(token, { action: 'end' });
    assert.equal((await voice(snap)).code, 401);
    assert.equal(await redis.exists(key), 0);

    const lost = await createCall('lost-response', true);
    const run = (body: Input['body']) => request({ token: lost.voiceToken, body });
    await run({
      action: 'search_vehicle_guidance',
      year: '2023',
      make: 'Mazda',
      model: 'CX-5',
      symptom: 'Rattle',
    });
    const offered = (await run({ action: 'find_service_slots', service: 'inspection', date: '' })).view
      .slots!;
    const review = (await run({ ...select(0), slotId: offered[0].id })).view.review!;
    traffic.outcome = 'timeout';
    const before = traffic.writes.length;
    assert.equal((await run(confirm(review.id))).view.status, 'outcome_unknown');
    // The test workers share one simulated provider receipt via IPC, independently of session storage.
    worker.send({ receipt: traffic.saved.at(-1) });
    const check = await peer(lost.voiceToken, { action: 'list_service_options' });
    assert.equal(check.view.status, 'booked');
    assert.equal(check.writes, replay.writes);
    assert.equal((await run(confirm(review.id))).view.status, 'booked');
    assert.equal(traffic.writes.length, before + 1);
    await redis.pexpire('auto-service:v1:preview:' + lost.browser.id, 20);
    await delay(60);
    assert.equal((await peer(lost.browser.token, snap)).code, 401);
    console.log(
      'PASS mock POST response lost in A, recovered via GET in B, replay blocked, expired session 401',
    );

    const start = { token: '', body: { action: 'start' } };
    const parallel = await Promise.all([
      peer('', start.body),
      request(start),
      request(start),
      request(start),
      request(start),
      request(start),
    ]);
    assert.equal(parallel.filter((r) => r.code === 200).length, 4);
    assert.equal(parallel.filter((r) => r.code === 429).length, 2);
    assert.equal((await peer('', start.body)).code, 429);
    const dayKey = 'auto-service:v1:preview:starts:' + Math.floor(Date.now() / 86400000);
    assert.equal(await redis.hget(dayKey, 'day'), '4');
    assert.ok((await redis.ttl(dayKey)) > 0);
    console.log(
      'PASS shared session creation limit, two processes, four admitted, excess rejected, counter expires',
    );
    process.env.VERCEL_ENV = 'production';
    delete process.env.REDIS_URL;
    assert.equal((await request(start)).code, 503);
    configure(socket);
    redis.disconnect();
    server.kill('SIGTERM');
    await once(server, 'exit');
    assert.equal((await request(start)).code, 503);
    assert.equal((await peer(token, snap)).code, 503);
    console.log('PASS missing or unreachable shared store fails closed without falling back to local memory');
  } finally {
    worker?.kill();
    redis?.disconnect();
    if (server.pid && server.exitCode === null && !server.signalCode) {
      server.kill('SIGTERM');
      await once(server, 'exit');
    }
    rmSync(dir, { recursive: true, force: true });
  }
}

if (process.send) {
  configure(process.argv[2]);
  process.on('message', async (input: Input | { receipt: (typeof traffic.saved)[number] }) => {
    if ('receipt' in input) traffic.saved.push(input.receipt);
    else process.send!(await request(input));
  });
} else {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
