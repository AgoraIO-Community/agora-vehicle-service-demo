import { randomUUID } from 'node:crypto';
import { SCENARIO_KNOWLEDGE, shopHours } from './scenario-knowledge';
import type { Contact, Outcome, Review, Service, Slot } from '../types/service';

const { timeZone } = SCENARIO_KNOWLEDGE;
const day = 86400000;
const localDate = new Intl.DateTimeFormat('en-CA', { timeZone, dateStyle: 'short' });
const clock = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit' });
const label = new Intl.DateTimeFormat('en-US', {
  timeZone,
  dateStyle: 'full',
  timeStyle: 'short',
});
type Recovery = { status: 'booked' | 'pending'; reference: string } | { status: 'outcome_unknown' };
export interface Calendar {
  writable: boolean;
  slots(service: Service, date: string): Promise<Slot[]>;
  lookup(review: Review, email: string): Promise<Recovery>;
  book(review: Review, contact: Contact): Promise<{ status: Outcome; reference?: string }>;
}

export function validDate(date: string, now = Date.now()) {
  if (!date) return true;
  const ms = Date.parse(date + 'T00:00:00Z');
  const today = Date.parse(localDate.format(now) + 'T00:00:00Z');
  return (
    Number.isFinite(ms) &&
    new Date(ms).toISOString().slice(0, 10) === date &&
    ms >= today &&
    ms < today + 28 * day
  );
}

export function inShopHours(start: number, end: number) {
  const local = localDate.format(start);
  return (
    local === localDate.format(end) &&
    ![0, 6].includes(new Date(local).getUTCDay()) &&
    clock.format(start) >= shopHours.open &&
    clock.format(end) <= shopHours.close
  );
}

function eventId(service: Service) {
  const inspection = Number(process.env.CAL_INSPECTION_EVENT_TYPE_ID);
  const maintenance = Number(process.env.CAL_MAINTENANCE_EVENT_TYPE_ID);
  const id = service.id === 'inspection' ? inspection : maintenance;
  if (!Number.isSafeInteger(id) || id <= 0 || inspection === maintenance)
    throw Error('Check demo event mapping');
  return id;
}

function request(path: string, body?: unknown, signal = AbortSignal.timeout(7000)) {
  const key = process.env.CAL_API_KEY?.trim();
  if (!key) throw Error('Calendar unavailable');
  return fetch('https://api.cal.com/v2/' + path, {
    method: body ? 'POST' : 'GET',
    cache: 'no-store',
    redirect: 'error',
    headers: {
      Authorization: 'Bearer ' + key,
      'Content-Type': 'application/json',
      'cal-api-version': path.startsWith('slots?')
        ? '2024-09-04'
        : path.startsWith('bookings?')
          ? '2026-05-01'
          : '2026-02-25',
    },
    body: body ? JSON.stringify(body) : undefined,
    signal,
  });
}

function instant(raw: unknown) {
  if (typeof raw !== 'string' || !/(Z|[+-]\d\d:\d\d)$/.test(raw) || !Number.isFinite(Date.parse(raw))) {
    throw Error('Invalid provider time');
  }
  return Date.parse(raw);
}

function readReceipt(value: unknown, review: Review, email: string): Recovery {
  const b = value as {
    eventTypeId?: number;
    uid?: string;
    start?: string;
    end?: string;
    status?: string;
    attendees?: { email?: string }[];
  };
  if (
    b?.eventTypeId === eventId(review.service) &&
    typeof b.uid === 'string' &&
    /^[\w-]{1,128}$/.test(b.uid) &&
    instant(b.start) === Date.parse(review.slot.start) &&
    instant(b.end) - instant(b.start) === review.service.minutes * 60000 &&
    Array.isArray(b.attendees) &&
    b.attendees.length === 1 &&
    b.attendees[0].email?.trim().toLowerCase() === email.toLowerCase() &&
    (b.status === 'accepted' || b.status === 'pending')
  ) {
    return { status: b.status === 'accepted' ? 'booked' : 'pending', reference: b.uid };
  }
  return { status: 'outcome_unknown' };
}

