'use client';

import { useState } from 'react';
import { Panel, ActionButton, ResultBox } from './PanelPrimitives';

export function BlockHelperPanel() {
  const [result, setResult] = useState<{ text: string; kind?: 'ok' | 'err' } | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleCheck() {
    setLoading(true);
    setResult({ text: 'Reading…' });
    try {
      const res = await fetch('/api/block');
      const data = await res.json();

      if (!res.ok) {
        setResult({ text: 'Failed: ' + (data.detail ?? data.error), kind: 'err' });
        return;
      }

      setResult({
        text: `Current block: ${data.currentBlock}\nSuggested timeout_block: ${data.suggestedTimeoutBlock}`,
        kind: 'ok',
      });
    } catch (err) {
      setResult({ text: 'Failed: ' + (err as Error).message, kind: 'err' });
    } finally {
      setLoading(false);
    }
  }

  return (
    <Panel title="Current Block (read-only)">
      <ActionButton onClick={handleCheck} disabled={loading} className="max-w-[260px]">
        Get Current Sepolia Block
      </ActionButton>
      {result && <ResultBox text={result.text} kind={result.kind} />}
    </Panel>
  );
}
