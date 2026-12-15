// The shopping list: what to buy, ticked off in the shop. The assistant adds to it; a short addition goes straight
// in, and a longer one waits for the visitor's approval.

import type { ShoppingItem } from '../kitchen.ts';
import type { Change } from '../store.ts';

interface ShoppingCardProps {
  items: ShoppingItem[];
  change: Change | null;
  onToggle: (index: number) => void;
  onClearDone: () => void;
}

export function ShoppingCard({ items, change, onToggle, onClearDone }: ShoppingCardProps) {
  const open = items.filter((item) => !item.done).length;
  const fresh = change?.by === 'assistant' && change.target === 'shopping';
  return (
    <section key={fresh ? `shopping:${change.at}` : 'shopping'} className={fresh ? 'card is-fresh' : 'card'}
      aria-labelledby="shopping-title">
      <header className="card-head">
        <div>
          <h2 id="shopping-title">Shopping list</h2>
          <p className="card-sub">{open ? `${open} to buy` : 'Nothing to buy'}</p>
        </div>
        {items.some((item) => item.done) ? (
          <button type="button" className="link-button" onClick={onClearDone}>Clear ticked</button>
        ) : null}
      </header>
      {items.length ? (
        <ul className="checklist">
          {items.map((item, index) => (
            <li key={`${item.name}:${index}`}>
              <label className={item.done ? 'check is-done' : 'check'}>
                <input type="checkbox" checked={item.done} onChange={() => onToggle(index)} />
                <span className="check-name">{item.name}</span>
                {item.quantity ? <span className="check-qty">{item.quantity}</span> : null}
              </label>
            </li>
          ))}
        </ul>
      ) : (
        <p className="empty">Your list is empty. Ask Mise to add what this week’s meals still need.</p>
      )}
    </section>
  );
}
