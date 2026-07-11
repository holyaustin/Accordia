import { Hero } from '@/components/Hero';

const steps = [
  {
    n: '01',
    title: 'Agree off-chain',
    body: 'Two counterparties match a block trade privately — no public order book, no signaling.',
  },
  {
    n: '02',
    title: 'Deposit both legs',
    body: 'Each party deposits their own leg from their own wallet. The contract holds nothing until both sides commit.',
  },
  {
    n: '03',
    title: 'Settle atomically',
    body: 'One transaction, both legs move together or neither does — no intermediary ever holds the funds.',
  },
];

export default function Home() {
  return (
    <main>
      <Hero />

      <section className="mx-auto max-w-4xl px-6 pb-24">
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-3">
          {steps.map((step) => (
            <div key={step.n} className="data-panel p-6">
              <span className="font-mono text-[24px] font-bold text-purple/60">
                {step.n}
              </span>
              <h3 className="mt-2 mb-2 text-[15px] font-bold text-white">{step.title}</h3>
              <p className="text-[13px] leading-relaxed text-text-dim">{step.body}</p>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
