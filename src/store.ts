// The one kitchen of the page, which the boards draw and the assistant's tools change. It saves itself in the
// browser's localStorage, so the plan is still there tomorrow, and it remembers what the assistant changed last
// so the boards can show it.

import { useSyncExternalStore } from 'react';
import { readKitchen, STARTER_KITCHEN } from './kitchen.ts';
import type { Kitchen } from './kitchen.ts';

const STORAGE_KEY = 'mise:kitchen:v1';

// What changed last, and who changed it: a slot of the plan, the shopping list or the pantry.
export interface Change {
  target: string;
  by: 'you' | 'assistant';
  at: number;
}

export interface KitchenStore {
  get: () => Kitchen;
  lastChange: () => Change | null;
  update: (next: (kitchen: Kitchen) => Kitchen, change: Omit<Change, 'at'>) => Kitchen;
  reset: () => void;
  subscribe: (listener: () => void) => () => void;
}

// Storage that is missing or refuses to write, as in some private windows, leaves a kitchen that lasts the visit.
function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function createKitchenStore(saved: Storage | null = storage()): KitchenStore {
  let kitchen = readKitchen(saved?.getItem(STORAGE_KEY) ?? null);
  let change: Change | null = null;
  const listeners = new Set<() => void>();
  const save = () => {
    try {
      saved?.setItem(STORAGE_KEY, JSON.stringify(kitchen));
    } catch {
      // A full or refused storage keeps the kitchen for this visit only.
    }
  };
  const notify = () => listeners.forEach((listener) => listener());
  return {
    get: () => kitchen,
    lastChange: () => change,
    update(next, made) {
      kitchen = next(kitchen);
      change = { ...made, at: Date.now() };
      save();
      notify();
      return kitchen;
    },
    reset() {
      kitchen = STARTER_KITCHEN;
      change = null;
      save();
      notify();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export function useKitchen(store: KitchenStore): Kitchen {
  return useSyncExternalStore(store.subscribe, store.get);
}

export function useLastChange(store: KitchenStore): Change | null {
  return useSyncExternalStore(store.subscribe, store.lastChange);
}
