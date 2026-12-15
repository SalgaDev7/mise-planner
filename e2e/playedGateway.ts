// TensorPass's gateway as these tests play it, for a visitor who signed in with the TensorPass plan on an earlier
// visit. Adapted from apps/demo/e2e/playedGateway.ts of tensorpass/aiconnect (Apache License 2.0). The page's AI
// Connect client, its conversation loop, its guards and its approval cards all run for real; only the model's
// answers come from the test's script, which answers each request with text or tool calls.

import type { BrowserContext, Page, Route } from '@playwright/test';

export const GATEWAY = 'https://plan.tensorpass.app';
const CORS = {
  'access-control-allow-origin': 'http://localhost:4625',
  'access-control-allow-headers': 'authorization, content-type, http-referer, x-title, x-tensorpass-dev-id',
  'access-control-allow-methods': 'GET, POST',
};

export interface PlayedMessage {
  role: string;
  content: unknown;
  tool_call_id?: string;
}

export interface PlayedRequest {
  messages: PlayedMessage[];
}

export interface PlayedCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}

export type PlayedAnswer = string | { text?: string; calls: PlayedCall[] };

const event = (delta: unknown, finishReason: string | null) => (
  `data: ${JSON.stringify({ choices: [{ delta, finish_reason: finishReason }] })}\n\n`
);

function streamed(answer: PlayedAnswer): string {
  if (typeof answer === 'string') {
    return `${event({ content: answer }, 'stop')}data: [DONE]\n\n`;
  }
  const toolCalls = answer.calls.map((call, index) => ({
    index, id: call.id, type: 'function', function: { name: call.name, arguments: JSON.stringify(call.arguments) },
  }));
  const opening = answer.text ? event({ content: answer.text }, null) : '';
  return `${opening}${event({ tool_calls: toolCalls }, 'tool_calls')}data: [DONE]\n\n`;
}

export interface Played {
  // Every request the page sent the model, in order.
  requests: PlayedRequest[];
}

export async function playGateway(context: BrowserContext, script: (request: PlayedRequest) => PlayedAnswer,
  { failChat = false } = {}): Promise<Played> {
  const played: Played = { requests: [] };
  await context.route(`${GATEWAY}/**`, (route: Route) => {
    const { pathname } = new URL(route.request().url());
    if (route.request().method() === 'OPTIONS') {
      return route.fulfill({ status: 204, headers: CORS });
    }
    if (pathname === '/_plan/web/subscription') {
      return route.fulfill({ headers: CORS, json: { status: 'active', plans: [] } });
    }
    if (pathname !== '/v1/chat/completions') {
      return route.fulfill({ headers: CORS, json: {} });
    }
    if (failChat) {
      return route.fulfill({ status: 500, headers: CORS, json: { error: { type: 'server_error', message: 'The gateway failed.' } } });
    }
    const request = route.request().postDataJSON() as PlayedRequest;
    played.requests.push(request);
    return route.fulfill({ headers: { ...CORS, 'content-type': 'text/event-stream' }, body: streamed(script(request)) });
  });
  return played;
}

// The visitor's TensorPass sign in from an earlier visit, put in the site's storage once per tab.
export async function signedIn(page: Page) {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('e2e-seeded')) {
      sessionStorage.setItem('e2e-seeded', '1');
      localStorage.setItem('aiconnect:web-account', JSON.stringify({
        account: 'tensorpass', accessToken: 'tpp-1', refreshToken: 'tpr-1', expiresAt: Date.now() + 600_000,
      }));
    }
  });
}

// The text of the last message of a request, and whether it is a tool result.
export function lastMessage(request: PlayedRequest): { role: string; text: string } {
  const last = request.messages[request.messages.length - 1];
  const text = typeof last.content === 'string' ? last.content : JSON.stringify(last.content);
  return { role: last.role, text };
}
