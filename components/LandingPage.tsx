'use client';

import { type ReactNode } from 'react';
import { EMPTY_INSPECTION, type InspectionSnapshot } from '@/lib/inspection';
import type { AgentSignalSnapshot } from '@/lib/agent-signal';
import { FeedbackDrawer, PostCallFeedback } from './DemoFeedback';
import { ServicePanel } from './ServicePanel';
import { serviceRequest, StartLimited } from '@/lib/service-client';
import type { BrowserSession, Service } from '@/types/service';
import { ScenarioIdentity } from './ScenarioIdentity';
import { Dialog } from './ui/dialog';
import { ScenarioFaq } from './ScenarioFaq';
import { ConversationWorkspace } from './ConversationWorkspace';
import { QuickstartPreCallCard } from './QuickstartPreCallCard';
import { ScenarioInspector } from './ScenarioInspector';
import { DeveloperGuide } from './DeveloperGuide';
import { ConversationPanel } from './agent-ui/conversation-panel';
import { Button } from './ui/button';

import { useState, useRef, Suspense, useEffect, useCallback } from 'react';
import dynamic from 'next/dynamic';
import { getScenarioPresentation } from '@/lib/presentation';
import type { RTMClient } from 'agora-rtm';
import type {
  AgoraTokenData,
  ClientStartRequest,
  AgentResponse,
  AgoraRenewalTokens,
} from '../types/conversation';
import { ErrorBoundary } from './ErrorBoundary';
import { LoadingSkeleton } from './LoadingSkeleton';

// Dynamically import the ConversationComponent with ssr disabled
const ConversationComponent = dynamic(() => import('./ConversationComponent'), {
  ssr: false,
});

// Dynamically import AgoraRTCProvider (browser-only).
// The AgoraVoiceAI toolkit is initialized inside ConversationComponent after
// the RTC join succeeds, so this wrapper only needs to provide the RTC client.
const AgoraProvider = dynamic(
  async () => {
    const { AgoraRTCProvider, default: AgoraRTC } =
      await import('agora-rtc-react');
    return {
      default: function AgoraProviders({
        children,
      }: {
        children: React.ReactNode;
      }) {
        // useRef persists across StrictMode's simulated unmount/remount, so only
        // one RTC client is ever created per session (useMemo creates two in StrictMode).
        const clientRef = useRef<ReturnType<
          typeof AgoraRTC.createClient
        > | null>(null);
        if (!clientRef.current) {
          clientRef.current = AgoraRTC.createClient({
            mode: 'rtc',
            codec: 'vp8',
          });
        }
        return (
          <AgoraRTCProvider client={clientRef.current}>
            {children}
          </AgoraRTCProvider>
        );
      },
    };
  },
  { ssr: false },
);

const SESSION_LIMIT_MS = 10 * 60 * 1000;

