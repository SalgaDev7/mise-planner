// The pantry: what the kitchen holds, with what spoils soon first and marked. The visitor adds and removes items;
// the assistant only reads them.

import { useState } from 'react';
import type { FormEvent } from 'react';
import { SOON_DAYS } from '../kitchen.ts';
import type { PantryItem } from '../kitchen.ts';

interface PantryCardProps {
  pantry: PantryItem[];
  onAdd: (name: string) => void;
  onRemove: (name: string) => void;
}

export function PantryCard({ pantry, onAdd, onRemove }: PantryCardProps) {
  const [name, setName] = useState('');
  const sorted = [...pantry].sort((a, b) => (a.expiresInDays ?? 99) - (b.expiresInDays ?? 99)
    || a.name.localeCompare(b.name));
  const soon = pantry.filter((item) => item.expiresInDays !== undefined && item.expiresInDays <= SOON_DAYS).length;
  const add = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onAdd(name);
    setName('');
  };
  return (
    <section className="card" aria-labelledby="pantry-title">
      <header className="card-head">
        <div>
          <h2 id="pantry-title">Pantry</h2>
          <p className="card-sub">{pantry.length} items{soon ? ` · ${soon} to use soon` : ''}</p>
        </div>
      </header>
      {sorted.length ? (
        <ul className="chips">
          {sorted.map((item) => {
            const urgent = item.expiresInDays !== undefined && item.expiresInDays <= SOON_DAYS;
            return (
              <li key={item.name} className={urgent ? 'chip chip-soon' : 'chip'}>
                <span>{item.name}</span>
                {urgent ? <span className="chip-days">{item.expiresInDays === 1 ? '1 day' : `${item.expiresInDays} days`}</span> : null}
                <button type="button" onClick={() => onRemove(item.name)} aria-label={`Remove ${item.name}`}>×</button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="empty">Your pantry is empty. Add what you have, and Mise will cook around it.</p>
      )}
      <form className="inline-form" onSubmit={add}>
        <label className="visually-hidden" htmlFor="pantry-add">Add to the pantry</label>
        <input id="pantry-add" value={name} onChange={(event) => setName(event.target.value)}
          placeholder="Add an item, like “broccoli”" maxLength={40} autoComplete="off" />
        <button type="submit" disabled={!name.trim()}>Add</button>
      </form>
    </section>
  );
}
