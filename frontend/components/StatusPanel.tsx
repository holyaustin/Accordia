'use client';

import { useState } from 'react';
import { Panel, Field, TextInput, ActionButton, ResultBox, Note } from './PanelPrimitives';

export function StatusPanel() {
  const [tradeId, setTradeId] = useState('2');
  const [result, setResult] = useState<{ text: string; kind?: 'ok' | 'err' } | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleCheck() {
    setLoading(true);
    setResult({ text: 'Reading…' });
    try {
      const res = await fetch(`/api/status?tradeId=${encodeURIComponent(tradeId)}`);
      const data = await res.json();

      if (!res.ok) {
        setResult({ text: 'Failed: ' + (data.detail ?? data.error), kind: 'err' });
        return;
      }

      setResult({
        text: `status: ${data.status} (${data.statusLabel})\nfee: ${data.settlementFee}`,
        kind: 'ok',
      });
    } catch (err) {
      setResult({ text: 'Failed: ' + (err as Error).message, kind: 'err' });
    } finally {
      setLoading(false);
    }
  }

  return (
    <Panel title="4. Check Status (read-only)">
      <Field label="Trade ID">
        <TextInput value={tradeId} onChange={(e) => setTradeId(e.target.value)} />
      </Field>
      <ActionButton onClick={handleCheck} disabled={loading}>
        Check Status &amp; Fee
      </ActionButton>
      {result && <ResultBox text={result.text} kind={result.kind} />}
      <Note>
        This panel works without connecting a wallet — it calls our own
        server, which reads chain state on your behalf.
      </Note>
    </Panel>
  );
}
