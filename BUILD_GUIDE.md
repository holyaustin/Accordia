# Accordia — Step-by-Step Implementation & Testing Guide

**Read this before anything else:** Starknet's tooling (Scarb, Starknet
Foundry/snforge, Cairo syntax) moves fast — version numbers and even
CLI flag names in this guide can go stale between when it's written and
when you run it. An earlier draft of this guide hardcoded a Scarb
version that was already behind what a fresh `scarb new` produced days
later. Treat every version number and CLI flag below as "true as of
writing, verify against your own `--version`/`--help` output before
trusting it" — not as a fixed spec. Where it matters most, this guide
says so explicitly.

**Status: Phases 0–4 verified end-to-end on Sepolia testnet** — a real instance of this exact contract is deployed and has completed a real two-party atomic settlement. Class hash `0x41b17be9eb25c9d29d942450dbf64202e3f898cc4d4d137a1084f7d48d3e8c8`, contract address `0x04b5aa0c7030898d776b64a98ea89337a064a6ae3b76d4263455499686b41084`. Phases 5 (real STRK20 fund movement) and 6 (frontend/matcher wiring) remain — see README.md's Live Deployment section for current status.

This guide takes you from zero to a tested, testnet-deployed atomic
settlement contract, wired to the existing matching-engine prototype.
Every step lists its prerequisites explicitly. Do not skip a
prerequisite check — the most common reason a Cairo build fails on a
first attempt is a version mismatch between Scarb, Starknet Foundry,
and the Cairo compiler, and each step below tells you exactly which
versions need to agree.

**Who this is for:** someone with Solidity/general smart-contract
experience but no prior Cairo experience (this matches the team
background stated in PITCH.md §9).

**Total estimated time:** 3–5 focused days for a first-time Cairo
developer, before counterparty testing begins. This guide breaks that
into checkpoints so you can measure progress against it.

---

## Phase 0 — Environment setup

### Step 0.1 — Confirm system prerequisites

**Prerequisite:** a Linux, macOS, or WSL2-on-Windows machine. Native
Windows (non-WSL) is not well supported by Starknet tooling.

Check what you already have:
```bash
uname -a          # confirm you're on Linux/macOS/WSL2
curl --version     # needed for the installers below
git --version       # needed to clone reference repos
```

If `curl` or `git` are missing, install them via your system package
manager (`apt install curl git` on Debian/Ubuntu, `brew install curl git`
on macOS) before continuing.

### Step 0.2 — Install Scarb (the Cairo package manager/build tool)

**Prerequisite:** Step 0.1 complete.

```bash
curl --proto '=https' --tlsv1.2 -sSf https://docs.swmansion.com/scarb/install.sh | sh
```

Verify:
```bash
scarb --version
```

**Important — do not hardcode a version number from this guide or any other document.** Cairo/Scarb ship frequently, and a version pinned in written documentation goes stale fast — this is exactly the mistake an earlier draft of this guide made. The correct source of truth is always the output of `scarb --version` on your own machine, run today. Write down both the Scarb version and the Cairo version it reports — every other tool below must match these exactly.

### Step 0.3 — Install Starknet Foundry (testing framework)

**Prerequisite:** Step 0.2 complete, and you have your actual installed Cairo version written down.

```bash
curl --proto '=https' --tlsv1.2 -sSf https://foundry-rs.github.io/starknet-foundry/scripts/install.sh | sh
snfoundryup
```

Verify:
```bash
snforge --version
sncast --version
```

