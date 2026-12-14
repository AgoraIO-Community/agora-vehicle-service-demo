import type { ScenarioPresentation } from '@/types/presentation';
export type { ScenarioPresentation } from '@/types/presentation';

export const presentation: ScenarioPresentation = {
  "id": "vehicle-service",
  "name": "Auto Service Advisor",
  "purpose": "Check your owner’s manual or schedule a service visit.",
  "summary": "Check your owner’s manual or schedule a service visit.",
  "featuresHeading": "In this conversation",
  "features": [
    {
      "icon": "car",
      "title": "Vehicle and symptom intake"
    },
    {
      "icon": "clock",
      "title": "Shop services and live openings"
    },
    {
      "icon": "clipboardList",
      "title": "Guidance with a manual link"
    }
  ],
  "builtWith": [
    "Agora Conversational AI",
    "Agents SDK",
    "Next.js"
  ],
  "startLabel": "Talk to a service advisor",
  "boundaryShort": "Fictional shop. Calendar bookings are real when enabled.",
  "outcomes": [
    {
      "id": "helpful",
      "label": "The conversation helped"
    },
    {
      "id": "needs-guidance",
      "label": "I need more guidance"
    }
  ],
  "developer": {
    "runCommand": "pnpm install --frozen-lockfile\npnpm run doctor\npnpm run dev",
    "assistantPrompt": "Help me run the local Auto Service Advisor demo from this repository. Read README.md and RECIPE.md. Use Node.js 24 and pnpm 9.15.9. Help me configure my own Agora project in .env.local, keeping the App Certificate server-side. Run the documented local verification. For the voice check, try this request and then correct one detail: My 2023 Mazda CX-5 has a low washer fluid warning. What does the manual say? Report which checks ran.",
    "docsUrl": "https://docs.agora.io/en/ai/build/build-server-client",
    "sdkUrl": "https://github.com/AgoraIO/agora-agents-ts",
    "consoleUrl": "https://console.agora.io/",
    "cliUrl": "https://github.com/AgoraIO/cli",
    "extensionPoints": [
      {
        "title": "Change the conversation",
        "path": "lib/agent-config.ts"
      },
      {
        "title": "Choose models and voice",
        "path": "lib/runtime-profile.ts"
      },
      {
        "title": "Adapt scenario UI copy",
        "path": "lib/presentation.ts"
      }
    ],
    "createCommand": "npx agora-vehicle-service-demo@latest my-app\ncd my-app",
    "testRequest": "My 2023 Mazda CX-5 has a low washer fluid warning. What does the manual say?"
  }
};

export function getScenarioPresentation(): ScenarioPresentation { return presentation; }
