# Accordia — Frontend

Next.js 16 App Router (no `src` folder), Tailwind v4, purple-on-black-with-white
theme. Two pages: a landing page with a hero and "Get Started" CTA, and a
wallet-gated dashboard where the actual trading happens.

## Run it

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:3000.

- **`/`** — landing page. Hero with the seal illustration, project
  description, and a **Get Started** button that routes to `/dashboard`.
- **`/dashboard`** — shows a centered **Connect Wallet** prompt (requires
  Argent X or Braavos, set to Sepolia testnet) until connected; once
  connected, reveals the full panel grid: Open Trade, Deposit Leg, Settle,
  Check Status, Current Block, and the Disclosure feature demo.

## What's genuinely tested vs. not

- **The deployed contract** (`0x04b5aa0c7030898d776b64a98ea89337a064a6ae3b76d4263455499686b41084`) — real, tested, verified on Sepolia. See the main `accordia` project's README for the full deployment record.
- **This frontend** — every file passed a `tsc --noEmit` syntax check (filtered for expected missing-`node_modules` noise), which catches real syntax/structural errors, but I have not run `npm install`, `npm run dev`, or a real browser + wallet extension against this in my environment — no network access, no browser, no wallet extension available to me. Treat the first `npm install && npm run dev` as a debugging session, the same way the `sncast` CLI commands needed real fixes earlier in this project (a missing `.span()`, a missing storage-trait import) before they worked exactly as documented.

## Design

- **Palette:** purple on black with white, defined once in `app/globals.css`'s `@theme` block (`--color-purple`, `--color-ink`, etc.) rather than scattered hex values.
- **Logo (`public/logo.svg`) and hero art (`public/hero-seal.svg`):** both hand-built SVG, sharing one motif — two mirrored triangles meeting at a center point inside a ring, representing the two-leg atomic fill (party A's leg and party B's leg, symmetric, sealed shut at the moment of settlement) rather than a generic monogram or stock graphic.
- **Amber (`--color-disclose`)** is kept as a deliberately distinct color from purple — it marks the "disclosed/audited" state specifically, so a settled-but-still-private trade and a disclosed one stay visually different rather than both just being "purple."

## Architecture notes

- **Why some calls are client-side and some are API routes:** `open_trade`, `deposit_leg`, and `settle` must be signed by the connected wallet, so they run in the browser via `starknet.js`'s `WalletAccount` — an API route has no access to someone's browser extension. Read-only chain queries (`/api/status`, `/api/block`) and the disclosure/encryption feature (`/api/disclosure`) are real backend processing and correctly live server-side.
- **The disclosure API route uses in-memory storage** (a `Map`) — fine for `next dev` on one process, would need a real datastore (Redis/Postgres) before a serverless deployment. Flagged in the route file itself.
- **The contract ABI is fetched live from chain** (`provider.getClassAt`), both client- and server-side, rather than hand-written — avoids repeating the kind of manual-serialization mistake (`array![].span()`) that caused a real bug earlier in this project.
- **Why the dashboard isn't fully locked pre-connection:** Status/Block/Disclosure are read-only or server-side, so they're shown even before a wallet is connected — only the three wallet-signed panels are actually gated, since those are the only ones that literally cannot function without a signer.

## Structure

```
frontend/
├── package.json
├── next.config.mjs
├── postcss.config.mjs
├── tsconfig.json
├── public/
│   ├── logo.svg          Header mark
│   └── hero-seal.svg      Landing page hero illustration
├── app/
│   ├── layout.tsx          Root layout — wallet provider, header, footer
│   ├── page.tsx             Landing page (hero + how-it-works)
│   ├── dashboard/
│   │   └── page.tsx          Dashboard page (wallet-gated)
│   ├── globals.css           Tailwind v4 theme tokens
│   └── api/
│       ├── status/route.ts       Read-only trade status + fee
│       ├── block/route.ts        Current block helper
│       └── disclosure/route.ts   Server-side encryption
├── components/
│   ├── Header.tsx / Footer.tsx / Hero.tsx
│   ├── WalletProvider.tsx        Shared wallet connection context
│   ├── DashboardContent.tsx      Connect-gate + panel grid
│   ├── PanelPrimitives.tsx       Shared panel/field/button/result-box
│   ├── OpenTradePanel.tsx / DepositLegPanel.tsx / SettlePanel.tsx
│   └── StatusPanel.tsx / BlockHelperPanel.tsx / DisclosurePanel.tsx
└── lib/
    ├── constants.ts               Contract address, RPC URL
    └── starknetServer.ts          Server-side-only contract helper
```
