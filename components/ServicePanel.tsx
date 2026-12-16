'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowUpRight, BookOpen, CalendarDays, Car, CircleCheck } from 'lucide-react';
import type { RTMClient } from 'agora-rtm';
import { SCENARIO_KNOWLEDGE, services, vehicles } from '@/lib/scenario-knowledge';
import { createServiceSync } from '@/lib/service-sync';
import type { AgentSignalState } from '@/lib/agent-signal';
import { sendCommittedSelection, serviceRequest } from '@/lib/service-client';
import type { BrowserSession, Intake, Service, ServiceResponse, Slot, Status } from '@/types/service';
import { Button } from './ui/button';

const notices: Partial<Record<Status, string>> = {
  no_slots: 'No openings found. Try another date or service.',
  invalid_date: 'Choose a date in the next 28 days.',
  calendar_unavailable: 'Calendar unavailable. We could not verify any openings.',
  read_only: 'Availability only. Booking is disabled.',
  expired: 'This selection expired or is no longer available. Check openings again.',
  rejected: 'Cal.com declined this request. Check openings again.',
  submitting: 'Waiting for Cal.com. Please do not submit again.',
  booked: 'Appointment confirmed by Cal.com',
  pending: 'Awaiting provider approval. Please do not book again.',
  outcome_unknown: 'Booking unresolved. Check with the shop before making another request.',
};

const vehicleLabel = (v: Omit<Intake, 'symptom'>) =>
  [v.year, v.model.toLowerCase().startsWith(v.make.toLowerCase()) ? '' : v.make, v.model]
    .filter(Boolean)
    .join(' ');

const dayLabel = new Intl.DateTimeFormat('en-US', {
  timeZone: SCENARIO_KNOWLEDGE.timeZone, weekday: 'short', month: 'short', day: 'numeric',
});
const timeLabel = new Intl.DateTimeFormat('en-US', {
  timeZone: SCENARIO_KNOWLEDGE.timeZone, hour: 'numeric', minute: '2-digit',
});

function SlotPicker({ slots, selected, canBook, onSelect }: {
  slots: Slot[];
  selected?: Slot;
  canBook: boolean;
  onSelect: (id: string) => void;
}) {
  const days = Map.groupBy(slots, (slot) => dayLabel.format(Date.parse(slot.start)));
  return (
    <div className="service-slots">
      {!canBook && <p role="status">{notices.read_only}</p>}
      {[...days].map(([day, openings]) => (
        <fieldset key={day}>
          <legend>{day}</legend>
          <div className="service-options">
            {openings.map((slot) => (
              <button
                key={slot.id}
                aria-label={slot.label}
                aria-pressed={slot.id === selected?.id}
                disabled={!canBook}
                onClick={() => onSelect(slot.id)}
              >
                {timeLabel.format(Date.parse(slot.start))}
              </button>
            ))}
          </div>
        </fieldset>
      ))}
    </div>
  );
}

function VehicleForm({ initial, requested, submit }: {
  initial?: Intake;
  requested?: Service;
  submit: (input: Intake) => void;
}) {
  const [input, setInput] = useState(initial ?? { year: '', make: '', model: '', symptom: requested?.name ?? '' });
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit(input);
      }}
    >
      <h2>
        <Car /> {requested?.name ?? 'Your vehicle'}
      </h2>
      <p>Try a sample or enter your own details.</p>
      <div className="service-samples">
        {vehicles.map((vehicle) => (
          <button
            type="button"
            key={vehicleLabel(vehicle)}
            onClick={() => setInput({ ...vehicle, symptom: input.symptom || requested?.name || 'Low washer fluid warning' })}
          >
            {vehicleLabel(vehicle)}
          </button>
        ))}
      </div>
      <div className="service-fields">
        {(['year', 'make', 'model', 'symptom'] as const).map((key, i) => (
          <label key={key}>
            {['Year', 'Make', 'Model', 'What’s happening?'][i]}
            <input
              required
              value={input[key]}
              maxLength={[4, 35, 50, 240][i]}
              inputMode={i === 0 ? 'numeric' : 'text'}
              pattern={i === 0 ? '(19|20)[0-9]{2}' : undefined}
              placeholder={['2023', 'Mazda', 'CX-5', 'Low washer fluid warning'][i]}
              onChange={(e) => setInput({ ...input, [key]: e.target.value })}
            />
          </label>
        ))}
      </div>
      <Button type="submit">{requested ? 'Check openings' : 'Check guidance'}</Button>
    </form>
  );
}

