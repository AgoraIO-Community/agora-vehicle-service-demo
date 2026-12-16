import type { LlmTool } from 'agora-agents';
import { services } from './scenario-knowledge';

export function getScenarioTools(
  token?: string,
  origin = process.env.AGENT_TOOL_SERVER_URL?.trim(),
  canBook = false,
): LlmTool[] {
  if (!origin || !token) return [];
  const url = URL.parse(origin);
  if (!url || url.protocol !== 'https:' || url.href !== url.origin + '/') {
    throw Error('AGENT_TOOL_SERVER_URL must be a public HTTPS origin without credentials or a path.');
  }
  const endpoint = url.origin + '/api/service';
  function tool(name: string, description: string, properties: Record<string, unknown>): LlmTool {
    const required = Object.keys(properties);
    return {
      type: 'function',
      function: {
        name,
        description,
        parameters: { type: 'object', properties, required, additionalProperties: false },
      },
      server: {
        method: 'POST',
        url: endpoint,
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: { action: name, ...Object.fromEntries(required.map((key) => [key, '{{args.' + key + '}}'])) },
      },
    };
  }
  const string = { type: 'string' };
  const lookups = [
    tool(
      'search_vehicle_guidance',
      'Required first step for every vehicle or service request. Record the vehicle and reason for the visit, including preventive service. Only cite an exact US manual match.',
      {
        year: { ...string, pattern: '^(19|20)[0-9]{2}$' },
        make: string,
        model: string,
        symptom: {
          ...string,
          maxLength: 240,
          description: 'Reason for visit. Include any reported symptoms. For maintenance alone use "routine maintenance".',
        },
      },
    ),
    tool(
      'list_service_options',
      canBook
        ? 'Read the shop catalog and current state. For unresolved or pending bookings, check the original provider result without resubmitting.'
        : 'Read the catalog and current state. This call only supports checking availability.',
      {},
    ),
    tool(
      'find_service_slots',
      canBook
        ? 'Check Cal for the chosen service. This replaces the previous offer and review.'
        : 'Read-only availability. State up to two openings, say booking is disabled, then stop.',
      {
        service: { ...string, enum: services.map((s) => s.id) },
        date: {
          ...string,
          description: 'Boston YYYY-MM-DD within 28 days, or an empty string for the next week.',
        },
      },
    ),
  ];
  if (!canBook) return lookups;
  return [
    ...lookups,
    tool(
      'prepare_service_booking',
      'Required before asking to confirm. Select a current slot by ID. Send empty name and email until supplied. With both fields, recheck availability and return a new review. Never books.',
      {
        slotId: string,
        name: string,
        email: { ...string, description: 'Email address with @ and dots, no spaces. Leave empty if unknown.' },
      },
    ),
    tool(
      'confirm_service_booking',
      'Answer the exact current review after read-back. Only confirm on a new explicit unconditional authorization. A correction, refusal or uncertain answer never authorizes a write.',
      {
        reviewId: string,
        decision: { ...string, enum: ['confirm', 'change', 'decline', 'unclear'] },
      },
    ),
  ];
}
