import type { RTMClient, RTMEvents } from 'agora-rtm';
import type { AgentSignalState } from './agent-signal';
import type { BrowserSession, ServiceResponse } from '../types/service';
import { serviceRequest } from './service-client';

export function createServiceSync({
  session,
  channel,
  rtm,
  revision,
  apply,
  onError,
}: {
  session: BrowserSession;
  channel?: string;
  rtm: RTMClient | null;
  revision: () => number;
  apply: (data: ServiceResponse) => void;
  onError: () => void;
}) {
  const controller = new AbortController();
  let inFlight = false;
  let queued = false;
  let scheduled: ReturnType<typeof setTimeout> | undefined;
  let notified = -1;
  const active = () => !controller.signal.aborted && Date.now() < session.expiresAt;

  // A burst of events needs one read, plus one follow-up if a read was already in flight.
  async function refresh() {
    if (!active()) return;
    clearTimeout(scheduled);
    scheduled = undefined;
    if (inFlight) {
      queued = true;
      return;
    }
    inFlight = true;
    try {
      const data = await serviceRequest({ action: 'snapshot' }, session, controller.signal);
      if (active() && data.view.revision >= revision()) apply(data);
    } catch {
      if (active()) {
        notified = -1;
        onError();
      }
    } finally {
      inFlight = false;
      if (queued) {
        queued = false;
        void refresh();
      }
    }
  }

  function schedule() {
    if (active() && !scheduled) scheduled = setTimeout(refresh, 150);
  }

  function onMessage(event: RTMEvents.MessageEvent) {
    if (!channel || event.channelName !== channel || event.publisher !== 'auto-service') return;
    try {
      const payload = JSON.parse(
        typeof event.message === 'string' ? event.message : new TextDecoder().decode(event.message),
      );
      if (
        payload?.type !== 'service.changed' ||
        payload.id !== session.id ||
        !Number.isSafeInteger(payload.revision) ||
        payload.revision <= Math.max(revision(), notified)
      )
        return;
      notified = payload.revision;
      schedule();
    } catch {
      /* Other channel messages belong to the voice toolkit. */
    }
  }
  function onLink(event: RTMEvents.LinkStateEvent) {
    if (event.currentState === 'CONNECTED') schedule();
  }

  rtm?.addEventListener('message', onMessage);
  rtm?.addEventListener('linkState', onLink);
  return {
    refresh,
    schedule,
    activity(state: AgentSignalState) {
      if (session.voiceTools && !session.rtmUpdates && (state === 'speaking' || state === 'listening'))
        schedule();
    },
    turnFinished() {
      if (session.voiceTools) schedule();
    },
    dispose() {
      controller.abort();
      clearTimeout(scheduled);
      rtm?.removeEventListener('message', onMessage);
      rtm?.removeEventListener('linkState', onLink);
    },
  };
}
