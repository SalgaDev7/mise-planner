// The week's plan: seven days of lunch and dinner. A planned meal opens its recipe and can be taken off; an empty
// slot asks the assistant for something to cook there. A meal the assistant planned carries its mark, and the
// slot it just changed lights up once.

import { recipeById } from '../data/recipes.ts';
import { DAYS, MEALS, slotKey } from '../kitchen.ts';
import type { Day, Kitchen, Meal } from '../kitchen.ts';
import type { Change } from '../store.ts';
import { RecipeTile } from './RecipeTile.tsx';

interface WeekBoardProps {
  kitchen: Kitchen;
  change: Change | null;
  onOpenRecipe: (id: string) => void;
  onRemove: (day: Day, meal: Meal) => void;
  onAsk: (question: string) => void;
}

export function WeekBoard({ kitchen, change, onOpenRecipe, onRemove, onAsk }: WeekBoardProps) {
  const planned = Object.keys(kitchen.plan).length;
  return (
    <section className="card board" aria-labelledby="board-title">
      <header className="card-head">
        <div>
          <h2 id="board-title">This week</h2>
          <p className="card-sub">{planned} of {DAYS.length * MEALS.length} meals planned</p>
        </div>
        <div className="meter" aria-hidden="true">
          <span style={{ width: `${(planned / (DAYS.length * MEALS.length)) * 100}%` }} />
        </div>
      </header>
      <ol className="days">
        {DAYS.map((day) => (
          <li key={day} className="day">
            <h3 className="day-name">{day}</h3>
            {MEALS.map((meal) => {
              const key = slotKey(day, meal);
              const entry = kitchen.plan[key];
              const recipe = entry ? recipeById(entry.recipeId) : undefined;
              const fresh = change?.by === 'assistant' && change.target === key;
              return (
                <div key={fresh ? `${key}:${change.at}` : key} className={fresh ? 'slot is-fresh' : 'slot'}
                  data-slot={key}>
                  <div className="slot-head">
                    <span className="slot-meal">{meal}</span>
                    {entry?.by === 'assistant' ? <span className="by-ai" title="Planned by your AI">AI</span> : null}
                    {recipe ? (
                      <button type="button" className="slot-remove" onClick={() => onRemove(day, meal)}
                        aria-label={`Remove ${recipe.title} from ${day} ${meal}`}>×</button>
                    ) : null}
                  </div>
                  {recipe ? (
                    <button type="button" className="slot-open" onClick={() => onOpenRecipe(recipe.id)}
                      aria-label={`${recipe.title}, ${day} ${meal}. Open the recipe`}>
                      <RecipeTile recipe={recipe} compact />
                    </button>
                  ) : (
                    <button type="button" className="slot-empty"
                      onClick={() => onAsk(`Suggest a ${meal} for ${day} from my pantry, and plan it.`)}>
                      <span aria-hidden="true">+</span> Ask Mise
                      <span className="visually-hidden"> for {day} {meal}</span>
                    </button>
                  )}
                </div>
              );
            })}
          </li>
        ))}
      </ol>
    </section>
  );
}
