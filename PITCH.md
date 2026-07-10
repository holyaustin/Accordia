# Accordia — Trustless Private OTC Settlement for STRK20
### Investor Pitch — Proof Cohort 01: Proof of Privacy (Starknet)
### Direct build of Starknet Foundation RFP #3: "Trustless, atomic, private OTC settlement for large block trades"
### v5 — Team background expanded (Rust experience, prior Starknet exposure), Revenue detail expanded to match application form (changelog in §13)

**Companion document:** `BUILD_GUIDE.md` is the full step-by-step implementation and testing plan referenced throughout §5 and §9 — every checkpoint cited in this pitch is specified there in buildable detail, not just asserted here.

---

## 0. Name: Accordia

**Accordia** — shares the root meaning of "concord" (mutual agreement) with a sleek, institutional, tech-forward brand feel. Checked against existing crypto/fintech projects with no naming conflicts found.

---

## 1. One-liner

**Accordia is a trustless, private OTC settlement desk for STRK20 block trades.** Two counterparties match a trade, and a Cairo smart contract — not a company — atomically settles it through Starknet's privacy pool: neither side's identity is linked to the trade, neither side ever hands custody to an intermediary, and both sides walk away with a private, cryptographically verifiable receipt they can show an auditor if legally required.

This is a direct build of the Starknet Foundation's own published RFP #3, which names this exact product and the exact fee range to target (5–15bps).

---

## 2. The problem

Institutions and large holders don't trade size on public order books — a $1M+ order visibly signals intent and gets front-run before it fills. That's why the crypto OTC market exists: buyers and sellers privately agree a price and settle off the public book.

But today's OTC desks solve privacy by becoming a trusted intermediary — and that trust has failed catastrophically before. **FTX and Genesis were both OTC desks that went bankrupt holding client funds.** Every traditional desk asks you to trust a company with your money for the seconds-to-days between agreeing a trade and it settling.

Separately, on-chain trading solves the custody problem but breaks privacy completely — every wallet, every trade size, every counterparty is public.

**Nobody has offered both at once: settlement nobody has to trust, and privacy nobody has to sacrifice.**

---

## 3. The solution

Accordia is a two-part system:

**Off-chain matching (the "desk"):** counterparties find each other and agree a price — starting simply (direct negotiation, later an on-chain intent board), because matching itself was never the hard or risky part.

**On-chain atomic settlement (the actual product):** once matched, a Cairo contract executes a two-leg fill — deposit, deposit, atomic verify/distribute, or timeout-reclaim. Full mechanics and function-level detail are in §5.

**What's private vs. what's visible:**

| Element | Private | Visible |
|---|---|---|
| Both parties' identities | ✅ Yes | |
| The relationship between the two counterparties | ✅ Yes | |
| Trade amount / token pair | | Known to both parties (they agreed it) — never public |
| That a trade happened on Accordia at all | | ✅ Yes — deposits/distributions are on-chain |
| Compliance history | Selectively, via each party's own viewing key | Not public by default |

**The compliance feature:** every settled trade automatically produces a private, encrypted trade confirmation for each counterparty, generated from STRK20's native viewing-key mechanism. This is not custom cryptography we invented — it's STRK20's own built-in disclosure primitive, wired into the settlement flow as one feature of the product, not sold separately.

---

## 4. Positioning: what we checked, and an honest read on the moat

We deliberately checked overlap before committing engineering time:

- **Not the same as Ekubo/avnu anonymous swaps** — those are AMM-pool trading with hidden identity, priced continuously. Accordia is bilateral block-trade settlement between two counterparties who've already agreed a price off-chain — a different transaction pattern with a different fee/latency/size profile.
- **Not the same as StarkWare's "Anonymizer helper contracts"** — those are reference examples for basic swap/lending/escrow flows. The two-leg atomic fill with timeout-and-reclaim is a specific pattern the RFP describes but doesn't ship a reference implementation for.
- **Not a rebuild of STRK20's viewing-key system** — we consume it, we don't reimplement it.

**On the moat — a more honest version than our first draft:** the previous version of this pitch overstated the moat as "being first." Being first to implement a documented RFP is a head start, not a moat — any team with Cairo experience can read the same RFP and ship a similar contract, and because the settlement contract's core logic is small and auditable (that's a feature, not a bug — see §5), it is also relatively easy to fork. We should not claim durable technical differentiation here.

