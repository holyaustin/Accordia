import Image from 'next/image';
import Link from 'next/link';

export function Hero() {
  return (
    <section className="hero-glow relative overflow-hidden px-6 py-20 text-center">
      <div className="mx-auto max-w-2xl">
        <Image
          src="/hero-seal.svg"
          alt="Two counterparties, one atomic seal"
          width={260}
          height={260}
          className="mx-auto mb-8"
          priority
        />

        <p className="mb-3 font-mono text-[12px] uppercase tracking-[2px] text-purple">
          Starknet Foundation RFP #3
        </p>

        <h1 className="mb-5 text-[40px] font-bold leading-[1.15] text-white sm:text-[52px]">
          Trustless, private OTC
          <br />
          settlement for STRK20
        </h1>

        <p className="mx-auto mb-10 max-w-xl text-[16px] leading-relaxed text-text-dim">
          Two counterparties agree a block trade off-chain. A Cairo contract
          — not a company — settles it atomically through Starknet&rsquo;s
          privacy pool. Neither identity is exposed. Neither side ever hands
          custody to an intermediary.
        </p>

        <Link
          href="/dashboard"
          className="inline-block rounded-lg bg-gradient-to-r from-purple to-purple-deep px-8 py-4 font-mono text-[14px] font-bold text-white shadow-[0_0_30px_rgba(168,85,247,0.4)] transition-transform hover:scale-[1.03]"
        >
          Get Started →
        </Link>

        <p className="mt-4 font-mono text-[11px] text-text-dim">
          Requires Argent X or Braavos, set to Sepolia testnet
        </p>
      </div>
    </section>
  );
}
