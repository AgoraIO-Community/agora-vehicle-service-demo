import type { services } from '../lib/scenario-knowledge';

export type Service = (typeof services)[number];
export type Intake = { year: string; make: string; model: string; symptom: string };
export type Source = { title: string; url: string; applicability: string; excerpt: string };
export type Guidance = {
  status: 'matched' | 'unsupported' | 'unavailable' | 'urgent';
  message: string;
  source?: Source;
};
export type Slot = { id: string; start: string; label: string };
export type Contact = { name: string; email: string };
export type Review = { id: string; slot: Slot; service: Service; timeZone: string; expiresAt: number };
export type Outcome = 'booked' | 'pending' | 'outcome_unknown' | 'rejected';
export type Status =
  | 'intake'
  | Guidance['status']
  | 'searching'
  | 'slots'
  | 'no_slots'
  | 'invalid_date'
  | 'calendar_unavailable'
  | 'read_only'
  | 'contact_required'
  | 'review'
  | 'expired'
  | 'submitting'
  | Outcome;

export interface ServiceView {
  revision: number;
  status: Status;
  intake?: Intake;
  guidance?: Guidance;
  service?: Service;
  date?: string;
  slots?: Slot[];
  offerExpires?: number;
  selected?: Slot;
  review?: Review;
  reference?: string;
  canBook: boolean;
}
export interface BrowserSession {
  token: string;
  id: string;
  voiceTools: boolean;
  rtmUpdates: boolean;
  expiresAt: number;
}
export type ServiceResponse = {
  view: ServiceView;
  message?: string;
  agentMessage?: string;
  contact?: Contact;
  session?: BrowserSession;
};
