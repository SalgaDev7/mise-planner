// The planner's main flows in a browser, with the real AI Connect client and only the model played: a quick ask
// that plans a meal behind an approval card drawn from the kitchen's own data, a declined card that changes
// nothing, the shopping list rule that lets a short addition through and holds a long one, recipe cards from a
// search, the page of a visitor with no AI connected, a failed answer, the kitchen kept across a reload, and the
// layout on a phone.

import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { lastMessage, playGateway, signedIn } from './playedGateway.ts';
import type { PlayedAnswer, PlayedRequest } from './playedGateway.ts';

const toolResults = (request: PlayedRequest) => request.messages.filter((message) => message.role === 'tool').length;

// The model of the planning tests: it reads the kitchen and searches, then plans the miso salmon for Tuesday
// dinner, then answers with what the tool told it.
function planner(request: PlayedRequest): PlayedAnswer {
  switch (toolResults(request)) {
    case 0:
      return {
        text: 'Let me look at your kitchen.',
        calls: [
          { id: 'c1', name: 'get_kitchen', arguments: {} },
          { id: 'c2', name: 'search_recipes', arguments: { query: 'salmon' } },
        ],
      };
    case 2:
      return {
        text: 'I will plan the miso-glazed salmon for Tuesday dinner, since the salmon spoils tomorrow.',
        calls: [{ id: 'c3', name: 'plan_meal', arguments: { day: 'Tuesday', meal: 'dinner', recipeId: 'miso-salmon' } }],
      };
    default:
      return lastMessage(request).text.includes('Miso-glazed salmon on Tuesday')
        ? 'Done: miso-glazed salmon is on Tuesday.'
        : 'Understood, I left Tuesday as it was.';
  }
}

async function openWithPlan(page: Page) {
  await page.goto('/');
  await expect(page.getByRole('status').filter({ hasText: 'On your' })).toBeVisible();
  await page.getByRole('button', { name: 'Plan my week' }).click();
}

test.describe('with the visitor\'s AI connected', () => {
  test.beforeEach(async ({ page }) => {
    await signedIn(page);
  });

  test('a quick ask plans a meal once the visitor approves the card, which shows the recipe and the slot', async ({
    page, context,
  }) => {
    const played = await playGateway(context, planner);
    await openWithPlan(page);
    const panel = page.locator('.aic-panel');
    await expect(panel).toBeVisible();
    const card = panel.locator('.preview').filter({ hasText: 'Tuesday · dinner' });
    await expect(card).toBeVisible();
    await expect(card).toContainText('Miso-glazed salmon');
    await expect(card).toContainText('Your pantry covers every ingredient.');
    const slot = page.locator('[data-slot="Tuesday:dinner"]');
    await expect(slot).toContainText('Ask Mise');

    await panel.getByRole('button', { name: 'Approve', exact: true }).click();
    await expect(slot).toContainText('Miso-glazed salmon');
    await expect(slot.locator('.by-ai')).toBeVisible();
    await expect(panel).toContainText('Done: miso-glazed salmon is on Tuesday.');
    expect(played.requests[0].messages.some((message) => message.role === 'system'
      && String(message.content).includes('You are Mise'))).toBe(true);
  });

  test('a declined card leaves the plan as it was, and the model reads the refusal', async ({ page, context }) => {
    const played = await playGateway(context, planner);
    await openWithPlan(page);
    const panel = page.locator('.aic-panel');
    await expect(panel.locator('.preview')).toBeVisible();
    await panel.getByRole('button', { name: 'Decline', exact: true }).click();
    await expect(panel).toContainText('Understood, I left Tuesday as it was.');
    await expect(page.locator('[data-slot="Tuesday:dinner"]')).toContainText('Ask Mise');
    expect(lastMessage(played.requests.at(-1)!).role).toBe('tool');
  });

  test('a short shopping list addition goes straight in, and a long one waits for the card', async ({
    page, context,
  }) => {
    const few = [{ name: 'limes', quantity: '2' }, { name: 'avocado' }];
    const many = ['tortillas', 'cabbage', 'cumin', 'black beans', 'coriander', 'sour cream'].map((name) => ({ name }));
    await playGateway(context, (request) => {
      const results = toolResults(request);
      const question = String(request.messages.findLast((message) => message.role === 'user')?.content ?? '');
      if (results === 0 || lastMessage(request).role === 'user') {
        return { calls: [{ id: `s${request.messages.length}`, name: 'add_to_shopping_list',
          arguments: { items: question.includes('taco') ? many : few } }] };
      }
      return 'Added.';
    });
    await page.goto('/');
    await page.getByRole('button', { name: 'Ask Mise' }).first().click();
    const panel = page.locator('.aic-panel');
    const box = panel.getByRole('textbox');
    await box.fill('Add limes and an avocado to my list');
    await box.press('Enter');
    const list = page.locator('section[aria-labelledby="shopping-title"]');
    await expect(list).toContainText('limes');
    await expect(list).toContainText('avocado');
    await expect(panel.locator('.preview')).toHaveCount(0);

    await box.fill('Add what I need for tacos');
    await box.press('Enter');
    const card = panel.locator('.preview').filter({ hasText: '6 items for your shopping list' });
    await expect(card).toBeVisible();
    await expect(list).not.toContainText('tortillas');
    await panel.getByRole('button', { name: 'Approve', exact: true }).click();
    await expect(list).toContainText('tortillas');
    await expect(list).toContainText('9 to buy');
  });

  test('a search shows recipe cards in the conversation, and a card opens its recipe', async ({ page, context }) => {
    await playGateway(context, (request) => (toolResults(request) === 0
      ? { calls: [{ id: 'q1', name: 'search_recipes', arguments: { tags: ['quick'], limit: 4 } }] }
      : 'Here are four quick ideas.'));
    await page.goto('/');
    await page.getByRole('button', { name: 'Ask Mise' }).first().click();
    const box = page.locator('.aic-panel').getByRole('textbox');
    await box.fill('Something quick?');
    await box.press('Enter');
    const cards = page.locator('.found-card');
    await expect(cards).toHaveCount(4);
    await expect(cards.first()).toContainText('in your pantry');
    await cards.first().click();
    const dialog = page.getByRole('dialog', { name: /./ }).filter({ has: page.locator('.ingredients') });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('heading', { name: 'Method' })).toBeVisible();
  });

  test('a failed answer is told to the visitor, and the kitchen is left as it was', async ({ page, context }) => {
    await playGateway(context, () => 'never sent', { failChat: true });
    await page.goto('/');
    await page.getByRole('button', { name: 'Plan my week' }).click();
    const panel = page.locator('.aic-panel');
    await expect(panel.getByRole('alert')).toBeVisible();
    await expect(page.locator('[data-slot="Monday:dinner"]')).toContainText('Weeknight chickpea curry');
  });
});

