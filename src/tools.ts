// The kitchen's tools, as an AI Connect ToolSource that runs in the page: no MCP server, since the plan lives in
// the visitor's browser. The visitor's own model reads the kitchen and the recipes with the read only tools,
// which AI Connect runs at once, and changes the plan or the shopping list with the others, which wait for the
// visitor's approval under the policy in assistant.tsx. Each tool checks its own arguments: the model may send
// anything, and a refusal reaches it as a tool error it can correct.

import type { ToolDefinition, ToolSource } from '@tensorpass/aiconnect';
import { RECIPES, recipeById } from './data/recipes.ts';
import type { RecipeTag } from './data/recipes.ts';
import {
  addShopping, coverage, DAYS, emptySlots, isDay, isMeal, MEALS, planMeal, removeMeal, slotKey,
} from './kitchen.ts';
import type { KitchenStore } from './store.ts';

const TAGS: RecipeTag[] = ['vegetarian', 'vegan', 'quick', 'high-protein', 'comfort', 'light', 'batch'];
const MAX_RESULTS = 8;
const MAX_SHOPPING_ITEMS = 20;

export const TOOL_DEFINITIONS: ToolDefinition[] = [
  {
    name: 'get_kitchen',
    title: 'Read the kitchen',
    description: 'Reads the pantry (with the days left before items spoil), the week\'s meal plan with its empty '
      + 'slots, and the shopping list. Call it first to know what the visitor has and has planned.',
    annotations: { readOnlyHint: true },
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'search_recipes',
    title: 'Search recipes',
    description: 'Searches the recipe book. Results are ranked by how much of each recipe the pantry already '
      + 'covers, then by how many soon-to-spoil items it uses. Each result lists the ingredients still missing.',
    annotations: { readOnlyHint: true },
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Words to find in the title, description or ingredients.' },
        maxMinutes: { type: 'number', description: 'The longest cooking time, in minutes.' },
        tags: { type: 'array', items: { type: 'string', enum: TAGS }, description: 'Every tag a result must have.' },
        limit: { type: 'number', description: `How many results, at most ${MAX_RESULTS}. 5 when left out.` },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'get_recipe',
    title: 'Read a recipe',
    description: 'Reads one recipe in full: ingredients with amounts, steps, time and servings.',
    annotations: { readOnlyHint: true },
    inputSchema: {
      type: 'object',
      properties: { recipeId: { type: 'string', description: 'The id search_recipes returned.' } },
      required: ['recipeId'],
      additionalProperties: false,
    },
  },
  {
    name: 'plan_meal',
    title: 'Plan a meal',
    description: 'Puts a recipe in one slot of the week\'s plan, replacing what the slot held. The visitor '
      + 'approves each call.',
    inputSchema: {
      type: 'object',
      properties: {
        day: { type: 'string', enum: [...DAYS] },
        meal: { type: 'string', enum: [...MEALS] },
        recipeId: { type: 'string', description: 'The id search_recipes returned.' },
      },
      required: ['day', 'meal', 'recipeId'],
      additionalProperties: false,
    },
  },
  {
    name: 'remove_meal',
    title: 'Remove a meal',
    description: 'Empties one slot of the week\'s plan. The visitor approves each call.',
    annotations: { destructiveHint: true },
    inputSchema: {
      type: 'object',
      properties: { day: { type: 'string', enum: [...DAYS] }, meal: { type: 'string', enum: [...MEALS] } },
      required: ['day', 'meal'],
      additionalProperties: false,
    },
  },
  {
    name: 'add_to_shopping_list',
    title: 'Add to the shopping list',
    description: 'Adds items to the shopping list. An item already on it takes the new quantity. Up to five items '
      + 'are added at once; a longer list waits for the visitor\'s approval.',
    inputSchema: {
      type: 'object',
      properties: {
        items: {
          type: 'array',
          minItems: 1,
          maxItems: MAX_SHOPPING_ITEMS,
          items: {
            type: 'object',
            properties: { name: { type: 'string' }, quantity: { type: 'string' } },
            required: ['name'],
            additionalProperties: false,
          },
        },
      },
      required: ['items'],
      additionalProperties: false,
    },
  },
];

class ToolInputError extends Error {}

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function dayAndMeal(args: Record<string, unknown>) {
  if (!isDay(args.day)) {
    throw new ToolInputError(`"day" must be one of ${DAYS.join(', ')}.`);
  }
  if (!isMeal(args.meal)) {
    throw new ToolInputError('"meal" must be "lunch" or "dinner".');
  }
  return { day: args.day, meal: args.meal };
}

function recipeOf(value: unknown) {
  const recipe = typeof value === 'string' ? recipeById(value) : undefined;
  if (!recipe) {
    throw new ToolInputError(`There is no recipe with the id ${JSON.stringify(value)}. Use an id search_recipes returned.`);
  }
  return recipe;
}

