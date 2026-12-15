// The assistant: AI Connect's side panel, answering on the visitor's own AI account, with the kitchen's tools.
// It reads freely, and asks before it changes anything: every call that is not read only shows an approval card,
// drawn here from the kitchen's own data, except a short addition to the shopping list, which a rule lets
// through. Its search results come back as recipe cards in the conversation.

import { forwardRef, useMemo } from 'react';
import type { ReactNode } from 'react';
import type { ApprovalPolicy, ToolCall } from '@tensorpass/aiconnect';
import { AiChatPanel } from '@tensorpass/aiconnect-react';
import type { AiModuleHandle, ChatTurn } from '@tensorpass/aiconnect-react';
import { recipeById } from './data/recipes.ts';
import { coverage, isDay, isMeal, slotKey } from './kitchen.ts';
import type { KitchenStore } from './store.ts';
import type { RecipeMatch } from './tools.ts';
import { createKitchenTools } from './tools.ts';
import { RecipeTile } from './components/RecipeTile.tsx';

export const SYSTEM = `You are Mise, the cooking assistant of a weekly meal planner.
The week runs Monday to Sunday, and each day has a lunch and a dinner slot.
Call get_kitchen before you plan, so you know the pantry, the empty slots and what spoils soon.
Prefer recipes the pantry already covers, and use the items that spoil soon first.
Plan only recipes that search_recipes returned, by their id, one plan_meal call per slot.
The visitor approves each change you make to the plan, so say in one short sentence what you are about to plan.
After planning, offer to add the missing ingredients to the shopping list with add_to_shopping_list.
Keep answers short: a sentence or two, or a short list. Never invent a recipe that is not in the book.`;

// Reads run at once, since the tools say they only read. A shopping list addition of up to five items runs with no
// card; a longer one, and every change to the plan, waits for the visitor.
export const APPROVAL: ApprovalPolicy = {
  mode: 'ask',
  rules: [
    {
      tool: 'add_to_shopping_list',
      when: (args) => Array.isArray(args.items) && args.items.length <= 5,
      effect: 'allow',
    },
  ],
};

export const TOOL_LABELS: Record<string, string> = {
  get_kitchen: 'Reading your kitchen',
  search_recipes: 'Searching recipes',
  get_recipe: 'Reading the recipe',
  plan_meal: 'Planning a meal',
  remove_meal: 'Removing a meal',
  add_to_shopping_list: 'Updating your shopping list',
};

function PlanPreview({ store, call }: { store: KitchenStore; call: ToolCall }) {
  const { day, meal, recipeId } = call.arguments;
  const recipe = typeof recipeId === 'string' ? recipeById(recipeId) : undefined;
  if (!recipe || !isDay(day) || !isMeal(meal)) {
    return <p className="preview-note">This call names a slot or a recipe the planner does not know, so it would fail.</p>;
  }
  const kitchen = store.get();
  const current = kitchen.plan[slotKey(day, meal)];
  const replaced = current ? recipeById(current.recipeId) : undefined;
  const { missing } = coverage(recipe, kitchen.pantry);
  return (
    <div className="preview">
      <p className="preview-slot">{day} · {meal}</p>
      <RecipeTile recipe={recipe} compact />
      {replaced ? <p className="preview-note">Replaces <strong>{replaced.title}</strong>.</p> : null}
      <p className="preview-note">
        {missing.length ? <>Still to buy: {missing.join(', ')}.</> : 'Your pantry covers every ingredient.'}
      </p>
    </div>
  );
}

function RemovePreview({ store, call }: { store: KitchenStore; call: ToolCall }) {
  const { day, meal } = call.arguments;
  const planned = isDay(day) && isMeal(meal) ? store.get().plan[slotKey(day, meal)] : undefined;
  const recipe = planned ? recipeById(planned.recipeId) : undefined;
  return (
    <div className="preview">
      <p className="preview-slot">{String(day)} · {String(meal)}</p>
      {recipe ? <p className="preview-note">Removes <strong>{recipe.title}</strong> from the plan.</p>
        : <p className="preview-note">This slot is already empty.</p>}
    </div>
  );
}

