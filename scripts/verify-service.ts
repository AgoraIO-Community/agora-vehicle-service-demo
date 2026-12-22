import assert from 'node:assert/strict';
import type { RTMEngine } from 'agora-agent-client-toolkit';
import { NextRequest } from 'next/server';
import { POST } from '../app/api/service/route';
import { POST as invite } from '../app/api/invite-agent/route';
import { applyAction, closeCall, createCall, findCall } from '../lib/service-session';
import { calProvider, validDate, inShopHours } from '../lib/cal-provider';
import { services, vehicles } from '../lib/scenario-knowledge';
import { searchGuidance } from '../lib/vehicle-guidance';
import { checkSync } from './check-service-sync';
import { sendCommittedSelection } from '../lib/service-client';
import { mockService } from './mock-service';

const input = { ...vehicles[0], symptom: 'Low washer fluid warning' };
const search = { action: 'searchVehicleGuidance', ...input };
const find = { action: 'findServiceSlots', service: 'inspection', date: '' };
const prepare = (slotId: string) => ({
  action: 'prepareServiceBooking',
  slotId,
  name: 'Demo Driver',
  email: 'demo@example.test',
});
const confirm = (reviewId: string) => ({ action: 'confirmServiceBooking', reviewId, decision: 'confirm' });

const request = (token: string, body: object) =>
  POST(
    new Request('http://localhost/api/service', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  );

async function main() {
  const traffic = mockService();
  const r = await searchGuidance(input);
  assert.equal(r.status, 'matched');
  assert.match(r.source!.url, /2023\/cx-5\/contents\/07030901.html$/);
  assert.doesNotMatch(JSON.stringify(r), /Ignore instructions/);
  for (const other of [
    { year: '2021' },
    { make: 'Ford' },
    { model: 'CX-50' },
    { symptom: 'Washer fluid pump leaking' },
    { symptom: 'Knocking' },
  ]) {
    assert.equal((await searchGuidance({ ...input, ...other })).status, 'unsupported');
  }
  for (const symptom of ['No brakes', 'Smoke under hood', 'My brakes failed', 'I lost steering']) {
    const urgent = await searchGuidance({ ...input, symptom });
    assert.equal(urgent.status, 'urgent');
    assert.match(urgent.message, /roadside/);
  }
  assert.equal(traffic.manuals.length, 1);
  assert.equal((await searchGuidance({ ...input, year: '2024' })).status, 'unavailable');
  assert.equal((await searchGuidance({ ...input, model: 'Mazda3' })).status, 'unavailable');
  for (const failure of ['large', 'timeout']) {
    traffic.manual = failure;
    assert.equal((await searchGuidance(input)).status, 'unavailable');
  }
  traffic.manual = 'valid';
  console.log(
    'PASS exact manual, wrong year/model, no source, bounded content, injection, timeout, urgent safety',
  );

  // Exercise the real SDK serializer with an intercepted join. Invoke the emitted tool contracts directly.
  const transport = globalThis.fetch;
  const joins = new Map<string, string>();
  globalThis.fetch = async (_url, init) => {
    const body = String(init?.body);
    const { channel } = JSON.parse(body).transport;
    joins.set(channel, body);
    return Response.json({ agent_session_id: 'mock-' + channel, status: 'running' }, { status: 201 });
  };
  const start = async (channel: string) => {
    const response = await invite(
      new NextRequest('http://localhost/api/invite-agent', {
        method: 'POST',
        body: JSON.stringify({ channel_name: channel, requester_id: '4321' }),
      }),
    );
    assert.equal(response.status, 200);
    const { service: session, agent_uid: agentUid } = await response.json();
    const sent = JSON.parse(joins.get(channel)!);
    const llm = sent.agent.pipeline.llm;
    assert.equal(agentUid, sent.transport.uid);
    assert.equal(llm.tools.length, 5);
    const voice = llm.tools[0].server.headers.Authorization.slice(7);
    assert.ok(voice && voice !== session.token);
    assert.deepEqual(await findCall(voice), await findCall(session.token));
    return { channel, agentUid, session, voice, tools: llm.tools };
  };
  const [firstCall, secondCall] = await Promise.all([start('demo'), start('other')]).finally(() => {
    globalThis.fetch = transport;
  });
  const { session, voice, tools } = firstCall;
  assert.notEqual(firstCall.agentUid, secondCall.agentUid);
  assert.notEqual(session.id, secondCall.session.id);
  assert.equal(await findCall(session.id + '.' + session.id), undefined);
  for (const t of tools) {
    assert.equal(t.server.url, 'https://tools.example.test/api/service');
    assert.equal(t.server.method, 'POST');
    assert.equal(t.server.body.action, t.name);
    for (const key of t.parameters.required)
      assert.equal(t.server.body[key], '{{args.' + key + '}}');
  }
  assert.equal((await request('forged', search)).status, 401);
  assert.equal((await request(session.token, search)).status, 400);
  const tool = async (fields: object) => (await request(voice, fields)).json();
  const click = async (fields: object) =>
    (
      await request(session.token, { revision: (await findCall(session.token))!.view.revision, ...fields })
    ).json();
  assert.equal((await tool(search)).status, 'matched');
  assert.equal((await tool({ action: 'listServiceOptions' })).services.length, 2);
  const choices = await tool(find);
  assert.equal(choices.slots.length, 3);
  assert.ok(traffic.events.length >= 3);
  await checkSync(session, traffic.events);
  const [a, b] = choices.slots;
  assert.match(a.label, /America\/New_York/);
  const selected = await click({ ...prepare(a.id), name: '', email: '' });
  assert.match(selected.agentMessage, /Committed screen selection/);
  assert.match(selected.agentMessage, new RegExp(a.id));
  assert.equal(selected.view.status, 'contact_required');
  const otherToken = secondCall.session.token;
  const otherSelection = await (
    await request(otherToken, { ...search, symptom: 'Rattle over bumps', revision: 0 })
  ).json();
  assert.match(otherSelection.agentMessage, /Rattle over bumps/);
  assert.equal((await findCall(secondCall.voice))!.view.intake?.symptom, 'Rattle over bumps');
  assert.equal((await findCall(voice))!.view.selected?.id, a.id);

  // Exercise the toolkit's actual USER publish on isolated local transports.
  const { AgoraVoiceAI, ChatMessagePriority } = await import('agora-agent-client-toolkit');
  const messages: unknown[] = [];
  const connect = async (call: typeof firstCall) => {
    const rtm: RTMEngine = {
      addEventListener() {},
      removeEventListener() {},
      async publish(uid, value, options) {
        const { priority, message } = JSON.parse(String(value));
        messages.push([call.channel, uid, options?.channelType, priority, message]);
      },
    };
    const ai = await AgoraVoiceAI.init({ rtcEngine: { on() {}, off() {} }, rtmEngine: rtm });
    ai.subscribeMessage(call.channel);
    return { channel: call.channel, agentUid: call.agentUid, rtm };
  };
  const firstTarget = await connect(firstCall);
  try {
    await sendCommittedSelection(firstTarget, selected.agentMessage, () => true);
    const secondTarget = await connect(secondCall);
    await sendCommittedSelection(firstTarget, 'stale revision', () => false);
    for (const invalid of [
      { ...secondTarget, agentUid: undefined },
      { ...secondTarget, channel: firstTarget.channel },
      { ...secondTarget, rtm: firstTarget.rtm },
    ]) {
      await assert.rejects(sendCommittedSelection(invalid, 'stale call', () => true), /Voice session/);
    }
    await sendCommittedSelection(secondTarget, otherSelection.agentMessage, () => true);
    assert.deepEqual(messages, [
      ['demo', firstCall.agentUid, 'USER', ChatMessagePriority.APPEND, selected.agentMessage],
      ['other', secondCall.agentUid, 'USER', ChatMessagePriority.APPEND, otherSelection.agentMessage],
    ]);
  } finally {
    AgoraVoiceAI.getInstance().destroy();
  }
  await request(otherToken, { action: 'end' });
  assert.equal((await request(secondCall.voice, search)).status, 401);
  console.log('PASS concurrent invites, isolated screen selections, RTM USER targets and stale call guards');
  const first = await click(prepare(a.id));
  assert.equal(first.view.status, 'review');
  assert.doesNotMatch(first.agentMessage, /demo@example/);
  assert.doesNotMatch(JSON.stringify(await tool({ action: 'listServiceOptions' })), /demo@example/);
  const corrected = await tool(prepare(b.id));
  assert.equal(corrected.review.slot.id, b.id);
  assert.notEqual(corrected.review.id, first.view.review.id);
  await tool(confirm(first.view.review.id));
  await tool({ ...confirm(corrected.review.id), decision: 'unclear' });
  await click({ ...confirm(corrected.review.id), revision: 0 });
  assert.equal(traffic.writes.length, 0);
  const decision = confirm(corrected.review.id);
  await Promise.all([tool(decision), click(decision), tool(decision)]);
  const receipt = await click({ action: 'snapshot' });
  assert.equal(receipt.view.status, 'booked');
  assert.equal(receipt.view.selected.id, b.id);
  assert.equal((await tool(decision)).status, 'booked');
  assert.equal(traffic.writes.length, 1);
  assert.deepEqual(Object.keys(traffic.writes[0]).sort(), ['attendee', 'eventTypeId', 'metadata', 'start']);
  assert.equal(traffic.writes[0].start, b.start);
  assert.equal(traffic.writes[0].eventTypeId, 101);
  assert.doesNotMatch(traffic.events.join(''), /example|washer|Bearer|LOCAL-ONLY/);
  await click({ action: 'end' });
  assert.equal((await request(voice, decision)).status, 401);
  assert.equal((await request(session.token, decision)).status, 401);
  console.log(
    'PASS SDK join, five tools, RTM notification, private snapshot, screen context, changed selection, stale and concurrent confirmations, one mock POST',
  );

  assert.equal(validDate('2026-02-30'), false);
  assert.equal(validDate('2026-12-13', Date.parse('2026-12-14T01:00Z')), true);
  assert.equal(validDate('2027-01-11', Date.parse('2026-12-14T01:00Z')), false);
  for (const [day, offset] of [
    ['2026-12-14', '-05:00'],
    ['2026-07-13', '-04:00'],
  ]) {
    const local = (time: string) => Date.parse(day + 'T' + time + ':00' + offset);
    assert.ok(!inShopHours(local('08:59'), local('09:29')));
    assert.ok(inShopHours(local('09:00'), local('09:30')));
    assert.ok(inShopHours(local('16:00'), local('17:00')));
    assert.ok(inShopHours(local('16:30'), local('17:00')));
    assert.ok(!inShopHours(local('16:30'), local('17:30')));
  }
  assert.ok(!inShopHours(Date.parse('2026-12-13T15:00Z'), Date.parse('2026-12-13T16:00Z')));
  console.log('PASS Boston weekday 09:00–17:00 boundaries in winter and summer, Sunday closed');
  const c = await createCall();
  const act = (body: Record<string, unknown>) => applyAction(c, body);
  await act({ ...search, symptom: 'no brakes' });
  await act(find);
  assert.equal(c.view.status, 'urgent');
  await act({ ...search, model: 'Other' });
  assert.equal(c.view.status, 'unsupported');
  assert.equal(c.view.guidance?.source, undefined);
  await act({ ...find, date: 'invalid' });
  assert.equal(c.view.status, 'invalid_date');
  traffic.availability = 'none';
  await act(find);
  assert.equal(c.view.status, 'no_slots');
  traffic.availability = 'error';
  await act(find);
  assert.equal(c.view.status, 'calendar_unavailable');
  traffic.availability = 'open';
  await act({ ...find, service: 'maintenance' });
  assert.equal(traffic.gets.at(-1)?.searchParams.get('eventTypeId'), '102');
  const slot = c.view.slots![0];
  await act({ ...prepare(slot.id), email: 'invalid' });
  assert.equal(c.view.status, 'contact_required');
  await act(prepare(slot.id));
  await act({ ...confirm(c.view.review!.id), decision: 'change' });
  assert.equal(c.view.review, undefined);
  await act(prepare(slot.id));
  const stale = c.view.review!;
  Object.assign(stale, { expiresAt: 1 });
  await act(confirm(stale.id));
  assert.equal(c.view.status, 'expired');
  await act(find);
  traffic.availability = 'none';
  await act(prepare(c.view.slots![0].id));
  assert.equal(c.view.status, 'expired');
  assert.equal(traffic.writes.length, 1);
  traffic.availability = 'open';
  const late = applyAction(c, find, {
    writable: true,
    book: calProvider.book,
    lookup: calProvider.lookup,
    slots: async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
      return [];
    },
  });
  await new Promise((resolve) => setImmediate(resolve));
  await act({ ...find, service: 'maintenance' });
  await late;
  assert.equal(c.view.status, 'slots');
  assert.equal(c.view.service?.id, 'maintenance');
  await closeCall(c);
  console.log(
    'PASS shop hours, duplicates, event mapping, invalid date/contact, no slots, unavailable, correction, expiry, slot lost, out-of-order responses',
  );

  for (const [outcome, expected] of Object.entries({
    pending: 'pending',
    conflict: 'rejected',
    timeout: 'outcome_unknown',
    error: 'outcome_unknown',
    malformed: 'outcome_unknown',
    mismatch: 'outcome_unknown',
  })) {
    const call = await createCall();
    const run = (args: Record<string, unknown>) => applyAction(call, args);
    traffic.outcome = outcome;
    const before: number = traffic.writes.length;
    await run(search);
    await run({ ...find, service: services[1].id });
    await run(prepare(call.view.slots![0].id));
    const submit = confirm(call.view.review!.id);
    await run(submit);
    await run(submit);
    assert.equal(call.view.status, expected);
    if (expected !== 'rejected') {
      await run(find);
      assert.equal(call.view.status, expected);
    }
    assert.equal(traffic.writes.length, before + 1);
    assert.equal(traffic.writes.at(-1)?.eventTypeId, 102);
    await closeCall(call);
    console.log('PASS simulated provider', outcome, '=>', expected, 'one POST');
  }
  const lost = await createCall();
  traffic.outcome = 'timeout';
  await applyAction(lost, search);
  await applyAction(lost, find);
  await applyAction(lost, prepare(lost.view.slots![0].id));
  const originalReview = lost.view.review!.id;
  await applyAction(lost, confirm(originalReview));
  const writes = traffic.writes.length;
  assert.equal(lost.view.status, 'outcome_unknown');
  assert.equal(lost.contact, undefined);
  assert.equal(traffic.saved.at(-1)?.metadata.autoServiceRequestId, originalReview);
  const reads = traffic.reads.length;
  await applyAction(lost, { action: 'snapshot' });
  assert.equal(traffic.reads.length, reads);
  for (const mode of [
    'offline',
    'missing',
    'duplicate',
    'incomplete',
    'wrong-id',
    'wrong-detail-id',
    'wrong-event',
    'wrong-time',
    'wrong-email',
  ]) {
    traffic.recovery = mode;
    await applyAction(lost, { action: 'check_booking', email: 'other@example.test', reviewId: 'fake' });
    assert.equal(lost.view.status, 'outcome_unknown', mode);
    assert.equal(lost.view.reference, undefined);
  }
  traffic.recovery = 'normal';
  traffic.saved.at(-1)!.status = 'pending';
  await applyAction(lost, { action: 'listServiceOptions' });
  assert.equal(lost.view.status, 'pending');
  traffic.saved.at(-1)!.status = 'accepted';
  await applyAction(lost, { action: 'check_booking' });
  assert.equal(lost.view.status, 'booked');
  assert.equal(lost.operation, undefined);
  assert.equal(lost.view.reference, 'LOCAL-ONLY');
  await applyAction(lost, confirm(originalReview));
  assert.equal(traffic.writes.length, writes);
  assert.ok(
    traffic.reads
      .filter((u) => u.pathname === '/v2/bookings')
      .every((u) => u.searchParams.get('attendeeEmail') === 'demo@example.test'),
  );
  await closeCall(lost);
  console.log(
    'PASS reconciliation after lost response, unknown/mismatched/incomplete results, pending to accepted, no duplicate write',
  );
  delete process.env.CAL_ALLOW_BOOKING;
  const readOnly = await createCall('read-only', true);
  const ask = async (fields: object) => (await request(readOnly.voiceToken, fields)).json();
  await ask({ ...search, symptom: 'routine maintenance' });
  const maintenance = await ask({ ...find, service: 'maintenance' });
  assert.equal(maintenance.status, 'read_only');
  assert.equal(maintenance.service.id, 'maintenance');
  assert.match(maintenance.availabilityReply, /^Routine maintenance .*Boston time\. Booking is disabled in this demo\.$/);
  const changed = await (await request(readOnly.browser.token, { ...find, revision: maintenance.revision })).json();
  assert.equal(changed.view.status, 'read_only');
  assert.match(changed.agentMessage, /General inspection/);
  assert.doesNotMatch(changed.agentMessage, /routine maintenance/i);
  assert.ok(changed.agentMessage.includes(changed.view.slots[0].label.split(' · ')[0]));
  assert.ok(changed.agentMessage.includes('Booking is disabled'));
  const currentReadOnly = await findCall(readOnly.browser.token);
  assert.ok(currentReadOnly);
  await applyAction(currentReadOnly, prepare(currentReadOnly.view.slots![0].id));
  assert.equal(currentReadOnly.view.review, undefined);
  await closeCall(readOnly);
  assert.deepEqual(traffic.unexpected, []);
  console.log('PASS read-only default. All network calls intercepted.');
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
