// The kitchen the planner keeps: what is in the pantry, the week's plan of lunches and dinners, and the shopping
// list. Every change is a plain function from one kitchen to the next, so the visitor's own edits and the
// assistant's tools go through the same rules, and the tests read them without a browser.

import { RECIPES, recipeById } from './data/recipes.ts';
import type { Recipe } from './data/recipes.ts';

export const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;
export const MEALS = ['lunch', 'dinner'] as const;
export type Day = (typeof DAYS)[number];
export type Meal = (typeof MEALS)[number];
export type SlotKey = `${Day}:${Meal}`;

export interface PantryItem {
  name: string;
  // Days left before it should be used, when it spoils.
  expiresInDays?: number;
}

export interface ShoppingItem {
  name: string;
  quantity?: string;
  done: boolean;
}

export interface PlannedMeal {
  recipeId: string;
  by: 'you' | 'assistant';
}

export interface Kitchen {
  pantry: PantryItem[];
  plan: Partial<Record<SlotKey, PlannedMeal>>;
  shopping: ShoppingItem[];
}

export const slotKey = (day: Day, meal: Meal): SlotKey => `${day}:${meal}`;

export function isDay(value: unknown): value is Day {
  return typeof value === 'string' && (DAYS as readonly string[]).includes(value);
}

export function isMeal(value: unknown): value is Meal {
  return typeof value === 'string' && (MEALS as readonly string[]).includes(value);
}

// One spelling for an ingredient: lower case, single spaces, and the plural of the last word dropped, so
// "Eggs", "egg" and "2 eggs" in a pantry all meet "eggs" in a recipe.
export function ingredientKey(name: string): string {
  const words = name.toLowerCase().replace(/[^a-z\s]/g, ' ').split(/\s+/).filter(Boolean);
  const last = words.pop() ?? '';
  const singular = last.endsWith('oes') ? last.slice(0, -2) : last.replace(/(?<!s)s$/, '');
  return [...words, singular].join(' ');
}

// Whether a pantry item covers a recipe's ingredient: the same item, or a more particular one of the same thing,
// such as "cherry tomatoes" for "tomatoes". The last word names the thing, so "rice" does not cover "rice vinegar"
// and "rice vinegar" does not cover "rice", and "tomatoes" does not cover "chopped tomatoes", which may be canned.
export function covers(pantryName: string, ingredient: string): boolean {
  const have = ingredientKey(pantryName);
  const need = ingredientKey(ingredient);
  return Boolean(have && need) && (have === need || have.endsWith(` ${need}`));
}

export interface Coverage {
  have: string[];
  missing: string[];
  // Pantry items that spoil within three days and that the recipe uses.
  usesExpiring: string[];
}

export const SOON_DAYS = 3;

export function coverage(recipe: Recipe, pantry: PantryItem[]): Coverage {
  const have: string[] = [];
  const missing: string[] = [];
  const usesExpiring = new Set<string>();
  for (const { item } of recipe.ingredients) {
    const found = pantry.find((entry) => covers(entry.name, item));
    if (found) {
      have.push(item);
      if (found.expiresInDays !== undefined && found.expiresInDays <= SOON_DAYS) {
        usesExpiring.add(found.name);
      }
    } else {
      missing.push(item);
    }
  }
  return { have, missing, usesExpiring: [...usesExpiring] };
}

export function planMeal(kitchen: Kitchen, day: Day, meal: Meal, recipeId: string, by: PlannedMeal['by']): Kitchen {
  if (!recipeById(recipeId)) {
    throw new Error(`There is no recipe with the id "${recipeId}".`);
  }
  return { ...kitchen, plan: { ...kitchen.plan, [slotKey(day, meal)]: { recipeId, by } } };
}

export function removeMeal(kitchen: Kitchen, day: Day, meal: Meal): Kitchen {
  const plan = { ...kitchen.plan };
  delete plan[slotKey(day, meal)];
  return { ...kitchen, plan };
}