export default function LandingPage() {
  const [showConversation, setShowConversation] = useState(false);
  const ui = useScenarioUi();
  const [buildOpen, setBuildOpen] = useState(false);
  const buildTrigger = useRef<HTMLButtonElement>(null);

  const openBuild: React.MouseEventHandler<HTMLButtonElement> = (event) => {
    buildTrigger.current = event.currentTarget;
    setBuildOpen(true);
  };

  const restoreBuildFocus = (event: Event) => {
    if (buildTrigger.current?.isConnected) {
      event.preventDefault();
      buildTrigger.current.focus();
    }
  };
  const endSession = ui.end;
  const [endedByTimeout, setEndedByTimeout] = useState(false);
  const [sessionTimeRemaining, setSessionTimeRemaining] = useState(SESSION_LIMIT_MS / 1000);
  const [ending, setEnding] = useState(false);
  const stopInFlight = useRef(false);

  // Preload heavy modules on mount so they're already cached when the user
  // clicks "Try it Now" — eliminates the ~1.8s dynamic-import delay.
  useEffect(() => {
    import('agora-rtc-react').catch(() => {});
    import('agora-rtm').catch(() => {});
  }, []);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | StartLimited | null>(null);
  const [agoraData, setAgoraData] = useState<AgoraTokenData | null>(null);
  const [rtmClient, setRtmClient] = useState<RTMClient | null>(null);
  const [agentJoinError, setAgentJoinError] = useState(false);

  const [service, setService] = useState<BrowserSession & { requested?: Service }>();
  const openService = async (requested?: Service) => {
    if (isLoading || service || showConversation) return;
    setIsLoading(true);
    setError(null);
    try {
      const { session } = await serviceRequest({ action: 'start' });
      if (!session) throw new Error('Missing service session');
      setService({ ...session, requested });
    } catch (err) {
      setError(err instanceof StartLimited ? err : 'Could not open the service desk. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };
  const closeService = useCallback(() => {
    if (service) void serviceRequest({ action: 'end' }, service).catch(() => {});
    setService(undefined);
  }, [service]);

  const handleStartConversation = async () => {
    if (isLoading || showConversation) return;
    setEndedByTimeout(false);
    setSessionTimeRemaining(SESSION_LIMIT_MS / 1000);
    setIsLoading(true);
    ui.start();
    setError(null);
    setAgentJoinError(false);

    try {
      // 1. Fetch RTC token + channel
      // console.log('Fetching Agora token...');
      const agoraResponse = await fetch('/api/generate-agora-token');
      const responseData = await agoraResponse.json();
      // console.log('Agora token response: uid =', responseData.uid, 'channel =', responseData.channel);

      if (!agoraResponse.ok) {
        throw new Error(
          `Failed to generate Agora token: ${JSON.stringify(responseData)}`,
        );
      }

      // 2. Run agent invite and RTM setup in parallel — both only need the token response.
      //    RTM must be ready before ConversationComponent mounts so AgoraVoiceAI
      //    can subscribe immediately. Agent invite is non-fatal.
      const invite = fetch('/api/invite-agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          requester_id: responseData.uid,
          channel_name: responseData.channel,
        } as ClientStartRequest),
      })
        .then(async (res) => {
          if (res.status === 429) return new StartLimited(res);
          if (!res.ok) {
            setAgentJoinError(true);
            return null;
          }
          const agent = (await res.json()) as AgentResponse;
          if (!agent.agent_uid) setAgentJoinError(true);
          return agent;
        })
        .catch(() => {
          setAgentJoinError(true);
          return null;
        });

      const connecting = (async () => {
        const { default: AgoraRTM } = await import('agora-rtm');
        const rtm: RTMClient = new AgoraRTM.RTM(
          process.env.NEXT_PUBLIC_AGORA_APP_ID!,
          responseData.uid,
        );
        await rtm.login({ token: responseData.token });
        try {
          await rtm.subscribe(responseData.channel);
          return rtm;
        } catch (error) {
          await rtm.logout().catch(() => {});
          throw error;
        }
      })().catch(() => null);

      const agentData = await invite;
      if (agentData instanceof StartLimited) {
        // Return immediately on rejection. A late RTM login still needs cleanup.
        void connecting.then(client => client?.logout()).catch(() => {});
        setError(agentData);
        return;
      }
      const rtm = await connecting;
      if (!rtm) throw Error('RTM connection unavailable');

      // 3. All dependencies ready — store state and show conversation
      setService(agentData?.service);
      setRtmClient(rtm);
      setAgoraData({
        ...responseData,
        agentId: agentData?.agent_id,
        agentUid: agentData?.agent_uid,
        startedAt: Date.now(),
      });
      setShowConversation(true);
    } catch (err) {
      setError(`Could not connect to ${getScenarioPresentation().name}. Please try again.`);
      console.error('Error starting conversation:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleTokenWillExpire = useCallback(
    async (uid: string): Promise<AgoraRenewalTokens> => {
      try {
        const channel = agoraData?.channel;
        if (!channel) {
          throw new Error('Missing channel for token renewal');
        }

        // RTC and RTM tokens are renewed independently:
        //   - RTC uses the browser client's assigned UID (passed in from ConversationComponent).
        //   - RTM uses the same UID that was used during RTM login (agoraData.uid).
        // Both are fetched in parallel to stay within the token-expiry grace-period window.
        const [rtcResponse, rtmResponse] = await Promise.all([
          fetch(`/api/generate-agora-token?channel=${channel}&uid=${uid}`),
          fetch(`/api/generate-agora-token?channel=${channel}&uid=${agoraData.uid}`),
        ]);
        const [rtcData, rtmData] = await Promise.all([
          rtcResponse.json(),
          rtmResponse.json(),
        ]);

        if (!rtcResponse.ok || !rtmResponse.ok) {
          throw new Error('Failed to generate renewal tokens');
        }

        return {
          rtcToken: rtcData.token,
          rtmToken: rtmData.token,
        };
      } catch (error) {
        console.error('Error renewing token:', error);
        throw error;
      }
    },
    [agoraData],
  );

  const handleEndConversation = useCallback(async () => {
    if (stopInFlight.current) return;
    stopInFlight.current = true;
    setEnding(true);
    setError(null);
    try {
      if (agoraData?.agentId) {
        const response = await fetch('/api/stop-conversation', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ agent_id: agoraData.agentId }),
        });
        const result = await response.json();
        if (!response.ok || result.success !== true)
          throw new Error('Agent stop failed');
      }
      await rtmClient
        ?.logout()
        .catch((err) => console.error('RTM logout error:', err));
      closeService();
      setRtmClient(null);
      setAgoraData(null);
      setShowConversation(false);
      setEndedByTimeout(
        agoraData?.startedAt != null &&
          Date.now() >= agoraData.startedAt + SESSION_LIMIT_MS,
      );
      endSession();
    } catch (err) {
      console.error('Error ending voice session:', err);
      setError(
        'Could not end the conversation. Your session is still open. Try ending it again.',
      );
    } finally {
      stopInFlight.current = false;
      setEnding(false);
    }
  }, [agoraData, rtmClient, endSession, closeService]);

  useEffect(() => {
    if (!showConversation || agoraData?.startedAt == null) return;

    const deadline = agoraData.startedAt + SESSION_LIMIT_MS;
    let nextAttemptAt = deadline;
    const checkDeadline = () => {
      const now = Date.now();
      setSessionTimeRemaining(Math.max(0, Math.ceil((deadline - now) / 1000)));
      if (now < nextAttemptAt || stopInFlight.current) return;
      // Retry failed stops without flooding the endpoint. Wall time also
      // catches overdue sessions when a background tab becomes active again.
      nextAttemptAt = now + 5000;
      void handleEndConversation();
    };
    const timer = window.setInterval(checkDeadline, 1000);
    document.addEventListener('visibilitychange', checkDeadline);
    window.addEventListener('focus', checkDeadline);
    checkDeadline();
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', checkDeadline);
      window.removeEventListener('focus', checkDeadline);
    };
  }, [showConversation, agoraData, handleEndConversation]);

  const lastMessage = ui.inspection.messages.at(-1);
  const finishedMessage = lastMessage && !lastMessage.streaming ? lastMessage.id : undefined;
  return (
    <ScenarioShell ui={ui} voice={showConversation} onBrowse={openService} loading={isLoading} error={error} disabled={false} onStart={handleStartConversation} endedByTimeout={endedByTimeout}
      onBuild={openBuild} buildOpen={buildOpen} onBuildOpenChange={setBuildOpen} onCloseBuildAutoFocus={restoreBuildFocus}
      panel={service && (
        <ServicePanel
          key={service.id} session={service} requested={service.requested}
          rtm={rtmClient} channel={agoraData?.channel} agentUid={agoraData?.agentUid}
          activity={ui.activity.state} finishedMessage={finishedMessage}
          finishedTurn={ui.inspection.turns.at(-1)?.turnId}
          onClose={showConversation ? undefined : closeService}
        />
      )}
    >
      {agentJoinError && <p role="alert">The assistant could not connect. End this session and try again.</p>}
      {typeof error === 'string' && <p className="demo-workspace-fallback" role="alert">{error}</p>}
      {showConversation && agoraData && rtmClient && <Suspense fallback={<LoadingSkeleton />}><ErrorBoundary><AgoraProvider>
        <ConversationComponent agoraData={agoraData} rtmClient={rtmClient} onTokenWillExpire={handleTokenWillExpire} onEndConversation={handleEndConversation}
          onBuild={openBuild}
          onActivityChange={ui.setActivity} onInspectionChange={ui.setInspection} ending={ending} sessionTimeRemaining={sessionTimeRemaining}
          startupError={agentJoinError ? "The assistant could not connect. End this session and try again." : undefined} />
      </AgoraProvider></ErrorBoundary></Suspense>}
    </ScenarioShell>
  );
}