function readKitchen(store: KitchenStore) {
  const kitchen = store.get();
  return {
    pantry: kitchen.pantry,
    plan: Object.entries(kitchen.plan).map(([key, planned]) => {
      const [day, meal] = key.split(':');
      return { day, meal, recipeId: planned!.recipeId, title: recipeById(planned!.recipeId)?.title };
    }),
    emptySlots: emptySlots(kitchen).map((key) => {
      const [day, meal] = key.split(':');
      return { day, meal };
    }),
    shoppingList: kitchen.shopping.filter((entry) => !entry.done).map(({ name, quantity }) => ({ name, quantity })),
  };
}

export interface RecipeMatch {
  id: string;
  title: string;
  minutes: number;
  tags: RecipeTag[];
  pantryCovers: string;
  missing: string[];
  usesExpiring: string[];
}

export function searchRecipes(store: KitchenStore, args: Record<string, unknown>): RecipeMatch[] {
  const query = text(args.query)?.toLowerCase();
  const maxMinutes = typeof args.maxMinutes === 'number' && args.maxMinutes > 0 ? args.maxMinutes : undefined;
  const tags = Array.isArray(args.tags) ? args.tags.filter((tag): tag is RecipeTag => TAGS.includes(tag)) : [];
  const limit = typeof args.limit === 'number' && args.limit >= 1 ? Math.min(Math.floor(args.limit), MAX_RESULTS) : 5;
  const { pantry } = store.get();
  return RECIPES
    .filter((recipe) => !maxMinutes || recipe.minutes <= maxMinutes)
    .filter((recipe) => tags.every((tag) => recipe.tags.includes(tag)))
    .filter((recipe) => !query || query.split(/\s+/).every((word) => [
      recipe.title, recipe.blurb, recipe.tags.join(' '), ...recipe.ingredients.map((entry) => entry.item),
    ].join(' ').toLowerCase().includes(word)))
    .map((recipe) => ({ recipe, cover: coverage(recipe, pantry) }))
    .sort((a, b) => (b.cover.have.length / b.recipe.ingredients.length) - (a.cover.have.length / a.recipe.ingredients.length)
      || b.cover.usesExpiring.length - a.cover.usesExpiring.length
      || a.recipe.minutes - b.recipe.minutes)
    .slice(0, limit)
    .map(({ recipe, cover }) => ({
      id: recipe.id,
      title: recipe.title,
      minutes: recipe.minutes,
      tags: recipe.tags,
      pantryCovers: `${cover.have.length} of ${recipe.ingredients.length} ingredients`,
      missing: cover.missing,
      usesExpiring: cover.usesExpiring,
    }));
}

function shoppingItems(value: unknown): { name: string; quantity?: string }[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw new ToolInputError('"items" must be a list of at least one { name, quantity? }.');
  }
  if (value.length > MAX_SHOPPING_ITEMS) {
    throw new ToolInputError(`Add at most ${MAX_SHOPPING_ITEMS} items at once.`);
  }
  return value.map((entry: unknown) => {
    const item = entry as { name?: unknown; quantity?: unknown } | null;
    const name = text(item?.name);
    if (!name) {
      throw new ToolInputError('Each item needs a "name".');
    }
    return { name: name.slice(0, 60), quantity: text(item?.quantity)?.slice(0, 30) };
  });
}

export function runTool(store: KitchenStore, name: string, args: Record<string, unknown>): unknown {
  switch (name) {
    case 'get_kitchen':
      return readKitchen(store);
    case 'search_recipes': {
      const results = searchRecipes(store, args);
      return results.length ? results : { results: [], note: 'No recipe matches. Try fewer filters.' };
    }
    case 'get_recipe':
      return recipeOf(args.recipeId);
    case 'plan_meal': {
      const { day, meal } = dayAndMeal(args);
      const recipe = recipeOf(args.recipeId);
      const replaced = store.get().plan[slotKey(day, meal)];
      store.update((kitchen) => planMeal(kitchen, day, meal, recipe.id, 'assistant'),
        { target: slotKey(day, meal), by: 'assistant' });
      const missing = coverage(recipe, store.get().pantry).missing;
      return {
        planned: `${recipe.title} on ${day} for ${meal}`,
        replaced: replaced ? recipeById(replaced.recipeId)?.title : undefined,
        stillMissing: missing,
      };
    }
    case 'remove_meal': {
      const { day, meal } = dayAndMeal(args);
      const removed = store.get().plan[slotKey(day, meal)];
      if (!removed) {
        return { removed: null, note: `${day} ${meal} was already empty.` };
      }
      store.update((kitchen) => removeMeal(kitchen, day, meal), { target: slotKey(day, meal), by: 'assistant' });
      return { removed: recipeById(removed.recipeId)?.title, from: `${day} ${meal}` };
    }
    case 'add_to_shopping_list': {
      const items = shoppingItems(args.items);
      store.update((kitchen) => addShopping(kitchen, items), { target: 'shopping', by: 'assistant' });
      return { added: items.map((item) => item.name), listLength: store.get().shopping.filter((e) => !e.done).length };
    }
    default:
      throw new ToolInputError(`There is no tool named "${name}".`);
  }
}

export function createKitchenTools(store: KitchenStore): ToolSource {
  return {
    listTools: async () => TOOL_DEFINITIONS,
    callTool: async (name, args) => JSON.stringify(runTool(store, name, args)),
  };
}
