'use client';

import { ArrowUpRight, AudioLines, BookOpen, ClipboardCheck, Loader2, MapPin, Wrench } from 'lucide-react';
import { Button } from './ui/button';
import { Alert, AlertDescription } from './ui/alert';
import { UseCaseRequestLink } from './DemoFeedback';
import { SCENARIO_KNOWLEDGE, services } from '@/lib/scenario-knowledge';
import type { ScenarioPresentation } from '@/lib/presentation';
import type { Service } from '@/types/service';

export function QuickstartPreCallCard({
  scenario,
  isLoading,
  disabled = false,
  error,
  onStart,
  onBrowse,
  onBuild,
  onRequestUseCase,
}: {
  scenario: ScenarioPresentation;
  isLoading: boolean;
  disabled?: boolean;
  error: string | null;
  onStart: () => void;
  onBrowse: (service?: Service) => void;
  onBuild: React.MouseEventHandler<HTMLButtonElement>;
  onRequestUseCase: () => void;
}) {
  const busy = isLoading || disabled;
  return (
    <section className="shop-home" aria-label={scenario.name}>
      <div className="shop-hero">
        <div className="shop-identity">
          <strong><AudioLines aria-hidden="true" />{SCENARIO_KNOWLEDGE.shopName}</strong>
          <span><MapPin aria-hidden="true" />{SCENARIO_KNOWLEDGE.city}, MA</span>
        </div>
        <div className="shop-intro">
          <h2>{scenario.headline}<br /><em>{scenario.headlineAccent}</em></h2>
          <p>{scenario.summary}</p>
          <div className="shop-actions">
            <button className="shop-start" disabled={busy} aria-busy={isLoading} onClick={onStart}>
              {isLoading ? <Loader2 className="animate-spin" /> : <AudioLines />}
              {isLoading ? 'Connecting…' : scenario.startLabel}
            </button>
            <button disabled={busy} onClick={() => onBrowse()}>Use without voice</button>
          </div>
          {error && (
            <Alert role="alert">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
        </div>
      </div>
      <div className="shop-choices" aria-label="Service desk" role="group">
        <button disabled={busy} onClick={() => onBrowse()}>
          <BookOpen /><ArrowUpRight />
          <strong>Owner’s manual</strong>
          <span>Look up a warning light</span>
        </button>
        {services.map((service) => (
          <button key={service.id} disabled={busy} onClick={() => onBrowse(service)}>
            {service.id === 'inspection' ? <ClipboardCheck /> : <Wrench />}
            <ArrowUpRight />
            <strong>{service.name}</strong>
            <span>{service.minutes} minutes</span>
          </button>
        ))}
      </div>
      <footer className="shop-footer">
        <span>{scenario.boundaryShort}</span>
        <UseCaseRequestLink onOpen={onRequestUseCase} />
        <Button size="sm" variant="outline" onClick={onBuild}>Build Now</Button>
      </footer>
    </section>
  );
}
