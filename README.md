# Accordia
### Trustless, Private OTC Settlement for STRK20
### Built for Proof Cohort 01 — Proof of Privacy (Starknet)
### Direct build of Starknet Foundation RFP #3

---

## What this is

Accordia is a private OTC settlement desk for STRK20 block trades. Two
counterparties match a trade off-chain; a Cairo smart contract — not a
company — atomically settles it through Starknet's privacy pool, so
neither side's identity is linked to the trade and neither side ever
hands custody to an intermediary. Every settlement automatically
produces a private, encrypted trade confirmation for each counterparty,
which they can selectively disclose to an auditor if legally required.

Full business case: [`PITCH.md`](./PITCH.md)
Full implementation plan: [`BUILD_GUIDE.md`](./BUILD_GUIDE.md)

---

## Live deployment — verified on Sepolia testnet

The atomic settlement contract described below is not just designed — it is **deployed and has completed a real two-party settlement** on Starknet Sepolia:

- **Class hash:** `0x41b17be9eb25c9d29d942450dbf64202e3f898cc4d4d137a1084f7d48d3e8c8`
- **Contract address:** `0x04b5aa0c7030898d776b64a98ea89337a064a6ae3b76d4263455499686b41084`
- **View on Voyager:** https://sepolia.voyager.online/contract/0x04b5aa0c7030898d776b64a98ea89337a064a6ae3b76d4263455499686b41084
- **Verified:** `open_trade` → `deposit_leg` (party A) → `deposit_leg` (party B, different signing key) → `settle`, all as separate real signed transactions from two distinct accounts, followed by `get_trade_status` returning `1` (settled) and `get_settlement_fee` correctly computing the fee — confirmed via direct `sncast call` against live chain state, not simulated.

