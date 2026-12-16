import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ConversationPanel, type ConversationPanelProps } from '../components/agent-ui/conversation-panel';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { QuickstartTranscriptPanel } from '../components/QuickstartTranscriptPanel';
import { Agent } from 'agora-agents';
import { NextRequest } from 'next/server';
import { getScenarioTools } from '../lib/agent-tools';
import { getScenarioConfig, getScenarioPrompt } from '../lib/agent-config';
import { getScenarioPresentation } from '../lib/presentation';

function verifyTranscript() {
  const render = (
    messages: ConversationPanelProps['messages'],
    voiceState: ConversationPanelProps['voiceState'],
  ) =>
    renderToStaticMarkup(
      createElement(ConversationPanel, {
        id: 'transcript-test',
        name: getScenarioPresentation().name,
        messages,
        voiceState,
        pending: false,
      }),
    );
  for (const state of ['connecting', 'ready', 'ended'] as const) {
    assert.doesNotMatch(
      render([], state),
      /data-slot="message"/,
      `Empty ${state} transcript rendered a speaker message`,
    );
  }
  const messages: ConversationPanelProps['messages'] = [
    { id: '1', role: 'agent', text: 'What dates are you considering?' },
    { id: '2', role: 'user', text: 'Friday for two nights.' },
  ];
  const transcript = render(messages, 'listening');
  assert.equal(transcript.split('data-slot="message"').length - 1, messages.length);
  for (const message of messages) assert.ok(transcript.includes(message.text));
}

function verifyCaption(agentUID: string) {
  const caption = renderToStaticMarkup(
    createElement(QuickstartTranscriptPanel, {
      messageList: [
        { uid: Number(agentUID), text: 'Old message' },
        { uid: 2, text: 'New message' },
      ],
      currentInProgressMessage: { uid: Number(agentUID), text: 'In progress' },
      agentUID,
    }),
  );
  assert.match(caption, /Service advisor.*In progress/);
  assert.doesNotMatch(caption, /Old message|New message/);
  assert.match(
    renderToStaticMarkup(
      createElement(QuickstartTranscriptPanel, {
        messageList: [{ uid: 2, text: 'My turn' }],
        currentInProgressMessage: null,
        agentUID,
      }),
    ),
    /You.*My turn/,
  );
}

async function main() {
  verifyTranscript();
  const config = getScenarioConfig();
  assert.equal(getScenarioPresentation().id, config.id);
  assert.throws(() => getScenarioTools('test', 'http://localhost'));
  assert.throws(() => getScenarioTools('test', 'https://example.test/other'));
  assert.throws(() => getScenarioTools('test', 'https://secret@example.test/'));
  assert.match(getScenarioPrompt(), /confirm_service_booking/);
  const landing = fs.readFileSync('components/LandingPage.tsx', 'utf8');
  assert.doesNotMatch(
    landing,
    /api\/scenarios|shopping_session_id|event_session_id|followUpApi|useShopping|useFollowUps/,
  );

  delete process.env.REDIS_URL;
  delete process.env.VERCEL;
  delete process.env.VERCEL_ENV;
  process.env.NEXT_PUBLIC_AGORA_APP_ID = '0123456789abcdef0123456789abcdef';
  process.env.NEXT_AGORA_APP_CERTIFICATE = 'fedcba9876543210fedcba9876543210';
  const { POST } = await import('../app/api/invite-agent/route');
  const originalCreate = Agent.prototype.createSession;
  delete process.env.AGORA_CUSTOMER_ID;
  delete process.env.AGORA_CUSTOMER_SECRET;
  const originalOrigin = process.env.AGENT_TOOL_SERVER_URL;
  const originalBooking = process.env.CAL_ALLOW_BOOKING;
  let captured: Agent | null = null;
  let sessionOptions: unknown;
  let starts = 0;
  Agent.prototype.createSession = function (this: Agent, options: unknown) {
    captured = this;
    sessionOptions = options;
    return {
      start: async () => {
        starts += 1;
        return 'test-agent';
      },
    };
  } as unknown as typeof Agent.prototype.createSession;
  try {
    for (const [origin, canBook] of [
      [undefined, false],
      ['https://tools.example.test', false],
      ['https://tools.example.test', true],
    ] as const) {
      process.env.CAL_ALLOW_BOOKING = canBook ? 'true' : '';
      if (origin) process.env.AGENT_TOOL_SERVER_URL = origin;
      else delete process.env.AGENT_TOOL_SERVER_URL;
      const response = await POST(
        new NextRequest('http://localhost/api/invite-agent', {
          method: 'POST',
          body: JSON.stringify({ requester_id: 'voice-user', channel_name: 'voice-only-channel' }),
        }),
      );
      const result = await response.json();
      assert.equal(
        response.status,
        200,
        'A voice conversation must start without a business session: ' + JSON.stringify(result),
      );
      assert.equal(result.agent_id, 'test-agent');
      assert.equal(result.agent_uid, (sessionOptions as { agentUid: string }).agentUid);
      verifyCaption(result.agent_uid);
      const actual = captured as unknown as Agent;
      assert.equal(actual.advancedFeatures?.enable_rtm, true);
      assert.equal(actual.advancedFeatures?.enable_tools, !!origin);
      const tools = actual.llm?.tools ?? [];
      if (!origin) assert.equal(tools.length, 0);
      assert.equal(result.service.voiceTools, !!origin);
      assert.equal(result.service.rtmUpdates, false);
      if (origin) {
        assert.deepEqual(
          tools.map((t) => t.function?.name),
          [
            'search_vehicle_guidance',
            'list_service_options',
            'find_service_slots',
            ...(canBook ? ['prepare_service_booking', 'confirm_service_booking'] : []),
          ],
        );
        assert.ok(actual.instructions);
        assert.match(actual.instructions, /Routine maintenance needs no fault or symptom/);
        if (!canBook) {
          assert.match(actual.instructions, /Booking is disabled/);
          assert.doesNotMatch(actual.instructions, /prepare_service_booking|confirm_service_booking/);
        }
        for (const t of tools) {
          assert.equal(t.server?.url, origin + '/api/service');
          assert.notEqual(t.server?.headers?.Authorization, 'Bearer ' + result.service.token);
        }
      }
      assert.deepEqual((sessionOptions as { remoteUids: string[] }).remoteUids, ['voice-user']);
      assert.equal(actual.instructions, getScenarioPrompt(config.id, !!origin, canBook));
    }
    assert.equal(starts, 3);
  } finally {
    Agent.prototype.createSession = originalCreate;
    if (originalBooking === undefined) delete process.env.CAL_ALLOW_BOOKING;
    else process.env.CAL_ALLOW_BOOKING = originalBooking;
    if (originalOrigin === undefined) delete process.env.AGENT_TOOL_SERVER_URL;
    else process.env.AGENT_TOOL_SERVER_URL = originalOrigin;
  }
  console.log('Captions, tools, scoped voice session and offline fallback passed: ' + config.id);
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
