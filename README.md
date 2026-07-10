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

## Project status — read this before running anything

This repository currently contains two different things, and it's
important not to conflate them:

1. **A working prototype of the matching engine and the disclosure
   feature** (`/api`, `/matcher`, `/frontend`), built and tested during
   the application window. This proves the off-chain half of the product
   — order matching, fee accounting, and encrypted trade confirmations
   — works end to end.
2. **The on-chain atomic settlement contract is not yet built.** The
   prototype currently "settles" trades by having the Node.js matcher
   call its own API — which is exactly the intermediary-trust problem
   Accordia is supposed to eliminate. `BUILD_GUIDE.md` is the step-by-step
   plan for replacing that with the real two-leg atomic-fill Cairo
   contract described in the pitch (§5b).

**Do not treat the current prototype as the finished product.** It's
evidence the surrounding logic works, not a claim that trustless
settlement is already implemented.

```
accordia/
├── PITCH.md                          Full investor pitch
├── BUILD_GUIDE.md                    Step-by-step implementation & testing plan
├── README.md                         you are here
├── api/
│   └── server.js                     Disclosure/confirmation feature — built & tested
├── matcher/
│   └── matcher-server.js             Off-chain order matching engine — built & tested
├── frontend/
│   └── index.html                    Dashboard UI — functional, talks to both servers
└── contracts/
    ├── accordia_disclosure_registry.cairo   On-chain viewing-key/disclosure anchor (blueprint)
    └── interfaces/i_strk20_shielded.cairo   STRK20 interface placeholder (pending final ABI)
```

---

## Run the existing prototype (off-chain half only)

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
open frontend/index.html
```

In the dashboard: submit a **sell** order as one trader, then a matching
**buy** order as another. They match instantly, an encrypted trade
confirmation appears in the vault panel, and the fee ticker updates.
This flow was tested end-to-end with real curl transcripts during the
application window — it's real logic, not illustrative code. What it
does **not** yet do is settle trustlessly on-chain — see BUILD_GUIDE.md.

---

## What's real vs. simulated

| Component | Status |
|---|---|
| Order matching engine, fee accounting | **Real logic**, in-memory (production version needs persistence) |
| Trade-confirmation / disclosure feature | **Real logic and real encryption** (AES-256-GCM), running against a mocked chain anchor |
| On-chain atomic settlement | **Not built** — this is BUILD_GUIDE.md's entire subject |
| On-chain disclosure anchoring | **Blueprint only** — `accordia_disclosure_registry.cairo` is written but not compiled/deployed |
| STRK20 native calls (shield/unshield/transfer_private) | **Interface drafted, pending StarkWare's finalized ABI** |
| Frontend | **Fully functional** against the two local prototype servers |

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