function ShoppingPreview({ call }: { call: ToolCall }) {
  const items = Array.isArray(call.arguments.items) ? call.arguments.items as { name?: unknown; quantity?: unknown }[] : [];
  return (
    <div className="preview">
      <p className="preview-slot">{items.length} items for your shopping list</p>
      <ul className="preview-list">
        {items.map((item, index) => (
          <li key={index}>{String(item?.name ?? '')}{item?.quantity ? <span> · {String(item.quantity)}</span> : null}</li>
        ))}
      </ul>
    </div>
  );
}

export function approvalDetailsFor(store: KitchenStore) {
  return (call: ToolCall): ReactNode => {
    switch (call.name) {
      case 'plan_meal':
        return <PlanPreview store={store} call={call} />;
      case 'remove_meal':
        return <RemovePreview store={store} call={call} />;
      case 'add_to_shopping_list':
        return <ShoppingPreview call={call} />;
      default:
        return undefined;
    }
  };
}

function matchesOf(result: string | null): RecipeMatch[] {
  if (!result) {
    return [];
  }
  try {
    const value: unknown = JSON.parse(result);
    return Array.isArray(value) ? value.filter((entry): entry is RecipeMatch => typeof entry?.id === 'string') : [];
  } catch {
    return [];
  }
}

export function toolResultsFor(onOpenRecipe: (id: string) => void) {
  return (turn: ChatTurn): ReactNode => {
    const seen = new Set<string>();
    const matches = turn.tools
      .filter((activity) => activity.call.name === 'search_recipes')
      .flatMap((activity) => matchesOf(activity.result))
      .filter((match) => !seen.has(match.id) && seen.add(match.id))
      .slice(0, 4);
    if (!matches.length) {
      return null;
    }
    return (
      <div className="found" aria-label="Recipes found">
        {matches.map((match) => {
          const recipe = recipeById(match.id);
          return recipe ? (
            <button key={match.id} type="button" className="found-card" onClick={() => onOpenRecipe(match.id)}>
              <RecipeTile recipe={recipe} compact />
              <span className="found-cover">{match.pantryCovers} in your pantry</span>
            </button>
          ) : null;
        })}
      </div>
    );
  };
}

interface AssistantProps {
  store: KitchenStore;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onOpenRecipe: (id: string) => void;
}

export const Assistant = forwardRef<AiModuleHandle, AssistantProps>(function Assistant(
  { store, open, onOpenChange, onOpenRecipe }, ref,
) {
  const tools = useMemo(() => createKitchenToolsOnce(store), [store]);
  const approvalDetails = useMemo(() => approvalDetailsFor(store), [store]);
  const renderToolResults = useMemo(() => toolResultsFor(onOpenRecipe), [onOpenRecipe]);
  return (
    <AiChatPanel
      ref={ref}
      system={SYSTEM}
      tools={tools}
      approval={APPROVAL}
      approvalDetails={approvalDetails}
      renderToolResults={renderToolResults}
      toolLabels={TOOL_LABELS}
      title="Mise"
      intro="What are we cooking this week?"
      placeholder="Ask Mise to plan, swap or shop…"
      suggestions={[
        'Plan dinners for the empty days, using my pantry first',
        'What should I cook before the salmon spoils?',
        'Add what I am missing for this week to my list',
      ]}
      open={open}
      onOpenChange={onOpenChange}
      hideLauncher
      credit
    />
  );
});

// One tool source per store, so the panel keeps the same source across renders.
const sources = new WeakMap<KitchenStore, ReturnType<typeof createKitchenTools>>();
function createKitchenToolsOnce(store: KitchenStore) {
  let source = sources.get(store);
  if (!source) {
    source = createKitchenTools(store);
    sources.set(store, source);
  }
  return source;
}
