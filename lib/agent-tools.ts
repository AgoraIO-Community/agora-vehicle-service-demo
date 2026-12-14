import type { LlmTool } from 'agora-agents';
import { services } from './scenario-knowledge';

export function getScenarioTools(
  token?: string,
  origin = process.env.AGENT_TOOL_SERVER_URL?.trim(),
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
  return [
    tool(
      'search_vehicle_guidance',
      'Commit year, make, model and brief symptom. Call for every completed or corrected intake, including complex issues. Only cite the returned exact US manual match.',
      {
        year: { ...string, pattern: '^(19|20)[0-9]{2}$' },
        make: string,
        model: string,
        symptom: { ...string, maxLength: 240 },
      },
    ),
    tool(
      'list_service_options',
      'Read the shop catalog and current state. For unresolved or pending bookings, check the original provider result without resubmitting.',
      {},
    ),
    tool(
      'find_service_slots',
      'Check Cal for the chosen service. This replaces the previous offer and review.',
      {
        service: { ...string, enum: services.map((s) => s.id) },
        date: {
          ...string,
          description: 'Boston YYYY-MM-DD within 28 days, or an empty string for the next week.',
        },
      },
    ),
    tool(
      'prepare_service_booking',
      'Select a current slot by ID. Send empty name and email until supplied. With both fields, recheck availability and return a new review. Never books.',
      {
        slotId: string,
        name: string,
        email: string,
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
