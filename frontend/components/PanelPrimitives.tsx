import { ReactNode } from 'react';

export function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="data-panel p-6">
      <h2 className="mb-4 font-mono text-[11px] uppercase tracking-[1.5px] text-text-dim">
        {title}
      </h2>
      {children}
    </section>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="mb-3">
      <label className="mb-1.5 block text-[12px] text-text-dim">{label}</label>
      {children}
    </div>
  );
}

export function TextInput(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className="w-full rounded-md border border-line bg-panel-raised px-2.5 py-2 font-mono text-[12px] text-white focus:border-purple focus:outline-none"
    />
  );
}

export function ActionButton({
  className = '',
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...props}
      className={`mt-1.5 w-full rounded-md border border-purple bg-panel-raised px-3 py-2.5 font-mono text-[12px] font-bold text-purple transition-colors hover:bg-purple/10 disabled:opacity-40 ${className}`}
    />
  );
}

export function ResultBox({ text, kind }: { text: string; kind?: 'ok' | 'err' }) {
  const kindClass =
    kind === 'ok'
      ? 'border-purple text-purple-light'
      : kind === 'err'
        ? 'border-warn text-warn'
        : 'border-line text-text-dim';

  return (
    <div
      className={`mt-2.5 min-h-[20px] whitespace-pre-wrap break-all rounded-md border bg-ink p-2.5 font-mono text-[11px] ${kindClass}`}
    >
      {text}
    </div>
  );
}

export function Note({ children }: { children: ReactNode }) {
  return <p className="mt-2.5 text-[11px] leading-relaxed text-text-dim">{children}</p>;
}
