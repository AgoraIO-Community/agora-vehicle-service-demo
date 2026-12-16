import { limitSessionStart } from '@/lib/session-limits';
import {
  SessionExpired,
  applyAction,
  closeCall,
  createCall,
  findCall,
  serviceSnapshot,
} from '@/lib/service-session';
import { notifyServiceChange } from '@/lib/service-events';

function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(request: Request) {
  try {
    return await dispatch(request);
  } catch (error) {
    if (error instanceof SessionExpired) return json({ error: 'Service session expired' }, 401);
    // A lost Redis response may follow a successful calendar submission.
    return json(
      { error: 'Service state unavailable. Check the original request before submitting again.' },
      503,
    );
  }
}

async function dispatch(request: Request) {
  if (!request.headers.get('content-type')?.startsWith('application/json'))
    return json({ error: 'JSON required' }, 415);
  const raw = await request.text();
  if (raw.length > 4096) return json({ error: 'Request too large' }, 413);
  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    return json({ error: 'Invalid JSON' }, 400);
  }
  if (!body || typeof body.action !== 'string') return json({ error: 'Invalid action' }, 400);
  if (body.action === 'start') {
    try {
      const blocked = await limitSessionStart(request);
      if (blocked) return blocked;
      const call = await createCall();
      return json({ session: call.browser, view: call.view });
    } catch {
      return json({ error: 'Service busy' }, 503);
    }
  }
  const token = request.headers.get('authorization')?.match(/^Bearer (.+)$/)?.[1] ?? '';
  const call = await findCall(token);
  if (!call) return json({ error: 'Service session expired' }, 401);
  const voice = token === call.voiceToken;
  if (!voice && body.action === 'end') {
    await closeCall(call);
    return json({ ended: true });
  }
  if (!voice && body.action !== 'snapshot' && !Number.isInteger(body.revision)) {
    return json({ error: 'Missing revision' }, 400);
  }
  const message = await applyAction(call, body);
  if (voice && call.channel) {
    const uiNotified = await notifyServiceChange(call.channel, call.browser.id, call.view.revision);
    return json({ ...serviceSnapshot(call, true, message), uiNotified });
  }
  return json(serviceSnapshot(call, voice, message));
}