// Reconcile a submitted request only. No arbitrary history or lookup by browser-supplied ID.
async function lookup(review: Review, email: string): Promise<Recovery> {
  const unknown = { status: 'outcome_unknown' } as const;
  const signal = AbortSignal.timeout(7000);
  try {
    const candidates = new Set<string>();
    for (const status of ['upcoming', 'unconfirmed']) {
      const query = new URLSearchParams({
        eventTypeId: String(eventId(review.service)),
        status,
        attendeeEmail: email,
        limit: '100',
        afterStart: new Date(Date.parse(review.slot.start) - 60000).toISOString(),
        beforeEnd: new Date(
          Date.parse(review.slot.start) + (review.service.minutes + 1) * 60000,
        ).toISOString(),
      });
      for (let page = 0; page < 3; page++) {
        const response = await request('bookings?' + query, undefined, signal);
        if (!response.ok) return unknown;
        const list = await response.json();
        if (list?.status !== 'success' || !Array.isArray(list.data)) return unknown;
        for (const row of list.data) {
          if (row?.metadata?.autoServiceRequestId !== review.id) continue;
          if (readReceipt(row, review, email).status === 'outcome_unknown') return unknown;
          candidates.add(row.uid);
        }
        if (!list.pagination?.hasMore) break;
        if (page === 2 || !list.pagination.nextCursor) return unknown;
        query.set('cursor', list.pagination.nextCursor);
      }
    }
    if (candidates.size !== 1) return unknown;
    const [uid] = candidates;
    const response = await request('bookings/' + encodeURIComponent(uid), undefined, signal);
    if (!response.ok) return unknown;
    const result = await response.json();
    if (
      result?.status !== 'success' ||
      result.data?.uid !== uid ||
      result.data?.metadata?.autoServiceRequestId !== review.id
    )
      return unknown;
    return readReceipt(result.data, review, email);
  } catch {
    return unknown;
  }
}

export const calProvider: Calendar = {
  lookup,
  get writable() {
    return process.env.CAL_ALLOW_BOOKING === 'true';
  },
  async slots(service, date) {
    const now = Date.now();
    if (!validDate(date, now)) throw Error('Invalid date');
    // Include both Boston UTC offsets, then filter on the actual local date and shop hours.
    const from = date ? Date.parse(date + 'T00:00:00-04:00') : now;
    const until = from + (date ? 25 * 3600000 : 7 * day);
    const query = new URLSearchParams({
      eventTypeId: String(eventId(service)),
      start: new Date(from).toISOString(),
      end: new Date(until).toISOString(),
      timeZone,
      format: 'range',
    });
    const response = await request('slots?' + query);
    if (!response.ok) throw Error('Calendar unavailable');
    const result = await response.json();
    if (
      result?.status !== 'success' ||
      !result.data ||
      typeof result.data !== 'object' ||
      Array.isArray(result.data)
    ) {
      throw Error('Invalid availability');
    }
    const times = new Set<number>();
    for (const group of Object.values(result.data)) {
      if (!Array.isArray(group)) throw Error('Invalid slots');
      for (const range of group) {
        const start = instant(range?.start),
          end = instant(range?.end);
        if (end - start !== service.minutes * 60000) throw Error('Check event duration');
        const local = localDate.format(start);
        if (
          start <= now ||
          start < from ||
          start >= until ||
          (date && local !== date) ||
          !inShopHours(start, end) ||
          start % 60000
        )
          continue;
        times.add(start);
      }
    }
    return [...times]
      .sort((a, b) => a - b)
      .slice(0, 8)
      .map((start) => ({
        id: randomUUID().slice(0, 12),
        start: new Date(start).toISOString(),
        label: label.format(start) + ' · ' + timeZone,
      }));
  },
  async book(review, contact) {
    if (!this.writable) return { status: 'rejected' };
    const eventTypeId = eventId(review.service);
    const { start } = review.slot;
    try {
      const response = await request('bookings', {
        eventTypeId,
        start,
        attendee: { ...contact, timeZone, language: 'en' },
        metadata: { autoServiceRequestId: review.id },
      });
      if ([400, 401, 403, 404, 409, 422].includes(response.status)) return { status: 'rejected' };
      const result = await response.json();
      if (response.ok && result?.status === 'success') return readReceipt(result.data, review, contact.email);
    } catch {
      /* A lost or malformed response may follow a successful write. */
    }
    return { status: 'outcome_unknown' };
  },
};
