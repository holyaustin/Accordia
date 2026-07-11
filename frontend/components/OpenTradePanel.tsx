'use client';

import { useState } from 'react';
import { useWallet } from './WalletProvider';
import { Panel, Field, TextInput, ActionButton, ResultBox, Note } from './PanelPrimitives';
import { CONTRACT_ADDRESS } from '@/lib/constants';

export function OpenTradePanel() {
  const { walletAccount } = useWallet();
  const [tradeId, setTradeId] = useState('2');
  const [counterparty, setCounterparty] = useState('');
  const [token, setToken] = useState('0x0');
  const [amount, setAmount] = useState('1000');
  const [price, setPrice] = useState('65000');
  const [timeoutBlock, setTimeoutBlock] = useState('');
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

      const tx = await contract.open_trade(
        tradeId,
        counterparty,
        token,
        amount,
        price,
        timeoutBlock
      );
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
    <Panel title="1. Open Trade">
      <Field label="Trade ID (any unused number)">
        <TextInput value={tradeId} onChange={(e) => setTradeId(e.target.value)} />
      </Field>
      <Field label="Counterparty address">
        <TextInput
          value={counterparty}
          onChange={(e) => setCounterparty(e.target.value)}
          placeholder="0x..."
        />
      </Field>
      <Field label="Token address (placeholder — real STRK20 wiring is Phase 5)">
        <TextInput value={token} onChange={(e) => setToken(e.target.value)} />
      </Field>
      <Field label="Amount">
        <TextInput value={amount} onChange={(e) => setAmount(e.target.value)} />
      </Field>
      <Field label="Price">
        <TextInput value={price} onChange={(e) => setPrice(e.target.value)} />
      </Field>
      <Field label="Timeout block (see Current Block panel below)">
        <TextInput
          value={timeoutBlock}
          onChange={(e) => setTimeoutBlock(e.target.value)}
          placeholder="e.g. 11824700"
        />
      </Field>
      <ActionButton onClick={handleSubmit} disabled={!walletAccount || submitting}>
        Open Trade (signs with wallet)
      </ActionButton>
      {result && <ResultBox text={result.text} kind={result.kind} />}
      {!walletAccount && <Note>Connect a wallet above to enable this panel.</Note>}
    </Panel>
  );
}