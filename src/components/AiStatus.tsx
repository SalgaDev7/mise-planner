// Which AI answers: the visitor's own account once connected, named as AI Connect reports it, or the way to
// connect one. Nothing here holds a key: the account stays in AI Wallet or in the visitor's sign in.

import { useAiConnect } from '@tensorpass/aiconnect-react';

export function AiStatus() {
  const { state, openPicker } = useAiConnect();
  switch (state.status) {
    case 'checking':
      return <span className="status status-quiet" role="status">Looking for your AI…</span>;
    case 'connecting':
    case 'signingIn':
      return <span className="status status-quiet" role="status">Connecting…</span>;
    case 'connected':
      return (
        <span className="status status-on" role="status" title={state.model ? `Model: ${state.model}` : undefined}>
          <span className="status-dot" aria-hidden="true" />
          On your {state.providerName}
        </span>
      );
    case 'error':
      return (
        <button type="button" className="status status-warn" onClick={openPicker} title={state.message}>
          Reconnect your AI
        </button>
      );
    default:
      return (
        <button type="button" className="status status-off" onClick={openPicker}>
          Connect your AI
        </button>
      );
  }
}
