import { randomInt } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import {
  AgoraClient,
  Agent,
  DeepgramSTT,
  MiniMaxTTS,
  OpenAI,
} from 'agora-agents';
import { ConvoAITokenBuilder } from 'agora-token';
import { ClientStartRequest, AgentResponse } from '@/types/conversation';
import { TOKEN_LIFETIME_SECONDS } from '@/lib/agora';
import { RUNTIME_PROFILE } from '@/lib/runtime-profile';
import { getScenarioConfig, getScenarioPrompt } from '@/lib/agent-config';
import { needsSharedStore } from '@/lib/service-store';
import { createCall, closeCall } from '@/lib/service-session';
import { limitSessionStart } from '@/lib/session-limits';
import { getScenarioTools } from '@/lib/agent-tools';

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

export async function POST(request: NextRequest) {
  let call: Awaited<ReturnType<typeof createCall>> | undefined;
  try {
    // --- 1. Parse request ---

    const body: ClientStartRequest = await request.json();
    const { requester_id, channel_name } = body;

    // Validate required env vars on first request so misconfiguration surfaces
    // with a clear error message rather than a silent failure.
    const appId = requireEnv('NEXT_PUBLIC_AGORA_APP_ID');
    const appCertificate = requireEnv('NEXT_AGORA_APP_CERTIFICATE');

    if (!channel_name || !requester_id) {
      return NextResponse.json(
        { error: 'channel_name and requester_id are required' },
        { status: 400 },
      );
    }

    const blocked = await limitSessionStart(request);
    if (blocked) return blocked;

    // --- 2. Build and start the agent ---

    // AgoraClient authenticates API calls to the Agora Conversational AI v3 API
    // (https://agents.api.agora.io by default).
    const scenario = getScenarioConfig();
    const toolOrigin = process.env.AGENT_TOOL_SERVER_URL?.trim();
    if (!needsSharedStore()) {
      call = await createCall(channel_name, !!toolOrigin);
    }
    const canBook = call?.view.canBook === true;
    const scenarioTools = getScenarioTools(call?.voiceToken, toolOrigin, canBook);

    // RTM identities span channels under one App ID. Browser UIDs are below 10,000,000.
    let agentUid: string;
    do {
      agentUid = String(randomInt(10_000_000, 0x8000_0000));
    } while (Number(agentUid) === Number(requester_id));

    // One short-lived token signs both the v3 REST request and the agent's
    // RTC + RTM join, so neither outlives TOKEN_LIFETIME_SECONDS.
    const token = ConvoAITokenBuilder.buildToken(
      appId, appCertificate, channel_name, agentUid,
      TOKEN_LIFETIME_SECONDS, TOKEN_LIFETIME_SECONDS,
    );
    const client = new AgoraClient({
      appId,
      appCertificate,
      authToken: token,
    });

    // Pipeline: Deepgram (reseller) STT → OpenAI (reseller) LLM → MiniMax (reseller) TTS.
    // Omit vendor API keys for supported models — AgentKit infers reseller presets on start (see Agora Console / billing).
    const agent = new Agent({
      client,
      instructions: getScenarioPrompt(scenario.id, scenarioTools.length > 0, canBook),
      greeting: scenario.greeting,
      // VAD controls how the agent detects the start and end of a user's turn.
      turnDetection: {
        speechThreshold: 0.5,
        startOfSpeech: {
          type: 'vad',
          interruptDurationMs: 160, // ms of speech before interruption triggers
          prefixPaddingMs: 300, // audio captured before speech is detected
        },
        endOfSpeech: {
          type: 'vad',
          silenceDurationMs: 480, // ms of silence before turn ends
        },
      },
      // v3 sessions always deliver transcripts, state, metrics and errors over RTM,
      // and enable tools whenever llm.tools is set.
    })
      .withStt(
        new DeepgramSTT({
          model: RUNTIME_PROFILE.recognition.model,
          language: RUNTIME_PROFILE.recognition.language,
        }),
        // BYOK: uncomment the following block and set NEXT_DEEPGRAM_API_KEY
        // new DeepgramSTT({
        //   apiKey: requireEnv('NEXT_DEEPGRAM_API_KEY'),
        //   model: 'nova-3',
        //   language: 'en',
        // }),
      )
      .withLlm(
        new OpenAI({
          model: RUNTIME_PROFILE.reasoning.model,
          failureMessage: 'Please wait a moment.',
          maxHistory: 15,
          tools: scenarioTools.length > 0 ? scenarioTools : undefined,
          params: {
            max_tokens: 1024,
            temperature: scenarioTools.length > 0 ? 0 : 0.7,
            // Agora-managed LLMs accept temperature and top_p with one decimal place.
            top_p: 0.9,
          },
        }),
        // BYOK: uncomment the following block and set NEXT_LLM_API_KEY and NEXT_LLM_URL
        // new OpenAI({
        //   apiKey: requireEnv('NEXT_LLM_API_KEY'),
        //   url: requireEnv('NEXT_LLM_URL'),
        //   model: 'gpt-4o-mini',
        //   failureMessage: 'Please wait a moment.',
        //   maxHistory: 15,
        //   maxTokens: 1024,
        //   temperature: 0.7,
        //   topP: 0.9,
        // }),
      )
      .withTts(
        new MiniMaxTTS({
          model: RUNTIME_PROFILE.synthesis.model,
          voiceId: RUNTIME_PROFILE.synthesis.voice,
        }),
        // BYOK — ElevenLabs (set NEXT_ELEVENLABS_API_KEY; optional NEXT_ELEVENLABS_VOICE_ID)
        // new (await import('agora-agents')).ElevenLabsTTS({
        //   key: requireEnv('NEXT_ELEVENLABS_API_KEY'),
        //   modelId: 'eleven_flash_v2_5',
        //   voiceId: process.env.NEXT_ELEVENLABS_VOICE_ID ?? 'pNInz6obpgDQGcFmaJgB',
        //   sampleRate: 24000,
        // }),
      );

    // remoteUids restricts the agent to only process audio from this user
    const session = agent.createSession({
      channel: channel_name,
      token,
      agentUid,
      remoteUids: [requester_id],
      idleTimeout: 30,
      maxDuration: TOKEN_LIFETIME_SECONDS, // the agent's token expires with this session
      audioScenario: 'chorus', // web client → ultra-low-latency chorus profile
      debug: false, // enable debug to show restful API calls in the console
    });

    const agentId = await session.start();

    return NextResponse.json({
      agent_id: agentId,
      agent_uid: agentUid,
      service: call?.browser,
      create_ts: Math.floor(Date.now() / 1000),
      state: 'RUNNING',
    } as AgentResponse);
  } catch {
    if (call) await closeCall(call).catch(() => {});
    // SDK errors can contain the tool bearer. Keep the response and logs generic.
    return NextResponse.json({ error: 'Failed to start conversation' }, { status: 500 });
  }
}
