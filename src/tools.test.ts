// The kitchen's rules and the assistant's tools, without a browser: ingredient matching, the ranking of recipes by
// what the pantry covers, each tool's checks on the arguments a model sends, and the changes the write tools make.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RECIPES } from './data/recipes.ts';
import { addShopping, covers, ingredientKey, readKitchen, STARTER_KITCHEN } from './kitchen.ts';
import type { Kitchen } from './kitchen.ts';
import { createKitchenStore } from './store.ts';
import { createKitchenTools, runTool, searchRecipes, TOOL_DEFINITIONS } from './tools.ts';

function storeWith(kitchen: Kitchen = STARTER_KITCHEN) {
  return createKitchenStore({
    getItem: () => JSON.stringify(kitchen),
    setItem: () => {},
  } as unknown as Storage);
}

test('an ingredient matches across case and plurals, and a pantry item covers only the same thing', () => {
  assert.equal(ingredientKey('Eggs'), 'egg');
  assert.equal(ingredientKey('tomatoes'), 'tomato');
  assert.equal(ingredientKey('chickpeas'), 'chickpea');
  assert.equal(ingredientKey('glass'), 'glass');
  assert.ok(covers('Egg', 'eggs'));
  assert.ok(covers('cherry tomatoes', 'tomatoes'), 'a more particular item covers the general one');
  assert.ok(!covers('tomatoes', 'cherry tomatoes'), 'a general item does not cover a particular one');
  assert.ok(!covers('rice', 'rice vinegar'));
  assert.ok(!covers('rice vinegar', 'rice'));
  assert.ok(!covers('coconut', 'coconut milk'));
  assert.ok(!covers('ice', 'rice'), 'part of a word is no match');
  assert.ok(!covers('', 'rice'));
});

test('every recipe id is unique and every recipe has ingredients and steps', () => {
  const ids = RECIPES.map((recipe) => recipe.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const recipe of RECIPES) {
    assert.ok(recipe.ingredients.length > 0 && recipe.steps.length > 0, recipe.id);
  }
});

test('the search ranks the recipes the pantry covers first, and lists what is missing', () => {
  const results = searchRecipes(storeWith(), {});
  assert.equal(results.length, 5);
  assert.equal(results[0].id, 'miso-salmon');
  assert.deepEqual(results[0].missing, []);
  assert.ok(results[0].usesExpiring.includes('salmon'));
  const ratios = results.map((r) => Number(r.pantryCovers.split(' ')[0]) / Number(r.pantryCovers.split(' ')[2]));
  assert.deepEqual([...ratios].sort((a, b) => b - a), ratios);
});

test('the search applies its filters and ignores filters it does not know', () => {
  const store = storeWith();
  const vegan = searchRecipes(store, { tags: ['vegan', 'not-a-tag'], limit: 50 });
  assert.ok(vegan.length > 0 && vegan.every((r) => r.tags.includes('vegan')));
  assert.ok(vegan.length <= 8, 'the limit is capped');
  assert.ok(searchRecipes(store, { maxMinutes: 15 }).every((r) => r.minutes <= 15));
  assert.deepEqual(searchRecipes(store, { query: 'salmon' }).map((r) => r.id), ['miso-salmon']);
  assert.deepEqual(runTool(store, 'search_recipes', { query: 'unicorn' }),
    { results: [], note: 'No recipe matches. Try fewer filters.' });
});

test('plan_meal fills the slot, marks it as the assistant\'s and says what it replaced', () => {
  const store = storeWith();
  const result = runTool(store, 'plan_meal', { day: 'Monday', meal: 'dinner', recipeId: 'lemon-pasta' }) as {
    planned: string; replaced?: string; stillMissing: string[];
  };
  assert.equal(result.planned, 'Lemon, garlic & parmesan pasta on Monday for dinner');
  assert.equal(result.replaced, 'Weeknight chickpea curry');
  assert.deepEqual(store.get().plan['Monday:dinner'], { recipeId: 'lemon-pasta', by: 'assistant' });
  assert.deepEqual(store.lastChange()?.target, 'Monday:dinner');
});

