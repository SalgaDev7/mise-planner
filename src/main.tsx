// The page's start: one AI Connect client for the whole page, shared through the provider by the status, the
// connect window and the assistant. A TensorPass site key, when the build has one, adds the TensorPass plan to
// the sign ins a visitor without AI Wallet is offered; it is public, so it may sit in the built page.

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { AiConnect } from '@tensorpass/aiconnect';
import { AiConnectProvider } from '@tensorpass/aiconnect-react';
import '@tensorpass/aiconnect-react/styles.css';
import './styles.css';
import { App } from './App.tsx';
import { createKitchenStore } from './store.ts';

const siteKey = import.meta.env.VITE_TENSORPASS_SITE_KEY?.trim() || undefined;
const client = new AiConnect(siteKey ? { siteKey } : {});
const store = createKitchenStore();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AiConnectProvider client={client} locale="en">
      <App store={store} />
    </AiConnectProvider>
  </StrictMode>,
);
