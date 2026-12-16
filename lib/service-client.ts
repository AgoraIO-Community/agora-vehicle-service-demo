import type { RTMEngine } from 'agora-agent-client-toolkit';
import type { BrowserSession, ServiceResponse } from '../types/service';

export class StartLimited extends Error {
  constructor(response: Response) {
    const seconds = Number(response.headers.get('retry-after'));
    const minutes = Number.isInteger(seconds) && seconds > 0 ? Math.ceil(seconds / 60) : 1;
    const delay =
      minutes < 60
        ? minutes + ' minute' + (minutes === 1 ? '' : 's')
        : Math.ceil(minutes / 60) + ' hour' + (minutes === 60 ? '' : 's');
    super('Too many new sessions. Try again in ' + delay + '.');
  }
}

export async function serviceRequest(
  body: Record<string, unknown>,
  session?: BrowserSession,
  signal?: AbortSignal,
): Promise<ServiceResponse> {
  const timeout = AbortSignal.timeout(12000);
  const response = await fetch('/api/service', {
    method: 'POST',
    body: JSON.stringify(body),
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    headers: {
      'Content-Type': 'application/json',
      ...(session && { Authorization: 'Bearer ' + session.token }),
    },
  });
  if (response.status === 429) throw new StartLimited(response);
  if (!response.ok)
    throw Error(response.status === 401 ? 'Session expired. Please start again.' : 'Service unavailable.');
  return response.json();
}

export async function sendCommittedSelection(
  target: { agentUid: string | undefined; channel?: string; rtm: RTMEngine | null },
  message: string,
  current: () => boolean,
) {
  const { AgoraVoiceAI, ChatMessageType, ChatMessagePriority } = await import('agora-agent-client-toolkit');
  if (!current()) return;
  // The toolkit singleton may have switched calls while the click or import was pending.
  const ai = AgoraVoiceAI.getInstance();
  const { channel, rtmEngine } = ai.getCfg();
  if (!target.agentUid || !channel || channel !== target.channel || !rtmEngine || rtmEngine !== target.rtm) {
    throw new Error('Voice session unavailable or changed');
  }
  await ai.sendText(target.agentUid, {
    messageType: ChatMessageType.TEXT,
    priority: ChatMessagePriority.APPEND,
    responseInterruptable: true,
    text: message,
  });
}