**Checkpoint:** confirm the Cairo version `snforge --version` reports matches Scarb's exactly. If they don't match, run `snfoundryup` again, or check the [Starknet Foundry release notes](https://github.com/foundry-rs/starknet-foundry/releases) for the minimum Scarb version required by your installed snforge — this minimum has moved before (e.g. it moved from 2.14.0 to 2.16.1 in one recent release) and will move again, so check the notes live rather than trusting a number written down in advance. Do not proceed with a version mismatch.

### Step 0.4 — Install Node.js (for the existing prototype and integration scripts)

**Prerequisite:** none beyond Step 0.1.

Confirm you already have this (the existing prototype requires it):
```bash
node --version   # need 18+
```
If missing, install via nodejs.org or a version manager (`nvm install 18`).

### Step 0.5 — Set up a Starknet testnet account and get testnet funds

**Prerequisite:** Steps 0.2–0.3 complete.

This is the official flow per the [Starknet Foundry account docs](https://foundry-rs.github.io/starknet-foundry/starknet/account.html), verified directly against current documentation rather than assumed:

```bash
sncast account create --network sepolia --name my_account
```

This creates account information (private key, address) locally without deploying it yet, and prints something like:

```
Success: Account created
Address: 0x[..]
Account successfully created but it needs to be deployed. The estimated
deployment fee is [..] STRK. Prefund the account to cover deployment
transaction fee.
After prefunding the account, run:
sncast --accounts-file [..]accounts.json account deploy --url [..] --name my_account
```

**Read that output carefully — it tells you the exact next command,** including the accounts file path it used. By default this is `~/.starknet_accounts/starknet_open_zeppelin_accounts.json`.

**Prefund the printed address** with testnet STRK before deploying. The official Sepolia faucet is https://starknet-faucet.vercel.app — request tokens to the address printed above.

Once funded:

```bash
sncast account deploy --network sepolia --name my_account
```

Expected output:
```
Success: Account deployed
Transaction Hash: 0x[..]
```

**Verify the account exists and is deployed:**
```bash
sncast account list
```
Confirm your account shows `deployed: true`.

**If `--network sepolia` fails with an RPC "incompatible version" error** (this happened once during this project's own development — see the troubleshooting table at the end of this guide): the `--network` flag uses a randomly-selected free public RPC provider, and one of those providers can occasionally be ahead of what your installed `sncast` supports. Work around it by pinning a specific, verified-compatible provider with `--url` instead:
```bash
sncast get spec-version --url <candidate RPC URL>
```
Use whichever URL reports a spec version your `sncast` supports, either by passing `--url <that URL>` in place of `--network sepolia` on each command, or by setting it once in `snfoundry.toml`:
```toml
[sncast.default]
url = "<YOUR_VERIFIED_COMPATIBLE_RPC_URL>"
```
This is a fallback for a specific real error, not the default recommended path — start with `--network sepolia` as documented above, and only switch to a pinned `--url` if you hit that specific error.

**Checkpoint for Phase 0:** you can run `scarb --version`, `snforge
--version`, `sncast --version`, and `node --version` without errors,
`sncast account list` shows your account with `deployed: true`. Do not
proceed to Phase 1 until this succeeds.

---

## Phase 1 — Project scaffolding

### Step 1.1 — Create the Cairo project

**Prerequisite:** Phase 0 complete.

```bash
cd accordia/contracts
scarb new accordia_settlement --name accordia_settlement
cd accordia_settlement
```

This creates a standard Scarb project layout:
```
accordia_settlement/
├── Scarb.toml
└── src/
    └── lib.cairo
```

### Step 1.2 — Configure Scarb.toml for a Starknet contract with testing support

**Prerequisite:** Step 1.1 complete.

**Do not copy version numbers from this or any other guide verbatim.**
Open the `Scarb.toml` that `scarb new` generated, and set the versions
to exactly what your own `scarb --version` and `snforge --version`
reported in Phase 0 — not a number written down in a document, since
these move fast (Starknet Foundry's own minimum-Scarb requirement has
shifted between recent releases). The structure below is current as of
this guide's writing and matches what a fresh `scarb new` + Starknet
Foundry setup produces; fill in the version fields from your own
toolchain output:

```toml
[package]
name = "accordia_settlement"
version = "0.1.0"
edition = "2024_07"

[dependencies]
starknet = "<your `scarb --version`'s reported Cairo/starknet version>"

[dev-dependencies]
snforge_std = "<must exactly match your `snforge --version` output>"
assert_macros = "<match your Cairo version>"

[[target.starknet-contract]]
sierra = true

[scripts]
test = "snforge test"

[tool.scarb]
allow-prebuilt-plugins = ["snforge_std"]
```

Two things worth understanding, not just copying:
- **`[dev-dependencies] snforge_std`** is what gives you `declare`,
  `ContractClassTrait`, and the cheatcode functions used in Phase 2/3's
  tests. Without this section and a version that matches your installed
  `snforge` exactly, test compilation fails with errors that look
  unrelated to the actual missing dependency.
- **`[scripts] test = "snforge test"`** means `scarb test` will run your
  Starknet Foundry tests directly — useful shorthand used later in this
  guide.

**Checkpoint:** run `scarb build` right now, before writing any real
logic, on the default `lib.cairo` Scarb generated. It should succeed.
If it doesn't, resolve the toolchain/version error before writing any
Accordia-specific code.

### Step 1.3 — Bring in the existing interface blueprint

**Prerequisite:** Step 1.2's checkpoint passed.

Copy the previously-written interface file into the new project so it
compiles as part of the same package:
```bash
mkdir -p src/interfaces
cp ../interfaces/i_strk20_shielded.cairo src/interfaces/
```

Add it to `src/lib.cairo`:
```cairo
mod interfaces {
    mod i_strk20_shielded;
}
mod accordia_settlement;
```

**Checkpoint:** `scarb build` should still succeed (the interface file
alone, with no implementation calling it yet, should compile cleanly).

---

## Phase 2 — Write the settlement contract

This implements the four-function state machine specified in PITCH.md
§5b: `open_trade`, `deposit_leg`, `settle`, `reclaim`.

### Step 2.1 — Write the contract interface (trait definition)

**Prerequisite:** Phase 1 complete.

Create `src/accordia_settlement.cairo` and start with the interface —
writing the interface before the implementation forces you to think
through the full function signatures before dealing with storage
details:

```cairo
#[starknet::interface]
trait IAccordiaSettlement<TContractState> {
    fn open_trade(
        ref self: TContractState,
        trade_id: felt252,
        counterparty: starknet::ContractAddress,
        token: starknet::ContractAddress,
        amount: u256,
        price: u256,
        timeout_block: u64
    );
    fn deposit_leg(ref self: TContractState, trade_id: felt252, proof: Span<felt252>);
    fn settle(ref self: TContractState, trade_id: felt252);
    fn reclaim(ref self: TContractState, trade_id: felt252);
    fn get_trade_status(self: @TContractState, trade_id: felt252) -> u8;
}
```

**Checkpoint:** `scarb build` succeeds with just the trait defined (no
implementation body yet needed for a trait declaration to compile).

### Step 2.2 — Define storage

**Prerequisite:** Step 2.1 complete.

```cairo
#[starknet::contract]
mod AccordiaSettlement {
    use starknet::{ContractAddress, get_caller_address, get_block_number};
    use starknet::storage::{
        Map, StorageMapReadAccess, StorageMapWriteAccess,
        StoragePointerReadAccess, StoragePointerWriteAccess,
    };

    #[storage]
    struct Storage {
        trade_party_a: Map<felt252, ContractAddress>,
        trade_party_b: Map<felt252, ContractAddress>,
        trade_token: Map<felt252, ContractAddress>,
        trade_amount: Map<felt252, u256>,
        trade_price: Map<felt252, u256>,
        trade_timeout: Map<felt252, u64>,
        leg_a_deposited: Map<felt252, u8>,
        leg_b_deposited: Map<felt252, u8>,
        trade_status: Map<felt252, u8>,   // 0=open, 1=settled, 2=reclaimed
        fee_bps: u16,
    }
}
```

**Checkpoint:** `scarb build` succeeds with storage defined and no
function bodies implemented yet (stub them with `panic!('not
implemented')` if the compiler requires bodies to match the trait).

**Why both import groups are needed — a real bug caught during this project's actual deployment, not a hypothetical:** `Map<K, V>` fields (everything above except `fee_bps`) use `StorageMapReadAccess`/`StorageMapWriteAccess`. Plain scalar fields — `fee_bps: u16` here — use the separate `StoragePointerReadAccess`/`StoragePointerWriteAccess` traits instead. Importing only the Map traits compiles fine right up until you try to `.read()` or `.write()` the plain field, at which point `scarb build` fails with a long `E0002` trait-inference error that doesn't obviously point back to a missing import. If you add any other plain (non-Map) storage field later, remember it needs this second trait pair too.

### Step 2.2b — Add the constructor

**Prerequisite:** Step 2.2 complete.

The fee rate is set once at deploy time via the constructor, not hardcoded — this is what lets you pass `--arguments '8'` at deploy time for an 8bps fee (matching PITCH.md §6) without editing the contract itself:

```cairo
#[constructor]
fn constructor(ref self: ContractState, fee_bps: u16) {
    self.fee_bps.write(fee_bps);
}
```

Place this inside the same `mod AccordiaSettlement { ... }` block, after the `Storage` struct and before the trait implementation in Step 2.3.

**Checkpoint:** `scarb build` still succeeds.

### Step 2.3 — Implement open_trade

**Prerequisite:** Step 2.2 complete.

```cairo
fn open_trade(
    ref self: ContractState,
    trade_id: felt252,
    counterparty: ContractAddress,
    token: ContractAddress,
    amount: u256,
    price: u256,
    timeout_block: u64
) {
    let caller = get_caller_address();
    let existing_status = self.trade_status.read(trade_id);
    assert(existing_status == 0_u8, 'TRADE_ALREADY_EXISTS');
    let current_block = get_block_number();
    assert(timeout_block > current_block, 'TIMEOUT_MUST_BE_FUTURE');

    self.trade_party_a.write(trade_id, caller);
    self.trade_party_b.write(trade_id, counterparty);
    self.trade_token.write(trade_id, token);
    self.trade_amount.write(trade_id, amount);
    self.trade_price.write(trade_id, price);
    self.trade_timeout.write(trade_id, timeout_block);
    self.trade_status.write(trade_id, 0_u8);
}
```

**Test as you go — do not wait until the whole contract is written.**
Write this test now, before moving to Step 2.4:

```cairo
#[cfg(test)]
mod tests {
    use super::*;
    use snforge_std::{
        declare, ContractClassTrait, DeclareResultTrait,
        start_cheat_caller_address, stop_cheat_caller_address,
    };

    #[test]
    fn test_open_trade_succeeds() {
        // deploy, call open_trade, read back trade_status == 0
        // (full deploy boilerplate in Step 3.1 — write this test body
        // once that boilerplate exists, don't skip ahead without it)
    }

    #[test]
    #[should_panic(expected: ('TIMEOUT_MUST_BE_FUTURE',))]
    fn test_open_trade_rejects_past_timeout() {
        // call open_trade with timeout_block in the past, expect panic
    }
}
```

**Note on the import list above:** `DeclareResultTrait` is required
alongside `declare` and `ContractClassTrait` in current snforge_std —
without it, `declare(...).unwrap().contract_class()` in Step 3.1 fails
to compile with an error that doesn't obviously point back to a missing
import. This is exactly the kind of version-sensitive detail worth
double-checking against the current [Starknet Foundry testing
docs](https://foundry-rs.github.io/starknet-foundry/testing/contracts.html)
rather than trusting any single guide, including this one.

### Step 2.4 — Implement deposit_leg

**Prerequisite:** Step 2.3 complete and its checkpoint test passes.

```cairo
fn deposit_leg(ref self: ContractState, trade_id: felt252, proof: Span<felt252>) {
    let caller = get_caller_address();
    let party_a = self.trade_party_a.read(trade_id);
    let party_b = self.trade_party_b.read(trade_id);
    assert(caller == party_a || caller == party_b, 'NOT_A_TRADE_PARTY');
    assert(self.trade_status.read(trade_id) == 0_u8, 'TRADE_NOT_OPEN');

    // MOCK-TO-REPLACE: this is where the real STRK20 note-deposit call
    // goes once the exact open_note_deposit-style selector is confirmed
    // (see interfaces/i_strk20_shielded.cairo). For now this only records
    // that a deposit happened; it does not yet move real shielded funds.
    // Replace this block once StarkWare's ABI is confirmed — do not
    // deploy to mainnet with this placeholder still in place.

    if caller == party_a {
        self.leg_a_deposited.write(trade_id, 1_u8);
    } else {
        self.leg_b_deposited.write(trade_id, 1_u8);
    }
}
```

**Test now:** deposit as party A only, confirm `leg_a_deposited == 1`
and `leg_b_deposited == 0`. Deposit as an address that is neither party,
confirm it panics with `NOT_A_TRADE_PARTY`.

### Step 2.5 — Implement settle

**Prerequisite:** Step 2.4 complete and tested.

```cairo
fn settle(ref self: ContractState, trade_id: felt252) {
    assert(self.trade_status.read(trade_id) == 0_u8, 'TRADE_NOT_OPEN');
    assert(self.leg_a_deposited.read(trade_id) == 1_u8, 'LEG_A_NOT_DEPOSITED');
    assert(self.leg_b_deposited.read(trade_id) == 1_u8, 'LEG_B_NOT_DEPOSITED');

    // MOCK-TO-REPLACE: fee deduction and atomic distribution to both
    // parties via the real STRK20 transfer/note mechanism goes here.
    // This is the single most important block to get right before
    // mainnet — see PITCH.md §5b's note on fee-extraction atomicity.

    self.trade_status.write(trade_id, 1_u8);
}
```

**Test now:** attempt settle with only one leg deposited — must panic.
Deposit both legs, then settle — must succeed and set status to 1.
Attempt settle again on an already-settled trade — must panic with
TRADE_NOT_OPEN.

### Step 2.6 — Implement reclaim

**Prerequisite:** Step 2.5 complete and tested.

```cairo
fn reclaim(ref self: ContractState, trade_id: felt252) {
    let caller = get_caller_address();
    let party_a = self.trade_party_a.read(trade_id);
    let party_b = self.trade_party_b.read(trade_id);
    assert(caller == party_a || caller == party_b, 'NOT_A_TRADE_PARTY');
    assert(self.trade_status.read(trade_id) == 0_u8, 'TRADE_NOT_OPEN');

    let timeout = self.trade_timeout.read(trade_id);
    let current_block = get_block_number();
    assert(current_block > timeout, 'TIMEOUT_NOT_REACHED');

    let both_deposited = self.leg_a_deposited.read(trade_id) == 1_u8
        && self.leg_b_deposited.read(trade_id) == 1_u8;
    assert(!both_deposited, 'BOTH_LEGS_DEPOSITED_USE_SETTLE');

    // MOCK-TO-REPLACE: return only the caller's own deposited leg, not
    // the counterparty's — this is the critical security property of
    // reclaim. Get this wrong and one party can steal the other's funds.

    self.trade_status.write(trade_id, 2_u8);
}
```

**Test now — this is the most important test in the whole contract:**
confirm that if only party A deposited, party A can reclaim after
timeout, but party B calling reclaim only returns nothing (party B
never deposited, so there's nothing for them to reclaim) — and confirm
there is no code path where party B can claim party A's deposited leg.
This is the test that protects against the exact fund-safety bug
PITCH.md §5b names as the highest risk.

**Checkpoint for Phase 2:** all four functions implemented, `scarb build`
succeeds, and every test written alongside each step passes with
`snforge test`. Do not proceed to Phase 3 with any failing or
unwritten test — this is the fund-handling logic; skipping tests here
is the one place in this whole guide where cutting a corner is not
acceptable.

---

## Phase 3 — Local testing

### Step 3.1 — Write full deployment boilerplate for tests

**Prerequisite:** Phase 2 complete.

```cairo
use snforge_std::{declare, ContractClassTrait, DeclareResultTrait};

fn deploy_contract() -> IAccordiaSettlementDispatcher {
    let contract = declare("AccordiaSettlement").unwrap().contract_class();
    let (contract_address, _) = contract.deploy(@array![]).unwrap();
    IAccordiaSettlementDispatcher { contract_address }
}
```

**This is the exact place the Step 2.4/2.5 tests need two distinct
callers** (per the troubleshooting table at the end of this guide) —
here's the concrete pattern, using `start_cheat_caller_address` to
impersonate each party in turn:

```cairo
use snforge_std::{start_cheat_caller_address, stop_cheat_caller_address};
use starknet::contract_address_const;

#[test]
fn test_settle_requires_both_legs() {
    let accordia = deploy_contract();
    let party_a = contract_address_const::<'party_a'>();
    let party_b = contract_address_const::<'party_b'>();

    // Party A opens the trade and deposits their leg
    start_cheat_caller_address(accordia.contract_address, party_a);
    accordia.open_trade(1, party_b, contract_address_const::<'token'>(), 100, 65000, 999999);
    accordia.deposit_leg(1, array![].span());
    stop_cheat_caller_address(accordia.contract_address);

    // Party B deposits their leg — note the caller changes, which is
    // exactly what the earlier single-caller test was missing
    start_cheat_caller_address(accordia.contract_address, party_b);
    accordia.deposit_leg(1, array![].span());
    stop_cheat_caller_address(accordia.contract_address);

    // Either party can now settle
    accordia.settle(1);
    assert(accordia.get_trade_status(1) == 1, 'should be settled');
}
```

Go back and fill in the remaining test bodies stubbed in Steps 2.3–2.6
using this same pattern.

### Step 3.2 — Run the full test suite

**Prerequisite:** Step 3.1 complete.

```bash
snforge test
```

**Checkpoint:** every test from Phase 2 passes. If any fail, do not
proceed — fix the contract logic, not the test, unless the test itself
is wrong (re-read PITCH.md §5b's spec to check which one is correct).

### Step 3.3 — Add adversarial tests beyond the happy path

**Prerequisite:** Step 3.2's checkpoint passed.

Write these specific additional tests — each maps directly to a named
risk in PITCH.md §5b:

1. **Double-deposit test:** same party calls deposit_leg twice — must
   not double-count or allow depositing twice as "two legs."
2. **Cross-party reclaim test:** the exact fund-safety test described in
   Step 2.6, written formally rather than just reasoned about manually.
3. **Reentrancy consideration:** even though Cairo's execution model
   differs from Solidity's reentrancy risk profile, explicitly reason
   through (in a code comment, not just in your head) whether settle's
   external calls (once the MOCK block is replaced with real STRK20
   calls) could be re-entered before trade_status is updated. Write
   this as a comment now so it's not forgotten when Phase 5 replaces
   the mock block.

---

## Phase 4 — Testnet deployment

**Before starting this phase:** `--network sepolia` is the documented default for the commands below. If you hit the RPC spec-version error from Step 0.5, every `--network sepolia` flag here can be swapped for `--url <YOUR_VERIFIED_COMPATIBLE_RPC_URL>`, or omitted entirely if you've pinned it in `snfoundry.toml`.

### Step 4.1 — Declare the contract class

**Prerequisite:** Phase 3 complete, Step 0.5's deployed testnet account.

```bash
sncast --account my_account declare \
  --contract-name AccordiaSettlement \
  --network sepolia
```

This returns a class hash — save it, you need it for the next step.
(Note: `sncast` builds the contract automatically as part of `declare`
— you don't need to run `scarb build` separately first.)

### Step 4.2 — Deploy an instance

**Prerequisite:** Step 4.1's class hash.

```bash
sncast --account my_account deploy \
  --class-hash <CLASS_HASH_FROM_4.1> \
  --arguments '8' \
  --network sepolia
```

**Don't forget `--arguments '8'`** — the constructor added in Step 2.2b takes `fee_bps`, so it must be passed at deploy time (8 = 0.08%, matching PITCH.md §6's target). Omitting it will fail with a constructor-arguments error.

This returns a contract address — this is the live testnet address
you'll call from the matching engine in Phase 6.

### Step 4.3 — Manually exercise the contract on testnet

**Prerequisite:** Step 4.2's contract address, a second testnet account
to act as the counterparty (repeat Step 0.5 with a different `--name`).

**Note on syntax:** current `sncast` takes constructor/function
arguments via `--arguments` as a comma-separated string of Cairo
expressions. Per the [calldata transformation docs](https://foundry-rs.github.io/starknet-foundry/starknet/calldata-transformation.html):
`Array` uses `array![]`, but `Span` — which is what `deposit_leg`'s
`proof` parameter is typed as — needs `.span()` chained onto it:
`array![].span()`. Using plain `array![]` where a `Span` is expected
fails with `Error while processing Cairo-like calldata: Expected
"core::array::Span::<core::felt252>", got array` — this is a real error
this project hit, not a hypothetical.

**✅ Verified working end-to-end on Sepolia** (scarb 2.18.0 / snforge
0.61.0 / Starknet v0.14.3) — this exact sequence, run against a real
deployed instance, produced a settled trade with all four transactions
confirmed on-chain:

```bash
# 0. Check the current block so timeout_block is meaningfully in the future
sncast get block --network sepolia
# → note the Block Number, add ~50-200 for a comfortable buffer

# 1. Party A opens the trade
sncast --account party_a invoke \
  --contract-address <ADDRESS> \
  --function open_trade \
  --arguments '<trade_id>, <party_b_address>, <token_address>, <amount>, <price>, <timeout_block>' \
  --network sepolia

# 2. Party A deposits their leg — note .span(), not just array![]
sncast --account party_a invoke \
  --contract-address <ADDRESS> \
  --function deposit_leg \
  --arguments '<trade_id>, array![].span()' \
  --network sepolia

# 3. Party B deposits their leg — different --account, same syntax
sncast --account party_b invoke \
  --contract-address <ADDRESS> \
  --function deposit_leg \
  --arguments '<trade_id>, array![].span()' \
  --network sepolia

# 4. Either party settles
sncast --account party_a invoke \
  --contract-address <ADDRESS> \
  --function settle \
  --arguments '<trade_id>' \
  --network sepolia

# 5. Verify — read-only calls use `call`, not `invoke`
sncast call \
  --contract-address <ADDRESS> \
  --function get_trade_status \
  --arguments '<trade_id>' \
  --network sepolia
# → expect Response: 1_u8 (settled)

sncast call \
  --contract-address <ADDRESS> \
  --function get_settlement_fee \
  --arguments '<trade_id>' \
  --network sepolia
# → for a small `amount`, expect 0_u256 (integer division rounds down —
#   this matches what test_settle_succeeds_with_both_legs_and_computes_correct_fee
#   predicts; use a larger amount like 1000000 to see a non-zero fee, e.g.
#   1000000 at 8bps -> 800, matching test_settlement_fee_calculation_on_larger_amount)
```

**If any individual `invoke` fails with `JSON-RPC error: code=-32603, message="Internal error"`:** this happened once during this project's own run and resolved on a plain retry of the identical command — it's the same random-free-provider flakiness documented earlier in this guide (see Step 0.5's fallback), not a sign anything is wrong with the contract or the command itself. Retry once before assuming it's a real problem.

**If the block explorer's transaction-history tab looks empty after everything succeeds:** this is very likely explorer indexing lag, not a sign the transactions didn't land — Voyager/Starkscan run their own separate indexer that can trail actual chain state, especially on testnet. Don't trust an empty explorer tab over what `sncast call` tells you directly from the node. To check an individual transaction's real status without waiting on any explorer's indexer:
```bash
sncast get tx-status --hash <TRANSACTION_HASH> --network sepolia
```

**Checkpoint:** `get_trade_status` returns `1` (settled). This is your first real, on-chain, two-party atomic settlement — the actual core claim of the pitch, now demonstrated on testnet rather than just tested locally.

---

## Phase 5 — Replace the MOCK blocks with real STRK20 calls

**Prerequisite:** Phase 4 complete, and StarkWare has confirmed the
exact open_note_deposit-style call signature (this is the explicit
mentor-review ask in PITCH.md §5b — do not guess at this signature from
public announcements alone; confirm it directly).

### Step 5.1 — Update the interface file

Replace the placeholder function signatures in
interfaces/i_strk20_shielded.cairo with the confirmed real ones.

### Step 5.2 — Replace the deposit_leg MOCK block

Wire the confirmed open_note_deposit-equivalent call into Step 2.4's
placeholder, replacing the "record only" logic with an actual shielded
deposit into the privacy pool.

### Step 5.3 — Replace the settle MOCK block

Wire the real distribution/transfer call into Step 2.5's placeholder,
including fee deduction as part of the same atomic call (per PITCH.md
§5b's fee-extraction-without-breaking-atomicity requirement).

### Step 5.4 — Re-run all of Phase 3's tests against the real integration

**Prerequisite:** Steps 5.1–5.3 complete.

Every test from Phase 2/3 must still pass. If STRK20's real calls
introduce new failure modes (e.g. proof-verification failures), add new
tests for them specifically — don't just re-run the old suite and call
it done.

### Step 5.5 — Mentor / audit review

**Prerequisite:** Step 5.4's tests all passing.

This is the explicit ask from PITCH.md §12. Do not deploy this version
to mainnet, and do not accept real counterparty funds on testnet either,
before this review happens. Specifically request review of: the timeout
parameter choice (Step 2.3), the fee-deduction step (Step 5.3), and the
reclaim fund-safety logic (Step 2.6/3.3).

---

## Phase 6 — Wire the existing matching-engine prototype to the real contract

**Prerequisite:** Phase 5 complete and reviewed.

### Step 6.1 — Add starknet.js to the matcher

```bash
cd matcher
npm init -y
npm install starknet
```

### Step 6.2 — Replace the self-settlement call

In matcher-server.js, find the section that currently calls the local
disclosure API to "settle" a matched trade. Replace it with a
starknet.js call sequence: open_trade → (wait for both parties'
deposit_leg transactions, submitted from each trader's own wallet, not
by the matcher on their behalf) → settle.

**Important architectural point, stated explicitly so it isn't missed:**
the matcher should never hold either party's private key or submit a
deposit_leg transaction on their behalf — that would silently
reintroduce the exact intermediary-trust problem Accordia exists to
remove. The matcher's job is limited to matching and calling settle
once both legs are confirmed on-chain; it never touches funds.

### Step 6.3 — Update the frontend to prompt for wallet signatures

**Prerequisite:** Step 6.2 complete.

The current frontend prototype uses a dropdown trader selector with no
real wallet. Replace it with get-starknet wallet connection so
deposit_leg calls are actually signed by each trader's own wallet —
this is required for Step 6.2's architecture to be real rather than
simulated.

### Step 6.4 — End-to-end test on testnet with two real wallets

**Prerequisite:** Step 6.3 complete.

Repeat the full order → match → deposit → settle flow through the
actual UI, with two different browser sessions/wallets acting as the
two counterparties. Confirm the trade settles on testnet and both
parties receive their encrypted confirmation via the existing
disclosure feature (api/server.js, unchanged from the original
prototype).

**Checkpoint for the whole guide:** at this point you have a complete,
tested, testnet-deployed, trustless settlement flow, matching PITCH.md's
description exactly — matching engine (off-chain) + atomic settlement
(on-chain, funds never touched by an intermediary) + selective
disclosure (existing prototype). This is the state described as the
Week 1–2 milestone in PITCH.md §10.

---

## Quick-reference: what to do if something fails

| Symptom | Likely cause | Where to look |
|---|---|---|
| `[WARNING] RPC node ... uses incompatible version` / `JSON-RPC error: code=-32603` on `account create --network sepolia` | The documented `--network` flag picked a random free provider running a newer RPC spec than your `sncast` supports — a real issue hit during this project's own development, not a config mistake | Step 0.5's fallback — pin a verified-compatible `--url` instead, checked first with `sncast get spec-version` |
| `Accounts file ... does not exist!` on `account deploy` | Downstream symptom of the above — `account create` never succeeded, so no file was written | Fix the RPC connection issue first; this error resolves on its own once `account create` succeeds |
| scarb build fails immediately after install | Scarb/Foundry Cairo version mismatch | Re-check Step 0.3's checkpoint |
| `declare(...).unwrap().contract_class()` fails to compile | Missing `DeclareResultTrait` import, or snforge_std version in Scarb.toml doesn't match installed `snforge --version` | Step 1.2 and Step 3.1 — pin the exact version from your own toolchain, not a number copied from a guide |
| `E0002` trait-inference error on `self.<field>.read()`/`.write()` for a plain (non-Map) storage field | Only `StorageMapReadAccess`/`StorageMapWriteAccess` imported; plain scalar fields need `StoragePointerReadAccess`/`StoragePointerWriteAccess` too | Step 2.2's explanation — this is a real bug this project's own contract hit on `fee_bps`, not hypothetical |
| `Error while processing Cairo-like calldata: Expected "core::array::Span::<...>", got array` | Passed `array![]` where the function expects `Span`, e.g. `deposit_leg`'s `proof` param | Step 4.3 — append `.span()`: `array![].span()` |
| Contract compiles but snforge test can't find declared contract | Test file not registered in lib.cairo | Step 1.3 |
| `sncast invoke` rejects `--calldata` or similarly-named flag | CLI flag names have changed since this guide was written | Run `sncast invoke --help` (or the relevant subcommand) on your installed version and use whatever it reports — Step 4.3 flags this explicitly |
| deposit_leg succeeds but settle always panics LEG_B_NOT_DEPOSITED | Testing with only one account/caller in the test | Step 3.1's two-party example shows the required start_cheat_caller_address / stop_cheat_caller_address pattern |
| reclaim test lets party B claim party A's funds | The exact bug this guide most wants you to catch | Re-read Step 2.6 carefully — this is the one function worth the most scrutiny |
| sncast declare/deploy fails with an account error | Testnet account not deployed/funded, or wrong network flag | Re-check Step 0.5 |