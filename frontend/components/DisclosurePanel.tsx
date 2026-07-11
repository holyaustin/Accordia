'use client';

import { useState } from 'react';
import { Panel, Field, TextInput, ActionButton, ResultBox, Note } from './PanelPrimitives';

export function DisclosurePanel() {
  const [tradeId, setTradeId] = useState('2');
  const [counterparty, setCounterparty] = useState('');
  const [issueResult, setIssueResult] = useState<{ text: string; kind?: 'ok' | 'err' } | null>(
    null
  );
  const [token, setToken] = useState('');
  const [reportResult, setReportResult] = useState<{ text: string; kind?: 'ok' | 'err' } | null>(
    null
  );

  async function handleIssue() {
    setIssueResult({ text: 'Requesting…' });
    try {
      const res = await fetch('/api/disclosure', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tradeId, counterpartyAddress: counterparty }),
      });
      const data = await res.json();
      if (!res.ok) {
        setIssueResult({ text: 'Failed: ' + (data.detail ?? data.error), kind: 'err' });
        return;
      }
      setToken(data.disclosureToken);
      setIssueResult({ text: 'Disclosure token issued:\n' + data.disclosureToken, kind: 'ok' });
    } catch (err) {
      setIssueResult({ text: 'Failed: ' + (err as Error).message, kind: 'err' });
    }
  }

  async function handleFetchReport() {
    setReportResult({ text: 'Decrypting…' });
    try {
      const res = await fetch(`/api/disclosure?token=${encodeURIComponent(token)}`);
      const data = await res.json();
      if (!res.ok) {
        setReportResult({ text: 'Failed: ' + (data.detail ?? data.error), kind: 'err' });
        return;
      }
      setReportResult({ text: JSON.stringify(data.decryptedReport, null, 2), kind: 'ok' });
    } catch (err) {
      setReportResult({ text: 'Failed: ' + (err as Error).message, kind: 'err' });
    }
  }

  return (
    <Panel title="Disclosure Feature (server-side, no wallet needed)">
      <Field label="Trade ID">
        <TextInput value={tradeId} onChange={(e) => setTradeId(e.target.value)} />
      </Field>
      <Field label="Counterparty address">
        <TextInput
          value={counterparty}
          onChange={(e) => setCounterparty(e.target.value)}
          placeholder="0x..."
        />
      </Field>
      <ActionButton onClick={handleIssue}>Issue Disclosure Token</ActionButton>
      {issueResult && <ResultBox text={issueResult.text} kind={issueResult.kind} />}

      <div className="mt-4 border-t border-line pt-4">
        <ActionButton onClick={handleFetchReport} disabled={!token}>
          Fetch &amp; Decrypt Report
        </ActionButton>
        {reportResult && <ResultBox text={reportResult.text} kind={reportResult.kind} />}
      </div>

      <Note>
        This panel exercises app/api/disclosure/route.ts directly — real
        AES-256-GCM encryption running on the server.
      </Note>
    </Panel>
  );
}