export function ServicePanel({
  session,
  requested,
  rtm,
  channel,
  agentUid,
  activity,
  finishedMessage,
  finishedTurn,
  onClose,
}: {
  session: BrowserSession;
  requested?: Service;
  rtm: RTMClient | null;
  channel?: string;
  agentUid: string | undefined;
  activity: AgentSignalState;
  finishedMessage?: string;
  finishedTurn?: number;
  onClose?: () => void;
}) {
  const [result, setResult] = useState<ServiceResponse>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [expired, setExpired] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const revision = useRef(-1);
  const active = useRef(false);
  const apply = useCallback((data: ServiceResponse) => {
    if (!active.current || data.view.revision < revision.current) return false;
    revision.current = data.view.revision;
    setResult(data);
    if (['pending', 'booked', 'outcome_unknown', 'rejected'].includes(data.view.status)) setUncertain(false);
    return true;
  }, []);

  const sync = useRef<ReturnType<typeof createServiceSync> | null>(null);
  const refresh = useCallback(() => {
    void sync.current?.refresh();
  }, []);

  useEffect(() => {
    active.current = true;
    const current = createServiceSync({
      session,
      rtm,
      channel,
      revision: () => revision.current,
      apply,
      onError: () => setError('Could not refresh this session. It may have expired.'),
    });
    sync.current = current;
    const onVisible = () => {
      if (document.visibilityState === 'visible') current.schedule();
    };
    window.addEventListener('focus', current.schedule);
    document.addEventListener('visibilitychange', onVisible);
    void current.refresh();
    const expiry = window.setTimeout(
      () => {
        setExpired(true);
        setResult(undefined);
      },
      Math.max(0, session.expiresAt - Date.now()),
    );
    return () => {
      active.current = false;
      current.dispose();
      sync.current = null;
      window.removeEventListener('focus', current.schedule);
      document.removeEventListener('visibilitychange', onVisible);
      window.clearTimeout(expiry);
    };
  }, [session, rtm, channel, apply]);

  useEffect(() => {
    sync.current?.activity(activity);
  }, [activity]);

  useEffect(() => {
    if (finishedMessage) sync.current?.turnFinished();
  }, [finishedMessage]);

  useEffect(() => {
    if (finishedTurn !== undefined) sync.current?.turnFinished();
  }, [finishedTurn]);

  const v = result?.view;
  const deadline = v?.review?.expiresAt ?? v?.offerExpires;
  useEffect(() => {
    if (!deadline) return;
    const timer = window.setTimeout(refresh, Math.max(0, deadline - Date.now() + 200));
    return () => window.clearTimeout(timer);
  }, [deadline, refresh]);

  async function act(action: string, fields: Record<string, string> = {}) {
    if (pending || !v) return;
    setPending(true);
    setError('');
    try {
      let data = await serviceRequest({ action, ...fields, revision: v.revision }, session);
      if (!apply(data)) return;
      // A service shortcut still needs a completed, non-urgent intake before a slot lookup.
      if (
        requested &&
        !v.intake &&
        action === 'search_vehicle_guidance' &&
        !data.message &&
        ['matched', 'unsupported', 'unavailable'].includes(data.view.status)
      ) {
        data = await serviceRequest(
          { action: 'find_service_slots', service: requested.id, date: '', revision: data.view.revision },
          session,
        );
        if (!apply(data)) return;
      }
      if (data.message) setError(data.message);
      if (data.agentMessage) {
        try {
          await sendCommittedSelection(
            { agentUid, channel, rtm },
            data.agentMessage,
            () => active.current && revision.current === data.view.revision && Date.now() < session.expiresAt,
          );
        } catch {
          setError(
            'The screen updated but voice sync failed. Ask the advisor to check the current selection.',
          );
        }
      }
    } catch {
      if (fields.decision === 'confirm') setUncertain(true);
      else setError('Could not update your selection. Refresh to check the current details.');
      void refresh();
    } finally {
      setPending(false);
    }
  }

  const locked =
    uncertain || (!!v && ['submitting', 'booked', 'pending', 'outcome_unknown'].includes(v.status));
  const nextStep = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (
      !pending &&
      v?.status &&
      [
        'contact_required',
        'review',
        'slots',
        'read_only',
        'no_slots',
        'calendar_unavailable',
        'pending',
        'booked',
        'outcome_unknown',
      ].includes(v.status)
    ) {
      nextStep.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [v?.status, v?.revision, pending]);
  const source = v?.guidance?.source;
  const busy = pending || v?.status === 'searching';
  const prepare = (slotId: string, name = '', email = '') =>
    act('prepare_service_booking', { slotId, name, email });
  const find = (service: string, date = v?.date ?? '') => act('find_service_slots', { service, date });
  return (
    <section className="service-panel" aria-label={SCENARIO_KNOWLEDGE.business}>
      <div className="service-heading">
        <strong>{SCENARIO_KNOWLEDGE.business}</strong>
        {session.voiceTools && !expired && (
          <Button variant="outline" size="sm" onClick={refresh}>
            Refresh
          </Button>
        )}
        {onClose && (
          <Button variant="ghost" size="sm" onClick={onClose} disabled={pending}>
            Close
          </Button>
        )}
      </div>
      {rtm && !session.voiceTools && <p>Voice tools are offline. Use the controls below.</p>}
      {error && (
        <div role="alert">
          {error}{' '}
          <button
            onClick={() => {
              setError('');
              void refresh();
            }}
          >
            Refresh
          </button>
        </div>
      )}
      {expired && (
        <p role="alert">
          This session ended. Check any unresolved booking with the shop before trying again.
        </p>
      )}
      {!expired && v && (
        <fieldset disabled={busy || locked} aria-busy={busy}>
          {!v.guidance || !v.intake ? (
            <VehicleForm
              initial={v.intake}
              requested={!v.intake ? requested : undefined}
              submit={(input) => act('search_vehicle_guidance', input)}
            />
          ) : (
            <>
              <div className="service-heading">
                <h2>
                  <Car /> {vehicleLabel(v.intake)}
                </h2>
                {!locked && (
                  <Button variant="outline" size="sm" onClick={() => act('edit_intake')}>
                    Edit
                  </Button>
                )}
              </div>
              <p>{v.intake.symptom}</p>
              <div className="service-note" data-status={v.guidance.status}>
                <h3>
                  <BookOpen />{' '}
                  {source ? 'Owner’s manual' : v.status === 'urgent' ? 'Get professional help' : 'Guidance'}
                </h3>
                <p>{v.guidance.message}</p>
                {source && (
                  <>
                    <a href={source.url} target="_blank" rel="noopener noreferrer">
                      {source.title} <ArrowUpRight size={15} />
                    </a>
                    <small>{source.applicability}</small>
                    <details>
                      <summary>Read excerpt</summary>
                      <blockquote>{source.excerpt}</blockquote>
                    </details>
                  </>
                )}
              </div>
              {!locked && v.status !== 'urgent' && (
                <>
                  <h2>
                    <CalendarDays /> Schedule service
                  </h2>
                  <p>{SCENARIO_KNOWLEDGE.officeHours} · Boston (America/New_York)</p>
                  <div className="service-options">
                    {services.map((s) => (
                      <button key={s.id} aria-pressed={v.service?.id === s.id} onClick={() => find(s.id)}>
                        <strong>
                          {s.name} · {s.minutes} min
                        </strong>
                        <small>{s.description}</small>
                      </button>
                    ))}
                  </div>
                  {v.service && (
                    <>
                      <label>
                        Openings in Boston
                        <input
                          type="date"
                          aria-label="Service date"
                          value={v.date ?? ''}
                          onChange={(e) => find(v.service!.id, e.target.value)}
                        />
                      </label>
                      <button className="service-link" onClick={() => find(v.service!.id, '')}>
                        Check next 7 days
                      </button>
                      {v.slots && v.slots.length > 0 && (
                        <SlotPicker slots={v.slots} selected={v.selected} canBook={v.canBook} onSelect={prepare} />
                      )}
                    </>
                  )}
                  {v.status === 'contact_required' && v.selected && (
                    <form
                      className="service-contact"
                      onSubmit={(e) => {
                        e.preventDefault();
                        const fields = new FormData(e.currentTarget);
                        void prepare(v.selected!.id, String(fields.get('name')), String(fields.get('email')));
                      }}
                    >
                      <h3>Booking contact</h3>
                      <p>{v.selected.label}</p>
                      <label>
                        Name
                        <input required name="name" maxLength={80} autoComplete="name" />
                      </label>
                      <label>
                        Email
                        <input required name="email" type="email" maxLength={254} autoComplete="email" />
                      </label>
                      <Button type="submit">Review appointment</Button>
                    </form>
                  )}
                  {v.review && (
                    <div className="service-note" data-status="review">
                      <h3>Review appointment</h3>
                      <strong>
                        {v.review.service.name} · {v.review.service.minutes} min
                      </strong>
                      <p>{v.review.slot.label}</p>
                      <p>
                        {result.contact?.name} · {result.contact?.email}
                      </p>
                      <p>
                        Confirm to create a Cal.com appointment and share your name and email with the demo
                        calendar.
                      </p>
                      <div className="service-actions">
                        <Button
                          onClick={() =>
                            act('confirm_service_booking', { reviewId: v.review!.id, decision: 'confirm' })
                          }
                        >
                          Confirm booking
                        </Button>
                        <Button
                          variant="outline"
                          onClick={() =>
                            act('confirm_service_booking', { reviewId: v.review!.id, decision: 'change' })
                          }
                        >
                          Change selection
                        </Button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </fieldset>
      )}
      <div ref={nextStep} role="status">
        {busy ? (
          'Checking…'
        ) : uncertain ? (
          <>
            Booking unresolved. Do not resubmit.{' '}
            <button onClick={() => act('check_booking')}>Check status</button>
          </>
        ) : (
          v &&
          v.status !== 'read_only' && notices[v.status] && (
            <div className="service-note" data-status={v.status}>
              <h3>
                {v.status === 'booked' && <CircleCheck />}
                {notices[v.status]}
              </h3>
              {locked && (
                <p>
                  {v.service?.name} · {v.selected?.label}
                </p>
              )}
              {v.reference && <small>Reference {v.reference}</small>}
              {['submitting', 'pending', 'outcome_unknown'].includes(v.status) && (
                <Button variant="outline" size="sm" onClick={() => act('check_booking')}>
                  Check status
                </Button>
              )}
            </div>
          )
        )}
      </div>
    </section>
  );
}