function useScenarioUi() {
  const [activity, setActivity] = useState<AgentSignalSnapshot>({ state: 'idle', micEnabled: false });
  const [inspection, setInspection] = useState<InspectionSnapshot>(EMPTY_INSPECTION);
  const [outcome, setOutcome] = useState('');
  const start = useCallback(() => {
    setActivity({ state: 'connecting', micEnabled: false });
    setInspection({ ...EMPTY_INSPECTION, lifecycle: 'starting', startedAt: Date.now() });
    setOutcome('');
  }, []);
  const end = useCallback(() => {
    setActivity({ state: 'ended', micEnabled: false });
    setInspection(previous => ({ ...previous, lifecycle: 'ended', endedAt: Date.now(), agentState: 'ended', microphoneState: null, transport: 'DISCONNECTED' }));
  }, []);
  return { activity, setActivity, inspection, setInspection, outcome, setOutcome, start, end };
}

type ScenarioUi = ReturnType<typeof useScenarioUi>;

function ScenarioShell({ ui, onBrowse, voice, loading, error, disabled = false, onStart, onBuild, buildOpen, onBuildOpenChange, onCloseBuildAutoFocus, children, panel, endedByTimeout = false }: {
  ui: ScenarioUi;
  onBrowse: (service?: Service) => void;
  voice: boolean;
  loading: boolean;
  error: string | StartLimited | null;
  disabled?: boolean;
  onStart: () => void;
  onBuild: React.MouseEventHandler<HTMLButtonElement>;
  buildOpen: boolean;
  onBuildOpenChange: (open: boolean) => void;
  onCloseBuildAutoFocus: (event: Event) => void;
  children: ReactNode;
  panel?: ReactNode;
  endedByTimeout?: boolean;
}) {
  const scenario = getScenarioPresentation();
  const active = voice || !!panel;
  const [feedbackPlacement, setFeedbackPlacement] = useState<'pre_call' | 'header' | null>(null);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const limited = error instanceof StartLimited;
  const activity: AgentSignalSnapshot = limited ? { state: 'idle', micEnabled: false } : !active && error
    ? { state: 'error', micEnabled: false }
    : loading ? { state: 'connecting', micEnabled: false } : ui.activity;
  const inspection: InspectionSnapshot = limited ? EMPTY_INSPECTION : !active && error
    ? { ...ui.inspection, lifecycle: 'error', agentState: 'error', events: [...ui.inspection.events, { id: 'session-error', time: ui.inspection.startedAt ?? 0, kind: 'error', label: 'Session needs attention', detail: error }] }
    : ui.inspection;
  return (
    <div className="demo-shell">
      <Dialog>
        <ScenarioIdentity
          scenario={scenario}
          onInspect={() => setInspectorOpen(true)}
          onFeedback={() => setFeedbackPlacement('header')}
        />
        <ScenarioFaq />
      </Dialog>
      <Dialog open={feedbackPlacement !== null} onOpenChange={open => { if (!open) setFeedbackPlacement(null); }}>
        {feedbackPlacement ? <FeedbackDrawer placement={feedbackPlacement} hadSession={active || inspection.lifecycle === 'ended'} /> : null}
      </Dialog>
      <ConversationWorkspace scenario={scenario} activity={activity} inspection={inspection} voice={voice} panel={panel}>
        {active ? children : inspection.lifecycle === 'ended' ? (
          <section className="demo-session demo-session-ended">
            <div className="demo-session-heading">
              <div>
                <h2>Session ended.</h2>
                {endedByTimeout && (
                  <p className="demo-note" role="status">
                    Your 10-minute session has ended. Start again to continue.
                  </p>
                )}
              </div>
            </div>
            <ConversationPanel id="last-session-transcript" name={scenario.name} messages={inspection.messages} pending={false} voiceState="ended" className="demo-conversation" />
            <div className="demo-ended-actions">
              <Button variant="outline" disabled={disabled || loading} onClick={onStart}>Start again</Button>
              <Button onClick={onBuild}>Build Now</Button>
            </div>
            <PostCallFeedback />
          </section>
        ) : (
          <QuickstartPreCallCard onBrowse={onBrowse} scenario={scenario} isLoading={loading} disabled={disabled} error={limited ? error.message : error} onStart={onStart} onBuild={onBuild} onRequestUseCase={() => setFeedbackPlacement('pre_call')} />
        )}
      </ConversationWorkspace>
      <ScenarioInspector scenario={scenario} snapshot={inspection} outcome={ui.outcome} onOutcomeChange={ui.setOutcome} open={inspectorOpen} onOpenChange={setInspectorOpen} />
      <DeveloperGuide scenario={scenario} open={buildOpen} onOpenChange={onBuildOpenChange} onCloseAutoFocus={onCloseBuildAutoFocus} />
    </div>
  );
}
