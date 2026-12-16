import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto';
import type Redis from 'ioredis';
import type { BrowserSession, Contact, Review, ServiceView } from '../types/service';

export interface Call {
  browser: BrowserSession;
  voiceToken: string;
  channel?: string;
  view: ServiceView;
  contact?: Contact;
  operation?: { review: Review; email: string; startedAt: number };
}

const runtime = globalThis as typeof globalThis & {
  autoServiceCalls?: Map<string, Call>;
  autoServiceRedis?: Redis;
};
const local = (runtime.autoServiceCalls ??= new Map<string, Call>());

export function needsSharedStore() {
  return !!(process.env.VERCEL_ENV || process.env.VERCEL) && !process.env.REDIS_URL?.trim();
}

export async function serviceRedis() {
  const url = process.env.REDIS_URL?.trim();
  if (needsSharedStore()) throw Error('Shared service sessions require REDIS_URL');
  if (!url) return;
  if (!runtime.autoServiceRedis) {
    const { default: RedisClient } = await import('ioredis');
    if (!runtime.autoServiceRedis) {
      const client = new RedisClient(url, {
        maxRetriesPerRequest: 0,
        autoResendUnfulfilledCommands: false,
        connectTimeout: 3000,
        commandTimeout: 4000,
        retryStrategy: () => null,
      });
      // Do not log raw client errors, which can contain connection details.
      client.on('error', () => {});
      client.on('end', () => {
        if (runtime.autoServiceRedis === client) delete runtime.autoServiceRedis;
      });
      runtime.autoServiceRedis = client;
    }
  }
  return runtime.autoServiceRedis;
}

function key(id: string) {
  return 'auto-service:v1:' + (process.env.VERCEL_ENV || 'local') + ':' + id;
}

// Protect the short-lived contact and bearer tokens on a shared Redis instance.
function encryptionKey(id: string) {
  const secret = process.env.NEXT_AGORA_APP_CERTIFICATE;
  if (!secret) throw Error('Missing service session secret');
  return createHmac('sha256', secret).update(key(id)).digest();
}

function seal(call: Call) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(call.browser.id), iv);
  const bytes = Buffer.concat([iv, cipher.update(JSON.stringify(call)), cipher.final(), cipher.getAuthTag()]);
  return call.view.revision + '.' + bytes.toString('base64');
}

function open(id: string, raw: string): Call {
  const [revision, payload] = raw.split('.');
  const bytes = Buffer.from(payload, 'base64');
  const cipher = createDecipheriv('aes-256-gcm', encryptionKey(id), bytes.subarray(0, 12));
  cipher.setAuthTag(bytes.subarray(-16));
  const call: Call = JSON.parse(
    Buffer.concat([cipher.update(bytes.subarray(12, -16)), cipher.final()]).toString(),
  );
  if (call.browser.id !== id || String(call.view.revision) !== revision) throw Error('Invalid session');
  return call;
}

export async function insertCall(call: Call) {
  const redis = await serviceRedis();
  const { id, expiresAt } = call.browser;
  if (redis) {
    const ok = await redis.set(key(id), seal(call), 'PX', expiresAt - Date.now(), 'NX');
    if (!ok) throw Error('Session already exists');
    return;
  }
  if (local.size >= 500) throw Error('Busy');
  local.set(id, structuredClone(call));
  setTimeout(() => local.delete(id), expiresAt - Date.now()).unref();
}

export async function loadCall(id: string) {
  const redis = await serviceRedis();
  if (!redis) return structuredClone(local.get(id));
  const value = await redis.get(key(id));
  return value ? open(id, value) : undefined;
}

// Compare and replace in one Redis command. Never recreate an expired/deleted session
// or extend its original lifetime, even when the calendar finishes late.
const replace = `
  local value = redis.call('GET',KEYS[1])
  if not value or string.sub(value,1,string.len(ARGV[1])) ~= ARGV[1] then return 0 end
  redis.call('SET',KEYS[1],ARGV[2],'KEEPTTL')
  return 1
`;

export async function replaceCall(next: Call) {
  const redis = await serviceRedis();
  const { id, expiresAt } = next.browser;
  if (expiresAt <= Date.now()) return false;
  const previous = next.view.revision - 1;
  if (redis) return (await redis.eval(replace, 1, key(id), previous + '.', seal(next))) === 1;
  if (local.get(id)?.view.revision !== previous) return false;
  local.set(id, structuredClone(next));
  return true;
}

export async function deleteCall(id: string) {
  const redis = await serviceRedis();
  if (redis) await redis.del(key(id));
  else local.delete(id);
}
