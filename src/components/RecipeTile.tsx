// A recipe at a glance: a tile in the recipe's own hue with its initial, its title and its time. The tiles need
// no photos, so the board loads nothing and reads the same offline.

import type { CSSProperties } from 'react';
import type { Recipe } from '../data/recipes.ts';

export function RecipeTile({ recipe, compact = false }: { recipe: Recipe; compact?: boolean }) {
  return (
    <span className={compact ? 'tile tile-compact' : 'tile'}>
      <span className="tile-art" style={{ '--hue': recipe.hue } as CSSProperties} aria-hidden="true">
        {recipe.title.charAt(0)}
      </span>
      <span className="tile-text">
        <span className="tile-title">{recipe.title}</span>
        <span className="tile-meta">{recipe.minutes} min · serves {recipe.serves}</span>
      </span>
    </span>
  );
}