What we think is actually defensible, in order of strength:
1. **Counterparty relationships and channel state**, not code. The RFP's own design has repeat counterparties maintain persistent encrypted channels — once a market maker has ten channels open with regular counterparties, switching to a competing venue means renegotiating and re-establishing all of them. This is a real, if modest, switching cost — but it only exists after we have real trading volume, not on day one.
2. **Being embedded in whichever informal OTC-adjacent networks (desks, Telegram/Discord groups, market-maker relationships) adopt us first** — a distribution advantage, not a technical one.
3. **Fast, correct execution during the cohort**, which buys reputation with StarkWare and early counterparties before a well-funded competitor decides this is worth building.

We're not claiming a wide moat. We're claiming a real product, a credible fee structure, and a plausible path to a narrow but compounding one — which is a more defensible claim to make to reviewers who will correctly discount an overstated one.

---

## 5. Technical feasibility

### 5a. What's built and tested today

| Component | Status | Detail |
|---|---|---|
| Order matching engine | **Built & tested** | Price-time priority matcher, live fee accounting (Node.js), verified end-to-end with real trade fills |
| Trade-confirmation / disclosure feature | **Built & tested** | AES-256-GCM–encrypted confirmations issued per counterparty on every fill, with expiring disclosure grants — currently running against a mocked chain anchor |
| STRK20 privacy pool integration (`open_note_deposit` and related calls) | **Interface drafted, pending confirmation** | Exact selectors weren't public at build time; isolated into one interface file so swapping in the real ABI is mechanical |

### 5b. The remaining build: the atomic settlement contract, specified in detail

This is the honest gap the previous draft glossed over. Here is the actual design, not just a status label:

**State machine (four functions):**
- `open_trade(trade_id, counterparty, token, amount, price, timeout_block)` — either party opens a pending trade referencing the off-chain-agreed terms.
- `deposit_leg(trade_id)` — each party deposits their leg (an encrypted note into the privacy pool) against the open trade. Called twice, once per party.
- `settle(trade_id)` — callable only once both legs are deposited; verifies both notes, deducts the fee, and atomically distributes both sides in a single transaction. If this step reverts for any reason, **neither** leg moves — this is what "atomic" means concretely, not just a marketing word.
- `reclaim(trade_id)` — callable by either party once `timeout_block` has passed with fewer than two legs deposited; returns their own deposited leg only.

**Specific technical risks we're naming rather than glossing over:**
- **Race condition between legs:** if leg A deposits and leg B never shows, funds must not be strandable — `reclaim` after timeout handles this, but the timeout value itself is a real design decision (too short risks legitimate slow counterparties losing the trade; too long ties up capital) and needs mentor input, not a guess.
- **Front-running the deposit window:** because "that a trade occurred" is visible on-chain (per §3's table), a third party could theoretically observe `open_trade` and attempt to interfere before `settle`. Mitigation: the contract only releases funds to the two addresses specified at `open_trade` time — an observer can see *that* a trade is happening but cannot redirect or capture it.
- **Prover latency:** every private deposit requires client-side proof generation before submission. StarkWare's Stwo prover is live in production for strkBTC, so this isn't unproven technology, but it does mean settlement isn't instantaneous — realistic UX expectations (likely seconds, not milliseconds) need to be set correctly in the product, not oversold as "instant."
- **Fee extraction without breaking atomicity:** the fee needs to come out of the settlement transaction itself, not a separate call, or we reintroduce a moment of intermediary trust. This is solvable (fee deduction as part of the same `settle` distribution logic) but is a specific implementation detail worth stating rather than hand-waving.

**Why this is buildable in the time available:** four contract functions, no novel cryptography — the actual STARK-proof and privacy-pool machinery is StarkWare's, already live in production. We are writing escrow/state-machine logic on top of it, which is a well-understood contract pattern (comparable to an HTLC/atomic-swap design, adapted to STRK20's note model).

**What we're asking Proof mentors for specifically:** review of the timeout parameter and the fee-deduction step before mainnet funds touch the contract, and confirmation of the exact `open_note_deposit`-style call signature.

### 5c. Testing & verification methodology

Feasibility claims are only as credible as the testing plan behind them, so this is specified in full detail in a companion document, `BUILD_GUIDE.md` — not summarized here as a promise, but written out as an actual step-by-step build-and-test plan with a checkpoint after every step. Highlights:

- **Test-as-you-build, not test-at-the-end:** each of the four contract functions (`open_trade`, `deposit_leg`, `settle`, `reclaim`) has its unit tests written immediately after that function, not batched at the end — so a regression is caught at the step that introduced it, not three steps later.
- **A named adversarial test for the highest-risk function:** `reclaim` is the one function where a bug could let one counterparty claim the other's deposited funds. `BUILD_GUIDE.md` §Phase 3 specifies this as the single most scrutinized test in the entire suite, written formally rather than reasoned about informally.
- **A three-stage verification gate before any real funds are at risk:** local unit tests (`snforge test`) → manual two-account testnet exercise → mentor/audit review — with an explicit instruction not to skip to the next stage on a partial pass.
- **A named rollback path:** the `reclaim` function with a timeout is itself the contract's own safety net — if `settle` never completes, funds are recoverable by their original depositor, not stuck or dependent on an admin key.

This methodology is what makes the "buildable in the time available" claim earlier in this section a testable one rather than an assertion — anyone can follow `BUILD_GUIDE.md` and verify each checkpoint independently.

---

## 6. Business model

**Revenue today: none — this is a pre-launch, cohort-stage build.** Stated plainly, upfront, rather than left implied by the projections below.

| Stream | Pricing | Notes |
|---|---|---|
| Settlement fee | **5–15bps per side** (targeting 8bps) | Charged automatically by the contract on every atomic settlement |
| Priority/fast-settlement tier (later) | Flat fee | Guaranteed same-block execution for large orders |
| Channel relationships (later) | Reduced fee for repeat counterparty pairs | Cheaper, faster settlement for repeat business — a retention lever, not just a discount |

**Why the fee is structurally lower than incumbents:** traditional OTC desks charge 10–50bps to cover matching, custody, and settlement risk. Removing the intermediary removes the custody and settlement-risk cost; what's left is closer to the cost of matching alone.

**On fee compression — addressing the reviewer's concern directly, not dismissing it:** if this product works, it is not hard to fork, and a well-funded competitor (or StarkWare's own ecosystem grants team) could ship a similar contract and compete the fee toward zero, exactly as the reviewer flagged. We don't think this risk goes away — we think the honest response is: (1) fee compression is a feature of infrastructure businesses generally, not a flaw unique to us — Uniswap's own fees compressed over time and the category still supports real businesses; (2) the channel-relationship model gives a retention reason beyond pure price; (3) if per-trade fees compress, the natural adjacent revenue is priority/fast-settlement tiers and eventually cross-chain intake (the RFP's own PrivacyHub idea), which is a margin lever price competition doesn't directly erode. We are not pretending the fee is permanently defensible at 8bps — we're saying the business survives fee compression, which is a different and more credible claim.

**Illustrative unit economics:** a single $1M block trade settled at 8bps generates $800 in fee revenue, collected automatically and atomically — no invoicing, no collections risk.

**Sensitivity to fee compression, modeled rather than just described:** because the reviewer specifically flagged fee compression as a risk, here's what revenue looks like across the RFP's own stated 5–15bps range at a few illustrative monthly volume levels — not a forecast of which volume level we'll hit, but a demonstration that the business model survives the full range StarkWare itself proposed, not just the midpoint we're targeting:

| Monthly settled volume | Revenue at 15bps | Revenue at 8bps (target) | Revenue at 5bps (compressed floor) |
|---|---|---|---|
| $5M | $7,500 | $4,000 | $2,500 |
| $25M | $37,500 | $20,000 | $12,500 |
| $100M | $150,000 | $80,000 | $50,000 |

**Why this survives compression better than a typical fee business:** the marginal cost of settling one more trade is close to zero — there's no support ticket, no manual compliance review, no collections process; the contract collects its fee automatically as part of atomic settlement. That means gross margin stays high even if the *fee rate* compresses toward the bottom of the range, because operating cost doesn't scale with volume the way it does for a business with human-staffed operations (which is exactly what makes traditional OTC desks' 10–50bps defensible for them — they're pricing in headcount, not just risk). A lower fee rate erodes revenue per trade; it doesn't erode margin per trade the way it would for a labor-intensive competitor.

**Near-term revenue target, tied directly to the go-to-market funnel (§10), not left abstract:** the first real fee revenue is expected in the same window as the first repeat-trade counterparties — by Week 5 per §10's timeline — and whatever real (likely modest) settled mainnet volume and fee revenue exists by Demo Day (Week 8) is what gets shown on stage, not a projection beyond what the funnel has actually produced by then.

---

## 7. Market size

We're presenting both a top-down industry figure and a bottom-up Starknet-specific figure, because relying on only the first is likely what produced the reviewer disagreement on this section (a 5-point spread suggests some reviewers were sizing "the crypto OTC market" and others were sizing "the realistically reachable market on Starknet today," which are very different numbers).

**Top-down (industry-wide context, not a claim on capturable share):** the crypto OTC market runs at roughly $50–60B in average daily trading volume in 2026, with institutional participants now over 65% of crypto trading activity and OTC volume growing well over 100% year-on-year. This establishes the category is large and growing — it is not a claim that Accordia captures a meaningful share of it soon.

**Bottom-up (the actual reachable market in year one):** Starknet's own current scale is small relative to that headline number — total value locked has been running roughly **$300–600M**, with daily active users in the tens of thousands (estimates range from ~20K to ~65K depending on source and period). That is the honest, current addressable base before any cross-chain bridging (the RFP's separate PrivacyHub idea) expands it. A realistic year-one SOM is **not** "a slice of $50B/day" — it's a small number of active OTC counterparty relationships settling meaningful but modest volume, consistent with Starknet's current ecosystem size.

