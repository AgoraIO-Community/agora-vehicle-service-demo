import type { Guidance, Intake } from '../types/service';
import { vehicles } from './scenario-knowledge';

const title = 'Inspecting Washer Fluid Level';
const passages = [
  'Add washer fluid under any of the following conditions.',
  'The Low Washer Fluid Level Warning Indication/Warning Light (if equipped) turns on.',
  'In cold weather, always use washer fluid with anti-freeze protection.',
  'Using radiator antifreeze as washer fluid is dangerous.',
];
const unsupported: Guidance = {
  status: 'unsupported',
  message: 'No matching manual guidance for this vehicle and issue. You can request a shop inspection.',
};
const unavailable: Guidance = {
  status: 'unavailable',
  message: 'I could not verify the manual right now. You can request a shop inspection.',
};

async function readManual(url: string) {
  const response = await fetch(url, {
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(4500),
  });
  if (!response.ok || !response.body || !response.headers.get('content-type')?.includes('text/html'))
    return '';
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let text = '',
    size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return text + decoder.decode();
      size += value.byteLength;
      if (size > 96 * 1024) return '';
      text += decoder.decode(value, { stream: true });
    }
  } finally {
    await reader.cancel();
  }
}

// The index chooses one public URL. No caller-controlled path, query or page text reaches the model.
export async function searchGuidance(input: Intake): Promise<Guidance> {
  if (
    /\b(brakes? (?:fail\w*|gone|(?:won.t|don.t|do not|stopped|aren.t|not) work\w*)|brake failure|no brakes?|can(?:.t|not) (?:brake|stop|steer)|lost (?:my )?(?:brakes?|braking|steering)|smoke|fire|fuel leak|smell (?:of )?(?:gas|fuel))\b/i.test(
      input.symptom,
    )
  ) {
    return {
      status: 'urgent',
      message:
        'Do not continue driving. Get to safety and contact roadside assistance or emergency services if in immediate danger.',
    };
  }
  const key = (value: string) => value.toLowerCase().replace(/[- ]/g, '');
  const vehicle = vehicles.find(
    (v) =>
      v.year === input.year &&
      v.make.toLowerCase() === input.make.toLowerCase() &&
      (key(v.model) === key(input.model) || (v.model === 'Mazda3' && input.model === '3')),
  );
  if (
    !vehicle ||
    !/\b(?:washer|wiper)[ -]fluid\b/i.test(input.symptom) ||
    !/\b(low|warning|refill|top[ -]?up|add|empty|level)\b/i.test(input.symptom) ||
    /\b(leak\w*|pump|broken|repair|brakes?|engine|steering|airbag|oil|overheat\w*)\b/i.test(input.symptom)
  )
    return unsupported;
  const url =
    'https://www.mazdausa.com/static/manuals/' +
    vehicle.year +
    '/' +
    vehicle.model.toLowerCase() +
    '/contents/07030901.html';
  try {
    const html = await readManual(url);
    const matches = Object.entries({
      Modelyear: vehicle.year,
      ModelName: vehicle.model,
      Market: 'USA',
      'DC.Title': title,
    }).every(([name, value]) => html.includes('<meta name="' + name + '" content="' + value + '">'));
    const paragraphs = [...html.matchAll(/<p class="p">([^<]{1,1000})<\/p>/g)].map((m) => m[1]);
    if (!matches || !passages.every((line) => paragraphs.some((p) => p.includes(line)))) return unavailable;
    return {
      status: 'matched',
      message:
        'Mazda says to add windshield washer fluid when this warning appears. Use freeze-protected washer fluid in cold weather. Never use radiator antifreeze.',
      source: {
        title,
        url,
        applicability:
          vehicle.year +
          (vehicle.model === 'Mazda3' ? ' ' : ' Mazda ') +
          vehicle.model +
          ' · US owner’s manual',
        excerpt: passages.join(' … '),
      },
    };
  } catch {
    return unavailable;
  }
}