test('plan_meal and remove_meal refuse a day, a meal or a recipe they do not know, and change nothing', () => {
  const store = storeWith();
  const before = store.get();
  assert.throws(() => runTool(store, 'plan_meal', { day: 'Funday', meal: 'dinner', recipeId: 'lemon-pasta' }),
    /"day" must be one of Monday/);
  assert.throws(() => runTool(store, 'plan_meal', { day: 'Monday', meal: 'brunch', recipeId: 'lemon-pasta' }),
    /"meal" must be "lunch" or "dinner"/);
  assert.throws(() => runTool(store, 'plan_meal', { day: 'Monday', meal: 'lunch', recipeId: 'pizza' }),
    /no recipe with the id "pizza"/);
  assert.throws(() => runTool(store, 'remove_meal', { day: 'monday', meal: 'dinner' }), /"day" must be/);
  assert.equal(store.get(), before);
});

test('remove_meal empties a slot, and says so when it was already empty', () => {
  const store = storeWith();
  assert.deepEqual(runTool(store, 'remove_meal', { day: 'Monday', meal: 'dinner' }),
    { removed: 'Weeknight chickpea curry', from: 'Monday dinner' });
  assert.equal(store.get().plan['Monday:dinner'], undefined);
  assert.deepEqual(runTool(store, 'remove_meal', { day: 'Monday', meal: 'dinner' }),
    { removed: null, note: 'Monday dinner was already empty.' });
});

test('add_to_shopping_list merges an item already on the list and checks each item', () => {
  const store = storeWith();
  runTool(store, 'add_to_shopping_list', { items: [{ name: 'Milk', quantity: '2 litres' }, { name: 'limes' }] });
  assert.deepEqual(store.get().shopping, [
    { name: 'milk', quantity: '2 litres', done: false },
    { name: 'limes', done: false },
  ]);
  assert.throws(() => runTool(store, 'add_to_shopping_list', { items: [] }), /at least one/);
  assert.throws(() => runTool(store, 'add_to_shopping_list', { items: [{ quantity: '2' }] }), /needs a "name"/);
  assert.throws(() => runTool(store, 'add_to_shopping_list', { items: 'milk' }), /must be a list/);
});

test('an item ticked off comes back unticked when it is added again', () => {
  const kitchen = { ...STARTER_KITCHEN, shopping: [{ name: 'milk', done: true }] };
  assert.deepEqual(addShopping(kitchen, [{ name: 'milk' }]).shopping, [{ name: 'milk', done: false }]);
});

test('get_kitchen lists the pantry, the planned and empty slots, and the open shopping items', () => {
  const view = runTool(storeWith(), 'get_kitchen', {}) as {
    plan: { day: string; meal: string; title: string }[]; emptySlots: unknown[]; shoppingList: unknown[];
  };
  assert.deepEqual(view.plan, [
    { day: 'Monday', meal: 'dinner', recipeId: 'chickpea-curry', title: 'Weeknight chickpea curry' },
  ]);
  assert.equal(view.emptySlots.length, 13);
  assert.deepEqual(view.shoppingList, [{ name: 'milk', quantity: '1 litre' }]);
});

test('the tool source lists the definitions and answers each call with JSON text', async () => {
  const tools = createKitchenTools(storeWith());
  assert.deepEqual(await tools.listTools(), TOOL_DEFINITIONS);
  const answer = await tools.callTool('get_recipe', { recipeId: 'frittata' });
  assert.equal(typeof answer, 'string');
  assert.equal(JSON.parse(answer as string).title, 'Clear-the-fridge frittata');
  await assert.rejects(tools.callTool('delete_everything', {}), /no tool named "delete_everything"/);
});

test('only the reading tools claim to read only', () => {
  const readOnly = TOOL_DEFINITIONS.filter((tool) => tool.annotations?.readOnlyHint).map((tool) => tool.name);
  assert.deepEqual(readOnly, ['get_kitchen', 'search_recipes', 'get_recipe']);
});

test('a stored kitchen of another shape, or broken text, gives the starter kitchen', () => {
  assert.equal(readKitchen(null), STARTER_KITCHEN);
  assert.equal(readKitchen('{not json'), STARTER_KITCHEN);
  assert.equal(readKitchen(JSON.stringify({ pantry: 'oops' })), STARTER_KITCHEN);
  const kept = readKitchen(JSON.stringify({
    pantry: [{ name: 'eggs' }, { nope: 1 }],
    shopping: [{ name: 'milk', done: 'yes' }],
    plan: { 'Monday:lunch': { recipeId: 'frittata', by: 'assistant' }, 'Moonday:lunch': { recipeId: 'frittata' },
      'Tuesday:dinner': { recipeId: 'ghost' } },
  }));
  assert.deepEqual(kept, {
    pantry: [{ name: 'eggs' }],
    shopping: [{ name: 'milk', done: false }],
    plan: { 'Monday:lunch': { recipeId: 'frittata', by: 'assistant' } },
  });
});
