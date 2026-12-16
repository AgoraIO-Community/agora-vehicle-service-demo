import { createHmac } from 'node:crypto';
import { isIP } from 'node:net';
import { serviceRedis } from './service-store';

const DAY = 86400;
const MINUTE = 60;
type Window = {
  scope: string;
  day: number;
  count: number;
  minute: number;
  starts: number;
  clients: Map<string, number>;
};
const runtime = globalThis as typeof globalThis & { autoServiceStarts?: Window };

function positive(name: string, fallback: number) {
  const value = Number(process.env[name]);
  return Number.isSafeInteger(value) && value > 0 ? value : fallback;
}

function clientKey(request: Request, minute: number) {
  // Only the hosting platform can supply the trusted peer. Never accept a caller's forwarded chain.
  const ip = request.headers.get('x-vercel-forwarded-for')?.trim();
  const secret = process.env.NEXT_AGORA_APP_CERTIFICATE;
  if (process.env.VERCEL !== '1' || !secret || !ip || !isIP(ip)) return '';
  return createHmac('sha256', secret)
    .update('auto-service:start:' + minute + ':' + ip)
    .digest('hex')
    .slice(0, 32);
}

// A single key keeps the decision atomic even on a sharded store. Rejections never
// add fields. Only the first admitted start of each UTC day sets the expiry.
const admit = `
  local counts = redis.call('HMGET', KEYS[1], 'day', ARGV[1], ARGV[2])
  local day = tonumber(counts[1] or '0')
  local minute = tonumber(counts[2] or '0')
  local client = tonumber(counts[3] or '0')
  if day >= tonumber(ARGV[3]) then return 1 end
  if minute >= tonumber(ARGV[4]) then return 2 end
  if ARGV[2] ~= '' and client >= tonumber(ARGV[5]) then return 3 end
  redis.call('HSET',KEYS[1], 'day',day+1, ARGV[1],minute+1, ARGV[2],client+1)
  if day == 0 then redis.call('EXPIRE',KEYS[1],ARGV[6]) end
  return 0
`;

function limited(seconds: number) {
  return Response.json(
    { error: 'Too many new sessions.' },
    {
      status: 429,
      headers: { 'Retry-After': String(seconds), 'Cache-Control': 'no-store' },
    },
  );
}

export async function limitSessionStart(request: Request, now = Date.now()) {
  const seconds = Math.floor(now / 1000);
  const day = Math.floor(seconds / DAY);
  const minute = Math.floor(seconds / MINUTE);
  const untilDay = DAY - (seconds % DAY);
  const untilMinute = MINUTE - (seconds % MINUTE);
  const daily = positive('SERVICE_STARTS_PER_DAY', 100);
  const burst = positive('SERVICE_STARTS_PER_MINUTE', 10);
  const perClient = positive('SERVICE_STARTS_PER_IP_PER_MINUTE', 3);
  const client = clientKey(request, minute);
  const scope = process.env.VERCEL_ENV || 'local';
  if (runtime.autoServiceStarts?.day !== day || runtime.autoServiceStarts.scope !== scope) {
    runtime.autoServiceStarts = { scope, day, count: 0, minute, starts: 0, clients: new Map() };
  }
  const local = runtime.autoServiceStarts;
  if (local.minute !== minute) {
    local.minute = minute;
    local.starts = 0;
    local.clients.clear();
  }
  // Shed repeated rejected requests locally instead of spending more Redis commands.
  if (local.count >= daily) return limited(untilDay);
  if (local.starts >= burst || (client && (local.clients.get(client) ?? 0) >= perClient))
    return limited(untilMinute);

  // Basic voice remains available without business tools when Vercel lacks REDIS_URL.
  const redis = process.env.REDIS_URL?.trim() ? await serviceRedis() : undefined;
  if (redis) {
    const key = 'auto-service:v1:' + scope + ':starts:' + day;
    const result = await redis.eval(admit, 1, key, 'm' + minute, client, daily, burst, perClient, untilDay);
    if (result === 1) {
      local.count = daily;
      return limited(untilDay);
    }
    if (result === 2) {
      if (local.minute === minute) local.starts = burst;
      return limited(untilMinute);
    }
    if (result === 3) {
      if (local.minute === minute && local.clients.size < burst) local.clients.set(client, perClient);
      return limited(untilMinute);
    }
    if (result !== 0) throw Error('Session limit unavailable');
  } else {
    local.count++;
    local.starts++;
    if (client) local.clients.set(client, (local.clients.get(client) ?? 0) + 1);
  }
  return null;
}
