'use client';

import { useState } from 'react';
import { useWallet } from './WalletProvider';
import { Panel, Field, TextInput, ActionButton, ResultBox } from './PanelPrimitives';
import { CONTRACT_ADDRESS } from '@/lib/constants';

export function SettlePanel() {
  const { walletAccount } = useWallet();
  const [tradeId, setTradeId] = useState('2');
  const [result, setResult] = useState<{ text: string; kind?: 'ok' | 'err' } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit() {
    if (!walletAccount) return;
    setSubmitting(true);
    setResult({ text: 'Signing and submitting…' });
    try {
      const { Contract } = await import('starknet');
      const { abi } = await walletAccount.getClassAt(CONTRACT_ADDRESS, 'latest');
      const contract = new Contract(abi, CONTRACT_ADDRESS, walletAccount);

      const tx = await contract.settle(tradeId);
      setResult({
        text: 'Submitted. Tx hash:\n' + (tx.transaction_hash ?? JSON.stringify(tx)),
        kind: 'ok',
      });
    } catch (err) {
      setResult({ text: 'Failed: ' + (err as Error).message, kind: 'err' });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Panel title="3. Settle">
      <Field label="Trade ID">
        <TextInput value={tradeId} onChange={(e) => setTradeId(e.target.value)} />
      </Field>
      <ActionButton onClick={handleSubmit} disabled={!walletAccount || submitting}>
        Settle (signs with wallet)
      </ActionButton>
      {result && <ResultBox text={result.text} kind={result.kind} />}
    </Panel>
  );
}