'use client';

import { useLayoutEffect, useRef } from 'react';
import type { VoiceState } from './status';

type TranscriptMessage = {
  turn_id?: string | number;
  uid: number;
  text?: string;
  createdAt?: number;
};
type Props = {
  messageList: TranscriptMessage[];
  currentInProgressMessage: TranscriptMessage | null;
  agentUID: string;
  state?: VoiceState;
  hidden?: boolean;
};

export function QuickstartTranscriptPanel({
  messageList,
  currentInProgressMessage,
  agentUID,
  state = 'ready',
  hidden,
}: Props) {
  const current = currentInProgressMessage ?? messageList.at(-1);
  const caption = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (caption.current) caption.current.scrollTop = caption.current.scrollHeight;
  }, [current?.text, hidden]);
  return (
    <section
      ref={caption}
      id="scenario-transcript"
      hidden={hidden}
      className="service-caption"
      aria-live="polite"
      data-voice-state={state}
    >
      {current && <strong>{String(current.uid) === agentUID ? 'Service advisor' : 'You'}</strong>}
      <p>{current?.text || 'Waiting for speech…'}</p>
    </section>
  );
}
