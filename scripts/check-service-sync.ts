import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';
import type { RTMClient } from 'agora-rtm';
import type { BrowserSession } from '../types/service';
import { createServiceSync } from '../lib/service-sync';

export async function checkSync(session: BrowserSession, events: string[]) {
  const original = globalThis.fetch;
  const bus = new EventEmitter();
  const rtm = {
    addEventListener: bus.on.bind(bus),
    removeEventListener: bus.off.bind(bus),
  } as unknown as RTMClient;
  const reads: string[] = [];
  let revision = -1;
  let next = 0;
  let release: (() => void) | undefined;
  const connect = (current: BrowserSession) =>
    createServiceSync({
      session: current,
      channel: 'demo',
      rtm,
      revision: () => revision,
      apply: (data) => {
        revision = data.view.revision;
      },
      onError: () => assert.fail('Unexpected snapshot error'),
    });
  const emit = (message: string | Uint8Array, publisher = 'auto-service', channelName = 'demo') =>
    bus.emit('message', { message, publisher, channelName });
  globalThis.fetch = async (_, init) => {
    reads.push(JSON.parse(String(init?.body)).action);
    const n = next++;
    if (n === 3)
      await new Promise<void>((resolve) => {
        release = resolve;
      });
    return Response.json({ view: { revision: n } });
  };
  const sync = connect(session);
  try {
    assert.equal(session.rtmUpdates, true);
    await sync.refresh();
    sync.activity('speaking');
    emit(events[0], 'unknown');
    emit(events[0], 'auto-service', 'another-channel');
    emit(JSON.stringify({ ...JSON.parse(events[0]), id: 'another-session' }));
    await wait(200);
    assert.equal(reads.length, 1);
    for (const message of events) emit(new TextEncoder().encode(message));
    await wait(200);
    assert.equal(reads.length, 2, 'collapse RTM bursts');
    emit(events.at(-1)!);
    await wait(200);
    assert.equal(reads.length, 2, 'ignore replayed revisions');
    bus.emit('linkState', { currentState: 'CONNECTED' });
    sync.turnFinished();
    await wait(200);
    assert.equal(reads.length, 3);
    const pending = sync.refresh();
    await sync.refresh();
    await sync.refresh();
    revision = 10;
    release!();
    await pending;
    await wait(20);
    assert.equal(reads.length, 5);
    assert.equal(revision, 10, 'never overwrite a newer click response');
    sync.dispose();
    assert.equal(bus.listenerCount('message'), 0);
    assert.equal(bus.listenerCount('linkState'), 0);
    const fallback = connect({ ...session, rtmUpdates: false });
    fallback.activity('thinking');
    await wait(200);
    assert.equal(reads.length, 5);
    fallback.activity('speaking');
    await wait(200);
    fallback.activity('listening');
    await wait(200);
    fallback.turnFinished();
    await wait(200);
    assert.equal(reads.length, 8);
    fallback.turnFinished();
    fallback.dispose();
    await wait(200);
    assert.deepEqual(reads, Array(8).fill('snapshot'));
    console.log(
      'PASS RTM identity, coalescing, reconnect, speech transitions, turn completion, stale responses and teardown',
    );
  } finally {
    sync.dispose();
    globalThis.fetch = original;
  }
}