Two real bugs were caught and fixed during this deployment (both are now corrected in the contract and documented in `BUILD_GUIDE.md`'s troubleshooting table): a missing storage-trait import for the plain `fee_bps` field, and a missing `.span()` on `Span<felt252>` CLI arguments.

---

## Project status — read this before running anything

This repository currently contains three different things, and it's
important not to conflate them:

1. **A working prototype of the matching engine and the disclosure
   feature** (`/api`, `/matcher`, `/frontend`), built and tested during
   the application window. This proves the off-chain half of the product
   — order matching, fee accounting, and encrypted trade confirmations
   — works end to end. **This prototype is not yet wired to the real
   deployed contract above — see Phase 6 in BUILD_GUIDE.md, in progress.**
2. **The on-chain atomic settlement contract is built, tested, and
   deployed to Sepolia** (see Live Deployment above) — `open_trade`,
   `deposit_leg`, `settle`, and `reclaim` are all real, working, verified
   on-chain logic.
3. **Real STRK20 fund movement is not yet wired in.** The deployed
   contract's state machine is real, but the actual movement of shielded
   STRK20 funds during `deposit_leg`/`settle` is still a MOCK block
   pending StarkWare's confirmed call signature — see BUILD_GUIDE.md
   Phase 5. Do not send real counterparty funds against the deployed
   address above.

```
accordia/
├── PITCH.md                          Full investor pitch
├── BUILD_GUIDE.md                    Step-by-step implementation & testing plan
├── README.md                         you are here
├── api/
│   └── server.js                     Disclosure/confirmation feature — built & tested
├── matcher/
│   └── matcher-server.js             Off-chain order matching engine — built & tested, not yet wired to the deployed contract
├── frontend/
│   ├── index.html                          Wallet-connected settlement console (Phase 6, NEW — untested against a live browser, see its own honesty note in the file)
│   └── disclosure-demo-prototype.html      Old dropdown-based prototype demoing the disclosure feature — still real/working, kept for reference
└── contracts/
    ├── accordia_settlement.cairo             The deployed atomic settlement contract (see Live Deployment above)
    ├── accordia_disclosure_registry.cairo    On-chain viewing-key/disclosure anchor (blueprint, not yet deployed)
    └── interfaces/i_strk20_shielded.cairo    STRK20 interface placeholder (pending final ABI)
```

---

## Run the wallet-connected settlement console (Phase 6, against the real deployed contract)

**Requires:** Argent X or Braavos browser extension, set to Sepolia testnet, with a deployed and funded account (see BUILD_GUIDE.md Step 0.5 if you don't have one).

```bash
open frontend/index.html
```

Click **Connect Wallet**, then work through the four panels in order: Open Trade → Deposit Leg (run once per counterparty, from each of their own connected wallets) → Settle → Check Status. This talks directly to the real deployed contract on Sepolia — no local server required for this part.

**This has not been tested against a live browser + wallet extension** — see the honesty note inside `frontend/index.html` itself. Treat the first run as a debugging session and report back whatever error actually appears; guessing further fixes without a real error message tends to introduce new bugs rather than fix real ones, per the pattern this project has followed throughout.

---

## Run the older off-chain prototype (matching engine + disclosure feature demo)

**Requires:** Node.js 18+ (uses the built-in `fetch`). No `npm install`
needed — both servers use only Node's standard library.

```bash
# Terminal 1
cd api && node server.js
# → running at http://localhost:4000

# Terminal 2
cd matcher && node matcher-server.js
# → running at http://localhost:4001

# Terminal 3 (or just double-click)
open frontend/disclosure-demo-prototype.html
```

In the dashboard: submit a **sell** order as one trader, then a matching
**buy** order as another. They match instantly, an encrypted trade
confirmation appears in the vault panel, and the fee ticker updates.
This flow was tested end-to-end with real curl transcripts during the
application window — it's real logic, not illustrative code. This
prototype settles by calling its own local API, not the real deployed
contract — it demonstrates the matching/disclosure logic in isolation,
separately from the real on-chain settlement now proven in the section
above.

---

## What's real vs. simulated

| Component | Status |
|---|---|
| Order matching engine, fee accounting | **Real logic**, in-memory (production version needs persistence) |
| Trade-confirmation / disclosure feature | **Real logic and real encryption** (AES-256-GCM), running against a mocked chain anchor |
| On-chain atomic settlement contract (state machine, guards, fee calculation) | **Deployed and verified on Sepolia** — see Live Deployment above |
| On-chain atomic settlement — real STRK20 fund movement | **Not built** — MOCK blocks in `deposit_leg`/`settle`, this is BUILD_GUIDE.md Phase 5's entire subject |
| Matching engine wired to the deployed contract | **In progress** — BUILD_GUIDE.md Phase 6 |
| On-chain disclosure anchoring | **Blueprint only** — `accordia_disclosure_registry.cairo` is written but not compiled/deployed |
| STRK20 native calls (shield/unshield/transfer_private) | **Interface drafted, pending StarkWare's finalized ABI** |
| Frontend — wallet-connected console | **Built, untested against a live browser** — real calls to the deployed contract, honesty note inside the file |
| Frontend — old disclosure-demo prototype | **Functional and tested**, but settles via local API, not the real contract |

---

## Team

**Austin ("holyaustin")** — Solidity smart contract developer and blockchain security researcher, full-stack (JavaScript/Next.js, PHP, Python, Rust, Web3). Privacy-relevant prior work includes a zero-knowledge proof circuit built in Circom (`ZeroSecret`), plus prior hands-on experience across a couple of Starknet projects and Rust experience relevant to Starknet's own Rust-based toolchain (Scarb, Starknet Foundry). Full detail, including an honest statement of the remaining Cairo-specific gap, is in `PITCH.md` §9.

---

## Business model

Settlement fee of 5–15bps per side (targeting 8bps), collected automatically by the contract on every atomic trade — no invoicing, no manual billing. No revenue today; this is a pre-launch, cohort-stage build. Full pricing, sensitivity analysis under fee compression, and margin reasoning are in `PITCH.md` §6.

---

## Next steps

Follow `BUILD_GUIDE.md` in order. It assumes Cairo-specific contract
experience is limited even where prior Starknet/Rust exposure exists,
and lists every prerequisite explicitly — nothing is assumed.



 sncast --account new_account deploy   --class-hash 0x41b17be9eb25c9d29d942450dbf64202e3f898cc4d4d137a1084f7d48d3e8c8   --arguments '8'   --network sepolia
Success: Deployment completed

Contract Address: 0x04b5aa0c7030898d776b64a98ea89337a064a6ae3b76d4263455499686b41084
Transaction Hash: 0x075027c6cf3f0ecb06ff03f243b850676fb3d5225b5013016b9b185810f036e2

To see deployment details, visit:
contract: https://sepolia.voyager.online/contract/0x04b5aa0c7030898d776b64a98ea89337a064a6ae3b76d4263455499686b41084
transaction: https://sepolia.voyager.online/tx/0x075027c6cf3f0ecb06ff03f243b850676fb3d5225b5013016b9b185810f036e2

augustineonuora@mommy-Latitude-3440:~/Dapps-Empty/2026/Jul 2026/accordia/contracts/accordia_settlement$ sncast get block --network sepolia
Success: Block retrieved

Status:            Pre confirmed
Block Number:      11823580
Timestamp:         1783714103
Sequencer Address: 0x01176a1bd84444c89232ec27754698e5d2e7e1a7f1539f12027f28b23ec9f3d8
L1 Gas Price:      price_in_fri=120640568923448, price_in_wei=2053284881
L2 Gas Price:      price_in_fri=28836050165, price_in_wei=490785
L1 Data Gas Price: price_in_fri=496055251292, price_in_wei=8442788
L1 DA Mode:        BLOB
Starknet Version:  0.14.3
Transaction Count: 0
Transactions:      []



sncast account list
Available accounts (at /home/augustineonuora/.starknet_accounts/starknet_open_zeppelin_accounts.json):
- new_account:
  network: alpha-sepolia
  public key: 0x5beb0ab9deeaafc1d6191a9d92db8489886a7bbcee8ee87542ce5611d14c316
  address: 0x3965da894b54bced403a770dea36d76e57078d54167196dd5eb46d784f3da4
  salt: 0x8749a99325a7c553
  class hash: 0x5b4b537eaa2399e3aa99c4e2e0208ebd6c71bc1467938cd52c798c601e43564
  deployed: true
  legacy: false
  type: OpenZeppelin

- party_b:
  network: alpha-sepolia
  public key: 0x4e67bf4901cbaa6d37855be72dc8bef131379742d70169c8488aaa011388fc
  address: 0x774f4fbdac6dac3a87cc6968fa7bb3ba5d44f7b80ca53ec3ef5c4501a804d22
  salt: 0x8086786d679cc32f
  class hash: 0x5b4b537eaa2399e3aa99c4e2e0208ebd6c71bc1467938cd52c798c601e43564
  deployed: true
  legacy: false
  type: OpenZeppelin

To show private keys too, run with --display-private-keys or -p