import { pathToFileURL } from 'node:url';

// Operator only. Keep the management key outside the Next.js deployment.
/**
 * @param {Record<string, string | undefined>} [env]
 * @param {(url:string, init:RequestInit) => Promise<Response>} [read]
 */
export async function checkRedisUsage(env = process.env, read = fetch) {
  const id = env.UPSTASH_DATABASE_ID?.trim();
  const email = env.UPSTASH_EMAIL?.trim();
  const apiKey = env.UPSTASH_API_KEY?.trim();
  if (!id || !email || !apiKey) {
    throw Error('Missing UPSTASH_DATABASE_ID, UPSTASH_EMAIL or UPSTASH_API_KEY.');
  }
  const limit = Number(env.REDIS_MONTHLY_COMMAND_LIMIT?.trim() || 500000);
  if (!Number.isSafeInteger(limit) || limit <= 0) throw Error('Invalid REDIS_MONTHLY_COMMAND_LIMIT.');
  if (!/^[A-Za-z0-9_-]+$/.test(id)) throw Error('Invalid UPSTASH_DATABASE_ID.');
  const response = await read('https://api.upstash.com/v2/redis/stats/' + id, {
    method: 'GET',
    redirect: 'error',
    cache: 'no-store',
    signal: AbortSignal.timeout(10000),
    headers: { Authorization: 'Basic ' + Buffer.from(email + ':' + apiKey).toString('base64') },
  }).catch(() => null);
  if (!response?.ok)
    throw Error('Upstash stats unavailable' + (response ? ' (HTTP ' + response.status + ')' : '') + '.');
  const data = await response.json().catch(() => null);
  const used = data?.total_monthly_requests;
  if (!Number.isSafeInteger(used) || used < 0) throw Error('Missing valid monthly usage data.');
  const threshold = Math.ceil(limit * 0.8);
  return {
    status: used >= threshold ? 'warning' : 'ok',
    used,
    limit,
    threshold,
    source: 'Upstash total_monthly_requests',
  };
}

async function run() {
  try {
    const result = await checkRedisUsage();
    console.log(JSON.stringify(result));
    if (result.status === 'warning') process.exitCode = 1;
  } catch (error) {
    console.error(JSON.stringify({ status: 'unknown', error: error.message }));
    process.exitCode = 2;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) void run();