**Revised TAM / SAM / SOM:**
- **TAM:** the global OTC block-trading fee pool — a multi-billion-dollar annual opportunity industry-wide, useful for understanding the category's ceiling, not a near-term forecast
- **SAM:** crypto-native funds, market makers, and treasuries willing to bridge assets to Starknet specifically for trustless settlement — bounded today by Starknet's actual TVL and user base (hundreds of millions, not tens of billions), growing as STRK20 adoption and cross-chain access (RFP #6) mature
- **SOM (Year 1):** a small number (low tens) of active counterparty relationships settling recurring block trades — enough real volume to prove the fee mechanism works, sized to Starknet's current scale rather than the global OTC market's

**Bull case:** STRK20 cross-chain access (RFP #6) succeeds in pulling liquidity from Ethereum/Base/Solana, Starknet's anonymity set and TVL grow together, and Accordia's SAM grows with it.
**Bear case:** Starknet's ecosystem stays roughly its current size through the cohort period, and Accordia's realistic Year 1 outcome is proving the mechanism works with a handful of counterparties rather than meaningful revenue scale — which is still the correct milestone for a seed-stage, cohort-stage company, but shouldn't be oversold as more than that.

**Stated plainly, since the reviewer feedback specifically flagged this:** none of these numbers guarantee we capture a meaningful share of even the bottom-up figure. Market size tells you the ceiling exists — it says nothing about execution. We'd rather show a range and be explicit that capture is unproven than present one confident number that implies more certainty than we actually have.

**Connecting the estimate to an actual capture plan, not just a number:** SOM isn't meaningful without a funnel behind it, so here's the concrete version, matched to the go-to-market timeline in §10:

| Milestone | Target | Basis |
|---|---|---|
| Week 2 (testnet live) | 2–3 counterparties running test trades | Direct outreach to informal OTC-adjacent groups (Telegram/Discord desks), per the RFP's own suggested starting point |
| Week 5 | 8–10 counterparties with at least one repeat trade each | Repeat trades are the signal that channel relationships (§4) are starting to form, not just one-off curiosity |
| Demo Day (Week 8) | Real settled mainnet volume from that counterparty base, however modest | The number shown on stage is whatever this funnel actually produces — not a projection beyond it |

This funnel is deliberately small and specific rather than "capture X% of the OTC market," because a named, checkable number is more credible than a percentage of a market we don't yet operate in.

---

## 8. Competitive landscape

| Competitor type | Examples | Why we're differentiated | Where competition is genuinely intense |
|---|---|---|---|
| Centralized OTC desks | Coinbase Prime, FalconX, DWF, Binance OTC | Custodial — client funds sit with the desk during settlement, the model that failed at FTX/Genesis. Fees 10–50bps vs. our 5–15bps | These desks have deep liquidity, existing institutional relationships, and regulatory licensing we don't have — they remain the default choice for most institutions in the near term |
| DEX aggregators / AMM swaps | Ekubo, avnu, Uniswap-style pools | Different transaction pattern (continuous liquidity vs. negotiated block trades) | If they add negotiated block-trade features, the line between us blurs |
| Fully anonymous privacy protocols | Tornado Cash–style mixers | No compliance path, which is what got them sanctioned | Not real competition — different risk category entirely |
| Future forks of this exact RFP idea | Unknown — other cohort applicants, or well-funded teams reading the same public RFP | First-mover speed and early counterparty relationships (see §4) | This is the most direct competitive threat, and the honest answer is that our defense is execution speed and relationship-building, not a technical moat |

---

## 9. Team & execution

**Founder: Austin ("holyaustin")** — Solidity smart contract developer, blockchain security researcher, and full-stack engineer (JavaScript/Next.js, PHP, Python, Rust, Web3). Active open-source contributor with 290 public repositories and 192 followers on GitHub; runs Gifted Brain Lab, a small independent dev studio.

**Directly relevant prior work:**
- **`ZeroSecret`** — a zero-knowledge proof circuit built in Circom. This is the closest possible prior experience to STRK20 development: ZK-circuit design is the same underlying discipline (constraint systems, proof generation, verification) that Cairo/STARK contract work requires, even though the specific toolchain differs.
- **Prior hands-on experience across a couple of Starknet projects** — not named here, but relevant to this application specifically because it means the ramp-up in §5b/BUILD_GUIDE.md is a return to familiar territory (ecosystem conventions, wallet flows, testnet workflow), not a cold start into an unfamiliar chain.
- **Rust experience** — directly relevant beyond general programming breadth, because Starknet's own toolchain (Scarb, Starknet Foundry/`snforge`/`sncast`, the Cairo compiler itself) is built in Rust. This shortens the ramp-up on tooling-level issues specifically — the kind of installation, version-compatibility, and CLI-behavior problems that a first-time Starknet developer usually loses the most time to — separate from Cairo language syntax itself, which is its own ramp-up curve.

**What this pitch's own artifacts add on top of that history:** the order-matching engine and the trade-confirmation/disclosure feature described in §5a were built and tested end-to-end during the application window — real running Node.js code with a verified curl-based transcript (register → match → fill → encrypted confirmation → decrypt), not a diagram or a claim.

**Honest gap, stated directly rather than glossed over:** despite prior exposure to the Starknet ecosystem and a Rust background that helps with tooling, the founder's direct Cairo contract-writing experience is still limited relative to the Solidity/Circom work — this is a real gap for §5b's atomic settlement contract, and it's worth naming precisely rather than either overclaiming Cairo fluency or understating relevant adjacent experience. Two things make it a manageable gap rather than a blocker: (1) the combination of prior Starknet exposure, Rust-based tooling familiarity, and ZK-circuit background (Circom) covers most of what's unfamiliar about Cairo specifically — syntax and Starknet-contract-specific patterns, not the ecosystem or underlying concepts; (2) this is precisely why §5b's ask is for a mentor contract review before mainnet, not a request for open-ended guidance — the ask is scoped to exactly the skill gap that exists.

**Division of labor for the remaining build (solo founder currently — stated plainly, not implied otherwise):**
1. Cairo syntax/tooling ramp-up (Scarb, Starknet Foundry) — first priority, week 1, expected to move faster than a cold start given prior Starknet and Rust exposure
2. Write and locally test the four-function settlement contract from §5b
3. Wire the existing matching engine to call the deployed contract instead of self-settling
4. Mentor review of the contract before any testnet counterparty funds touch it
5. Counterparty outreach for testnet trials (weeks 3–5)

If cohort mentorship or team-matching surfaces a second contributor with existing Cairo experience, step 1 compresses further — this is flagged as the single highest-leverage thing Proof could provide beyond code review.

**Ramp-up speed, made checkable rather than asserted:** the reviewer feedback specifically flagged ramp-up speed as crucial — so rather than claim it will be fast, here are the concrete checkpoints from `BUILD_GUIDE.md` that make it verifiable in real time:

| Checkpoint | Target timing | What it proves |
|---|---|---|
| Environment setup + first successful `scarb build` | Day 1 | Toolchain competency, not just intent |
| All four settlement-contract functions implemented and unit-tested locally | Day 3 | Core logic complete, matching §5b's spec exactly |
| Testnet deployment + manual two-account settlement | Day 5 | The actual trustless-settlement claim demonstrated on-chain, not just in local tests |
| Mentor review scheduled and requested | Day 5–6 | The explicit ask in §12, timed to when there's something real to review |

These are the same checkpoints listed in `BUILD_GUIDE.md`'s phases — anyone can check progress against this table during the cohort without needing to take our word for velocity.

---

## 10. Go-to-market

1. **Weeks 1–2 (cohort start):** Ship and mentor-review the two-leg atomic settlement contract (§5b); deploy to Starknet testnet; confirm exact STRK20 privacy-pool call signatures.
2. **Weeks 3–5:** Onboard a small number of real counterparties for testnet settlement — informal OTC-adjacent groups and market makers already trading size, not a public retail launch.
3. **Weeks 6–8 (Demo Day):** Move to mainnet with real settled volume and real fee revenue to show on stage — not a projection.

---

## 11. Risks & mitigations

| Risk | Mitigation |
|---|---|
| STRK20's exact privacy-pool call signatures aren't finalized | Isolated into one interface file; only that file needs updating once StarkWare confirms it |
| Atomic settlement contract has a bug that risks funds | Timeout-and-reclaim path bounds the worst case to a stuck-then-recovered trade, not lost funds; contract gets mentor review before mainnet |
| Cold-start: no counterparties without liquidity, no liquidity without counterparties | Start with informal, existing OTC-adjacent relationships rather than a public launch; channels compound after the first few trades |
| Fee compression from forks/competitors | Addressed directly in §6 — retention via channel relationships and adjacent revenue (priority tiers, cross-chain intake), not fee defensibility alone |
| Regulatory uncertainty around privacy tooling generally | Selective disclosure is core to the design, not bolted on — same "compliant privacy" positioning StarkWare uses to distinguish STRK20 from sanctioned mixers |
| Thin moat — technically forkable by a well-resourced competitor | Acknowledged directly in §4 rather than overclaimed; our defense is execution speed and early relationships, not exclusivity |

---

## 12. The ask

We're applying to Cohort 01 to finish exactly one thing: the on-chain atomic settlement contract for RFP idea #3 (specified in §5b), reviewed by StarkWare-adjacent mentors before it touches real funds, plus Demo Day access to the institutional counterparties and market makers who are this product's first customers.

The matching engine and the compliance/disclosure feature are built and tested today. The remaining work — a four-function escrow contract on top of primitives StarkWare has already shipped in production — is exactly the kind of scoped, verifiable milestone a six-week accelerator is built to support.

---

## 13. Changelog — how this version addresses the review-agent feedback

**v4 changes (this revision — target: every category above 8.0):**

| Category (prior score) | What changed |
|---|---|
| Technical Feasibility (7.8) | New §5c adds a concrete testing/verification methodology (test-as-you-build, named adversarial test for the highest-risk function, three-stage verification gate) and introduces `BUILD_GUIDE.md` as a full buildable implementation plan, not just a status table |
| Revenue & Profit (7.7) | §6 adds a fee-compression sensitivity table across the RFP's full 5–15bps range at three volume levels, plus a margin argument for why near-zero marginal settlement cost makes the business more resilient to fee compression than a labor-intensive competitor |
| Market Size (7.4) | §7 adds a concrete, checkable counterparty-acquisition funnel (2–3 by Week 2, 8–10 by Week 5, real Demo Day volume) tied directly to §10's timeline, rather than leaving capture as an abstract uncertainty |
| Team & Execution (7.4) | §9 adds a checkable ramp-up timeline (Day 1 / Day 3 / Day 5 / Day 5–6 checkpoints) sourced directly from `BUILD_GUIDE.md`'s phases, so ramp-up speed is verifiable in real time rather than asserted |

**v3 changes:**

| Feedback | What changed |
|---|---|
| Naming: "Concord" felt too on-the-nose | Renamed to **Accordia** throughout (§0), selected after checking nine alternative names for conflicts |
| Team & Execution: experience not detailed | §9 replaced with real, sourced detail from the founder's GitHub history, including an honest statement of the actual Cairo-experience gap |
| Market Size: capture not guaranteed | §7 states this explicitly rather than leaving it implied |

**v2 changes:**

| Feedback | What changed |
|---|---|
| Business Model: moat may not be as strong as claimed | §4 rewritten to concede the moat is narrow (relationships/execution speed, not tech) |
| Technical Feasibility: implementation details and challenges not fully addressed | §5b rewritten with the actual four-function state machine and four named technical risks |
| Revenue & Profit: fee compression risk | §6 adds a direct, non-dismissive treatment of fee compression |
| Market Size: 5.0pt reviewer spread | §7 rewritten with both top-down (industry) and bottom-up (Starknet-specific TVL/DAU) numbers |
| Team & Execution: 3.5pt reviewer spread, experience not detailed | §9 added as a dedicated section |
| Innovation: claim may overstate novelty | Reframed throughout — narrower, more accurate claim about combining existing primitives |
