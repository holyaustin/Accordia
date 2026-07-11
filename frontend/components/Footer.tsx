import { VOYAGER_URL, CONTRACT_ADDRESS } from '@/lib/constants';

export function Footer() {
  return (
    <footer className="border-t border-line px-4 py-6 text-center font-mono text-[11px] text-text-dim sm:px-7">
      <p className="flex flex-col items-center gap-1 sm:flex-row sm:justify-center sm:gap-1.5">
        <span>Accordia — deployed contract:</span>
        <a
          href={VOYAGER_URL}
          target="_blank"
          rel="noreferrer"
          className="max-w-full break-all text-purple hover:underline"
        >
          {CONTRACT_ADDRESS}
        </a>
      </p>
      <p className="mt-2 px-2">
        Direct build of Starknet Foundation RFP #3 — trustless, atomic,
        private OTC settlement for large block trades.
      </p>
    </footer>
  );
}