// Adds items to the shopping list. An item already on it, by the same ingredient, keeps its place and takes the
// newer quantity, and an item ticked off earlier comes back unticked, since it is needed again.
export function addShopping(kitchen: Kitchen, items: { name: string; quantity?: string }[]): Kitchen {
  const shopping = kitchen.shopping.map((entry) => ({ ...entry }));
  for (const { name, quantity } of items) {
    const clean = name.trim();
    if (!clean) {
      continue;
    }
    const existing = shopping.find((entry) => ingredientKey(entry.name) === ingredientKey(clean));
    const amount = quantity?.trim();
    if (existing) {
      existing.done = false;
      if (amount) {
        existing.quantity = amount;
      }
    } else {
      shopping.push(amount ? { name: clean, quantity: amount, done: false } : { name: clean, done: false });
    }
  }
  return { ...kitchen, shopping };
}

export function toggleShopping(kitchen: Kitchen, index: number): Kitchen {
  return {
    ...kitchen,
    shopping: kitchen.shopping.map((entry, at) => (at === index ? { ...entry, done: !entry.done } : entry)),
  };
}

export function clearDoneShopping(kitchen: Kitchen): Kitchen {
  return { ...kitchen, shopping: kitchen.shopping.filter((entry) => !entry.done) };
}

export function addPantry(kitchen: Kitchen, name: string, expiresInDays?: number): Kitchen {
  const clean = name.trim();
  if (!clean || kitchen.pantry.some((entry) => ingredientKey(entry.name) === ingredientKey(clean))) {
    return kitchen;
  }
  return { ...kitchen, pantry: [...kitchen.pantry, { name: clean, expiresInDays }] };
}

export function removePantry(kitchen: Kitchen, name: string): Kitchen {
  return { ...kitchen, pantry: kitchen.pantry.filter((entry) => entry.name !== name) };
}

export function emptySlots(kitchen: Kitchen): SlotKey[] {
  return DAYS.flatMap((day) => MEALS.map((meal) => slotKey(day, meal))).filter((key) => !kitchen.plan[key]);
}

export const STARTER_KITCHEN: Kitchen = {
  pantry: [
    { name: 'salmon', expiresInDays: 1 },
    { name: 'spinach', expiresInDays: 2 },
    { name: 'cucumber', expiresInDays: 2 },
    { name: 'eggs', expiresInDays: 6 },
    { name: 'feta', expiresInDays: 5 },
    { name: 'tomatoes', expiresInDays: 4 },
    { name: 'lemon' },
    { name: 'garlic' },
    { name: 'onion' },
    { name: 'rice' },
    { name: 'pasta' },
    { name: 'parmesan' },
    { name: 'miso' },
    { name: 'honey' },
    { name: 'rice vinegar' },
    { name: 'chickpeas' },
    { name: 'coconut milk' },
    { name: 'butter' },
    { name: 'soy sauce' },
    { name: 'noodles' },
    { name: 'carrots' },
    { name: 'couscous' },
  ],
  plan: { 'Monday:dinner': { recipeId: 'chickpea-curry', by: 'you' } },
  shopping: [{ name: 'milk', quantity: '1 litre', done: false }],
};

// A kitchen read back from storage, kept only when it has the shape this version writes; anything else, such as
// a value another version wrote or a hand-edited one, gives the starter kitchen.
export function readKitchen(text: string | null): Kitchen {
  if (!text) {
    return STARTER_KITCHEN;
  }
  try {
    const value = JSON.parse(text) as Partial<Kitchen>;
    const pantry = Array.isArray(value.pantry)
      ? value.pantry.filter((entry): entry is PantryItem => typeof entry?.name === 'string')
      : null;
    const shopping = Array.isArray(value.shopping)
      ? value.shopping.filter((entry): entry is ShoppingItem => typeof entry?.name === 'string')
        .map((entry) => ({ ...entry, done: entry.done === true }))
      : null;
    const plan: Kitchen['plan'] = {};
    for (const [key, meal] of Object.entries(value.plan ?? {})) {
      const [day, slot] = key.split(':');
      if (isDay(day) && isMeal(slot) && meal && recipeById(meal.recipeId)) {
        plan[slotKey(day, slot)] = { recipeId: meal.recipeId, by: meal.by === 'assistant' ? 'assistant' : 'you' };
      }
    }
    return pantry && shopping ? { pantry, plan, shopping } : STARTER_KITCHEN;
  } catch {
    return STARTER_KITCHEN;
  }
}

export { RECIPES };
