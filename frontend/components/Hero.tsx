import Image from 'next/image';
import Link from 'next/link';

export function Hero() {
  return (
    <section className="hero-glow relative overflow-hidden px-4 py-10 text-center sm:px-6 sm:py-14 md:py-20">
      <div className="mx-auto max-w-2xl">
        <Image
          src="/hero-seal.svg"
          alt="Two counterparties, one atomic seal"
          width={260}
          height={260}
          className="mx-auto mb-6 h-auto w-[140px] sm:w-[190px] md:w-[240px] lg:w-[260px]"
          priority
        />

        <p className="mb-3 font-mono text-[11px] uppercase tracking-[2px] text-purple sm:text-[12px]">
          Starknet Foundation RFP #3
        </p>

        <h1 className="mb-4 text-[28px] font-bold leading-[1.15] text-white sm:mb-5 sm:text-[38px] md:text-[48px] lg:text-[52px]">
          Trustless, private OTC
          <br className="hidden sm:block" /> settlement for STRK20
        </h1>

        <p className="mx-auto mb-8 max-w-xl text-[14px] leading-relaxed text-text-dim sm:mb-10 sm:text-[16px]">
          Two counterparties agree a block trade off-chain. A Cairo contract
          — not a company — settles it atomically through Starknet&rsquo;s
          privacy pool. Neither identity is exposed. Neither side ever hands
          custody to an intermediary.
        </p>

        <Link
          href="/dashboard"
          className="inline-block rounded-lg bg-gradient-to-r from-purple to-purple-deep px-6 py-3 font-mono text-[13px] font-bold text-white shadow-[0_0_30px_rgba(168,85,247,0.4)] transition-transform hover:scale-[1.03] sm:px-8 sm:py-4 sm:text-[14px]"
        >
          Get Started →
        </Link>

        <p className="mt-4 font-mono text-[10px] text-text-dim sm:text-[11px]">
          Requires Argent X or Braavos, set to Sepolia testnet
        </p>
      </div>
    </section>
  );
}