test('a visitor with no AI connected is offered to connect one, and the planner still works by hand', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Connect your AI' })).toBeVisible();
  await page.getByRole('button', { name: 'Ask Mise' }).first().click();
  await expect(page.locator('.aic-panel')).toBeVisible();
  await expect(page.locator('.aic-panel')).toContainText('OpenRouter');

  await page.getByRole('button', { name: 'Close Mise' }).click();
  await page.getByLabel('Add to the pantry').fill('broccoli');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.locator('.chips')).toContainText('broccoli');
});

test('the kitchen is kept across a reload, and the reset gives the starter kitchen back', async ({ page }) => {
  await page.goto('/');
  const slot = page.locator('[data-slot="Monday:dinner"]');
  await expect(slot).toContainText('Weeknight chickpea curry');
  await slot.hover();
  await slot.getByRole('button', { name: /Remove Weeknight chickpea curry/ }).click();
  await expect(slot).toContainText('Ask Mise');
  await page.reload();
  await expect(slot).toContainText('Ask Mise');
  await page.getByRole('button', { name: 'Reset the demo kitchen' }).click();
  await expect(slot).toContainText('Weeknight chickpea curry');
});

test('the recipe dialog adds the missing ingredients to the shopping list', async ({ page }) => {
  await page.goto('/');
  await page.locator('[data-slot="Monday:dinner"] .slot-open').click();
  const dialog = page.locator('dialog.recipe');
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Add 1 missing to the shopping list' }).click();
  await expect(dialog).toBeHidden();
  const list = page.locator('section[aria-labelledby="shopping-title"]');
  await expect(list).toContainText('curry paste');
  await expect(list).toContainText('2 to buy');
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test('the page fits the screen and the days stack', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.days')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    const monday = await page.locator('.day').nth(0).boundingBox();
    const tuesday = await page.locator('.day').nth(1).boundingBox();
    expect(tuesday!.y).toBeGreaterThan(monday!.y + monday!.height - 1);
  });
});
