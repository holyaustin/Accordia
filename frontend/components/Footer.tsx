import { VOYAGER_URL, CONTRACT_ADDRESS } from '@/lib/constants';

export function Footer() {
  return (
    <footer className="border-t border-line px-7 py-6 text-center font-mono text-[11px] text-text-dim">
      <p>
        Accordia — deployed contract:{' '}
        <a
          href={VOYAGER_URL}
          target="_blank"
          rel="noreferrer"
          className="text-purple hover:underline"
        >
          {CONTRACT_ADDRESS}
        </a>
      </p>
      <p className="mt-2">
        Direct build of Starknet Foundation RFP #3 — trustless, atomic,
        private OTC settlement for large block trades.
      </p>
    </footer>
  );
}
