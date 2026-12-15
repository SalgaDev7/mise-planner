# Mise · plan the week on your own AI

Mise is a weekly meal planner with an assistant that **runs on the visitor's own AI account** (ChatGPT, Claude,
Gemini, Grok, OpenRouter or an API key) through [AI Connect](https://github.com/tensorpass/aiconnect). The site
holds no provider key and pays nothing per answer.

The assistant doesn't just chat. It **operates the app**: it reads your pantry, plans meals around what spoils first,
and fills your shopping list, and you watch the boards change. Every change to your plan **waits for your approval**
on a card that shows the actual recipe and slot, drawn from the app's own data.

> Built for the TensorPass evaluation, Task 3: "Build a project with AI Connect".

## What it shows about AI Connect

| AI Connect feature | Where Mise uses it |
| --- | --- |
| **Visitor-paid AI, no keys** | One `AiConnect` client and `AiConnectProvider` ([`src/main.tsx`](src/main.tsx)). The visitor connects AI Wallet, or signs in to OpenRouter in the page. |
| **Site tools with no server** | An in-page `ToolSource` over the kitchen ([`src/tools.ts`](src/tools.ts)): `get_kitchen`, `search_recipes`, `get_recipe`, `plan_meal`, `remove_meal`, `add_to_shopping_list`. The whole app is static. |
| **Tool approval with rules** | `approval={{ mode: 'ask', rules: [...] }}` ([`src/assistant.tsx`](src/assistant.tsx)). Reads run at once (`readOnlyHint`). Changes to the plan show a card. A shopping list addition of up to five items is let through by a `when` rule; a longer one shows a card. |
| **Approval cards in the app's voice** | `approvalDetails` draws *"Tuesday · dinner — Miso-glazed salmon — your pantry covers every ingredient"* instead of raw arguments. |
| **Rich results in the conversation** | `renderToolResults` turns `search_recipes` results into recipe cards that open the recipe. |
| **The app drives the chat** | The panel's `ref` handle (`ask`): "Plan my week", "Use what spoils soon" and every empty slot's "Ask Mise" send a question to the assistant. |
| **Connection state** | `useAiConnect().state` shows "On your ChatGPT" (or Claude, Gemini…) in the header, or a button that opens AI Connect's connect window. |
| **Theming** | The `--aic-*` tokens restyle the panel, the connect window and the approval cards to match Mise ([`src/styles.css`](src/styles.css)). |

## How it works

```mermaid
sequenceDiagram
    participant You
    participant Mise as Mise (page + AI Connect SDK)
    participant Wallet as Your AI account (AI Wallet / OpenRouter)
    You->>Mise: "Plan my week"
    Mise->>Wallet: conversation + kitchen tools
    Wallet-->>Mise: call get_kitchen, search_recipes
    Mise->>Mise: run the read-only tools on the kitchen
    Mise->>Wallet: tool results
    Wallet-->>Mise: call plan_meal(Tuesday, dinner, miso-salmon)
    Mise->>You: approval card with the recipe and the slot
    You->>Mise: Approve
    Mise->>Mise: plan_meal updates the board (it lights up)
    Mise->>Wallet: tool result
    Wallet-->>Mise: "Done: miso-glazed salmon is on Tuesday."
```

The kitchen (pantry, plan and shopping list) lives in the browser's `localStorage`. The tools and the visitor's own
edits go through the same pure functions in [`src/kitchen.ts`](src/kitchen.ts).

## The integration, in short

```tsx
// src/main.tsx: one client for the page
const client = new AiConnect(siteKey ? { siteKey } : {});

<AiConnectProvider client={client} locale="en">
  <App store={store} />
</AiConnectProvider>
```

```tsx
// src/assistant.tsx: the assistant
<AiChatPanel
  ref={ref}                                  // the page's buttons call ref.current.ask(question)
  system={SYSTEM}
  tools={createKitchenTools(store)}          // an in-page ToolSource: listTools + callTool
  approval={{
    mode: 'ask',
    rules: [{ tool: 'add_to_shopping_list', when: (args) => Array.isArray(args.items) && args.items.length <= 5, effect: 'allow' }],
  }}
  approvalDetails={approvalDetailsFor(store)} // recipe card, slot, what it replaces, what's still to buy
  renderToolResults={toolResultsFor(openRecipe)}
  toolLabels={TOOL_LABELS}
  open={open} onOpenChange={setOpen} hideLauncher
  credit
/>
```

Each tool checks its own arguments (day, meal, recipe id, list items), since the model may send anything. A refusal
reaches the model as a tool error it can correct, and leaves the kitchen unchanged.

The panel is rendered outside the sticky, blurred header on purpose. In AI Connect 0.1.23, a `backdrop-filter` or
`transform` on an ancestor of the panel holds it to that ancestor's size
([tensorpass/aiconnect#590](https://github.com/tensorpass/aiconnect/issues/590)).

## Run it

You need Node.js 22.18 or later.

```bash
npm install
npm run dev        # http://localhost:5173
```

To try the assistant, connect an AI account:

- **AI Wallet** for [Chrome](https://chromewebstore.google.com/detail/ai-wallet/gkmgamdkmlidbjfmheeghkcjdofdafge)
  or [Firefox](https://addons.mozilla.org/en-US/firefox/addon/ai-wallet/), or the
  [TensorPass app](https://apps.apple.com/app/tensorpass/id6840627315) on iPhone and iPad, then connect ChatGPT,
  Claude, Gemini, Grok, OpenRouter or an API key in it; or
- **OpenRouter**, offered in the panel to visitors without the wallet.

Without any AI connected, the planner still works by hand: the pantry, the shopping list, removing meals and the
recipe pages.

### Configuration

| Variable | Required | What it does |
| --- | --- | --- |
| `VITE_TENSORPASS_SITE_KEY` | No | A TensorPass site key, which is **public**. It adds the TensorPass plan to the sign-ins offered to visitors without AI Wallet. Create one with `npx @tensorpass/aiconnect site-key your-domain.example`. See [`.env.example`](.env.example). |

There are no secrets. The visitor's credentials never reach Mise: they stay in AI Wallet or in the visitor's own
sign-in.

### Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Vite's dev server |
| `npm run build` | Typecheck, then a static build in `dist/` (relative paths, so it runs from any folder) |
| `npm run typecheck` | TypeScript, strict |
| `npm test` | Unit tests of the kitchen rules and the tools (Node's test runner) |
| `npm run e2e` | Browser tests with Playwright (run `npx playwright install chromium` once) |

## Tests

- **Unit tests** ([`src/tools.test.ts`](src/tools.test.ts), 13 tests): ingredient matching ("rice" does not count as
  "rice vinegar"), ranking recipes by pantry coverage and what spoils soon, every tool's argument checks, the
  changes the write tools make, and reading back a stored kitchen of the wrong shape.
- **Browser tests** ([`e2e/planner.e2e.ts`](e2e/planner.e2e.ts), 9 tests):
  - approving a plan change through the custom card
  - declining one, which leaves the plan unchanged
  - the shopping list rule: a small addition runs with no card, a large one shows a card
  - recipe cards from a search, opening a recipe
  - a failed answer
  - a visitor with no AI connected
  - the kitchen kept across a reload, and the reset
  - adding missing ingredients from a recipe
  - the layout on a phone

  In these tests the AI Connect client, its tool loop, its guards and its approval cards are real. Only the model's
  answers are scripted, by playing TensorPass's gateway as the SDK's own end-to-end tests do
  ([`e2e/playedGateway.ts`](e2e/playedGateway.ts)).

**Not covered by the automated tests:** a conversation with a real model through a real AI Wallet or OpenRouter
account. Try that by hand with an account connected, as described above.

## Deploy

The build is a static site. [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) runs the audit,
typecheck, unit tests and browser tests, then publishes `dist/` to GitHub Pages. To use it, turn Pages on with
"GitHub Actions" as the source. Any static host works the same way: `npm run build`, then serve `dist/`.

AI Wallet works on `https://` pages and on `http://localhost`.

## Project structure

```
src/
  main.tsx              AI Connect client and provider
  App.tsx               page layout; buttons that ask the assistant
  assistant.tsx         AiChatPanel: system prompt, tools, approval policy, approval cards, result cards
  tools.ts              the in-page ToolSource and each tool's checks
  kitchen.ts            the kitchen's rules as pure functions
  store.ts              the page's kitchen, saved in localStorage
  data/recipes.ts       18 original recipes
  components/           week board, pantry, shopping list, recipe dialog, AI status
e2e/                    Playwright tests and the played gateway
```

## Limitations

- English only, light theme only.
- The recipe book is a fixed set of 18 recipes bundled with the app.
- The kitchen is kept per browser; there are no accounts or sync.

## License

Apache License 2.0. See [LICENSE](LICENSE) and [NOTICE](NOTICE).
