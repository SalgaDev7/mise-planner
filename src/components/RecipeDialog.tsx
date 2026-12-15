// One recipe in full, in a modal dialog: what the pantry covers, what is missing, and the steps. The missing
// ingredients go to the shopping list in one press, the visitor's own action.

import { useEffect, useRef } from 'react';
import { recipeById } from '../data/recipes.ts';
import { coverage } from '../kitchen.ts';
import type { PantryItem } from '../kitchen.ts';
import { RecipeTile } from './RecipeTile.tsx';

interface RecipeDialogProps {
  recipeId: string | null;
  pantry: PantryItem[];
  onClose: () => void;
  onAddMissing: (items: string[]) => void;
}

export function RecipeDialog({ recipeId, pantry, onClose, onAddMissing }: RecipeDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const recipe = recipeId ? recipeById(recipeId) : undefined;
  useEffect(() => {
    const element = dialog.current;
    if (recipe && element && !element.open) {
      element.showModal();
    } else if (!recipe && element?.open) {
      element.close();
    }
  }, [recipe]);
  const cover = recipe ? coverage(recipe, pantry) : null;
  return (
    <dialog ref={dialog} className="recipe" onClose={onClose} aria-labelledby="recipe-title"
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      {recipe && cover ? (
        <div className="recipe-body">
          <header className="recipe-head">
            <RecipeTile recipe={recipe} />
            <button type="button" className="icon-button" onClick={onClose} aria-label="Close">×</button>
          </header>
          <h2 id="recipe-title" className="visually-hidden">{recipe.title}</h2>
          <p className="recipe-blurb">{recipe.blurb}</p>
          <p className="tags">{recipe.tags.map((tag) => <span key={tag} className="tag">{tag}</span>)}</p>
          <h3>Ingredients</h3>
          <ul className="ingredients">
            {recipe.ingredients.map(({ item, amount }) => {
              const have = cover.have.includes(item);
              return (
                <li key={item} className={have ? 'have' : 'missing'}>
                  <span aria-hidden="true">{have ? '✓' : '○'}</span>
                  <span>{item}</span>
                  <span className="amount">{amount}</span>
                  <span className="visually-hidden">{have ? 'in your pantry' : 'missing'}</span>
                </li>
              );
            })}
          </ul>
          {cover.missing.length ? (
            <button type="button" className="primary" onClick={() => onAddMissing(cover.missing)}>
              Add {cover.missing.length} missing to the shopping list
            </button>
          ) : <p className="all-set">Your pantry covers everything.</p>}
          <h3>Method</h3>
          <ol className="steps">{recipe.steps.map((step) => <li key={step}>{step}</li>)}</ol>
        </div>
      ) : null}
    </dialog>
  );
}
