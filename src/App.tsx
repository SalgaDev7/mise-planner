// The planner's page: the week, the pantry and the shopping list, with the assistant docked at the side. The
// buttons of the page talk to the assistant through the panel's handle, so "Plan my week" asks it as if the
// visitor had typed the question. The panel sits outside the sticky header: an ancestor with a backdrop filter
// would hold a fixed panel to its own size (tensorpass/aiconnect#590).

import { useCallback, useRef, useState } from 'react';
import type { AiModuleHandle } from '@tensorpass/aiconnect-react';
import { Assistant } from './assistant.tsx';
import { AiStatus } from './components/AiStatus.tsx';
import { PantryCard } from './components/PantryCard.tsx';
import { RecipeDialog } from './components/RecipeDialog.tsx';
import { ShoppingCard } from './components/ShoppingCard.tsx';
import { WeekBoard } from './components/WeekBoard.tsx';
import { addPantry, addShopping, clearDoneShopping, removeMeal, removePantry, toggleShopping } from './kitchen.ts';
import type { KitchenStore } from './store.ts';
import { useKitchen, useLastChange } from './store.ts';

const QUICK_ASKS = [
  { label: 'Plan my week', question: 'Plan dinners for every empty day this week, using what is in my pantry first.' },
  { label: 'Use what spoils soon', question: 'What should I cook in the next two days with what spoils soon? Plan it.' },
  { label: 'Fill my shopping list', question: 'Add everything this week\'s planned meals still need to my shopping list.' },
];

export function App({ store }: { store: KitchenStore }) {
  const kitchen = useKitchen(store);
  const change = useLastChange(store);
  const assistant = useRef<AiModuleHandle>(null);
  const [panelOpen, setPanelOpen] = useState(false);
  const [recipeId, setRecipeId] = useState<string | null>(null);
  const ask = useCallback((question: string) => assistant.current?.ask(question), []);
  const openRecipe = useCallback((id: string) => setRecipeId(id), []);

  return (
    <div className={panelOpen ? 'app with-panel' : 'app'}>
      <header className="topbar">
        <a className="brand" href="./" aria-label="Mise, home">
          <span className="brand-mark" aria-hidden="true">M</span>
          <span className="brand-name">Mise</span>
        </a>
        <div className="topbar-actions">
          <AiStatus />
          <button type="button" className="primary" aria-expanded={panelOpen} onClick={() => setPanelOpen(!panelOpen)}>
            {panelOpen ? 'Close Mise' : 'Ask Mise'}
          </button>
        </div>
      </header>

      <main className="layout">
        <section className="hero" aria-labelledby="hero-title">
          <p className="eyebrow">Meal planning, on your own AI</p>
          <h1 id="hero-title">Cook the week from what’s already in your kitchen.</h1>
          <p className="lede">
            Mise reads your pantry, plans around what spoils first and fills your shopping list. It answers on your
            own ChatGPT, Claude or Gemini through AI Connect, and asks before it changes your plan.
          </p>
          <div className="quick" role="group" aria-label="Ask Mise">
            {QUICK_ASKS.map((quick) => (
              <button key={quick.label} type="button" className="quick-ask" onClick={() => ask(quick.question)}>
                {quick.label}
              </button>
            ))}
          </div>
        </section>

        <div className="columns">
          <WeekBoard kitchen={kitchen} change={change} onOpenRecipe={openRecipe} onAsk={ask}
            onRemove={(day, meal) => store.update((k) => removeMeal(k, day, meal), { target: `${day}:${meal}`, by: 'you' })} />
          <aside className="side">
            <ShoppingCard items={kitchen.shopping} change={change}
              onToggle={(index) => store.update((k) => toggleShopping(k, index), { target: 'shopping', by: 'you' })}
              onClearDone={() => store.update(clearDoneShopping, { target: 'shopping', by: 'you' })} />
            <PantryCard pantry={kitchen.pantry}
              onAdd={(name) => store.update((k) => addPantry(k, name), { target: 'pantry', by: 'you' })}
              onRemove={(name) => store.update((k) => removePantry(k, name), { target: 'pantry', by: 'you' })} />
          </aside>
        </div>

        <footer className="footer">
          <p>
            Your kitchen stays in this browser. Answers run on your own AI account through
            {' '}<a href="https://github.com/tensorpass/aiconnect" target="_blank" rel="noreferrer">AI Connect</a>:
            this site holds no AI key and pays nothing per answer.
          </p>
          <button type="button" className="link-button" onClick={() => store.reset()}>Reset the demo kitchen</button>
        </footer>
      </main>

      <Assistant ref={assistant} store={store} open={panelOpen} onOpenChange={setPanelOpen} onOpenRecipe={openRecipe} />
      <RecipeDialog recipeId={recipeId} pantry={kitchen.pantry} onClose={() => setRecipeId(null)}
        onAddMissing={(items) => {
          store.update((k) => addShopping(k, items.map((name) => ({ name }))), { target: 'shopping', by: 'you' });
          setRecipeId(null);
        }} />
    </div>
  );
}
