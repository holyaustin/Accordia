# Accordia Frontend — Test Plan

A manual test procedure for everything built so far: landing page, wallet
connection, dashboard, and all six panels. Run this top to bottom after
any significant change — each section is independent except the final
end-to-end flow, which depends on earlier sections passing first.

---

## 0. Prerequisites — set these up before testing anything

| # | Requirement | Notes |
|---|---|---|
| 0.1 | `npm install && npm run dev` runs with no errors | If this fails, stop — nothing below is testable yet |
| 0.2 | `.env.local` has a working `NEXT_PUBLIC_RPC_URL` | Verify with the curl command from earlier debugging if unsure |
| 0.3 | Argent X or Braavos installed, set to **Starknet Sepolia** | Not Ethereum Sepolia — easy to mix up |
| 0.4 | **Two** separate funded Sepolia testnet accounts | You need two counterparties for the full settlement flow (Section 7). Two different browser profiles, or two different wallet accounts within the extension, both work |
| 0.5 | Each account funded with testnet ETH/STRK | From the official Sepolia faucet |
| 0.6 | Browser DevTools console open | Several fixes this session were only diagnosable by reading the actual console error — keep it open throughout |

---

## 1. Landing page (`/`)

| ID | Steps | Expected result | Pass/Fail |
|---|---|---|---|
| 1.1 | Load `/` in browser | Page loads with no console errors |
| 1.2 | Observe hero section | Logo/seal illustration visible, title reads "Trustless, private OTC settlement for STRK20", description paragraph visible, "Get Started →" button visible |
| 1.3 | Resize browser to mobile width (~375px) | Hero content fits without horizontal scroll or requiring vertical scroll to see the button |
| 1.4 | Scroll to "Steps to settle a trade" section | Heading visible, three numbered steps (01/02/03) each with a title and description |
| 1.5 | Click "Get Started" | Navigates to `/dashboard` |
| 1.6 | Check header on landing page | Logo + "Accordia / private OTC settlement desk" visible (full subtitle on desktop, hidden on narrow mobile per the responsive fix), "Connect Wallet" button visible top-right |
| 1.7 | Check footer | Contract address visible, wraps rather than overflowing horizontally at mobile width |

---

## 2. Wallet connection

| ID | Steps | Expected result | Pass/Fail |
|---|---|---|---|
| 2.1 | Click "Connect Wallet" (header or dashboard prompt) | Wallet extension's connection modal appears |
| 2.2 | Select your wallet, approve connection | Modal closes, header now shows truncated address (e.g. `0x1234…abcd`) instead of "Connect Wallet" |
| 2.3 | Reject the connection prompt (test the failure path) | An alert appears with a real error message, not a silent failure or a frozen "Connecting…" button |
| 2.4 | Reconnect successfully, then reload the page | **Expected/known limitation:** connection is not persisted — you'll need to reconnect. Confirm this is what actually happens (if it somehow persists, that's a change worth noting, not assuming) |

---

## 3. Header dropdown (network, balances, logout)

**Prerequisite:** wallet connected (Section 2 passed).

| ID | Steps | Expected result | Pass/Fail |
|---|---|---|---|
| 3.1 | Click the connected-address button in the header | Dropdown opens showing Network, ETH Balance, STRK Balance, and a Log out button |
| 3.2 | Check Network row | Shows "Starknet Sepolia" (not bare "Sepolia", not an error) |
| 3.3 | Check ETH Balance row | Shows a real number + "ETH" (e.g. `0.0123 ETH`), not "Error:" or stuck on "…" |
| 3.4 | Check STRK Balance row | Shows a real number + "STRK", not "Error:" or stuck on "…" |
| 3.5 | Click outside the dropdown | Dropdown closes |
| 3.6 | Re-open dropdown, click "Log out" | Dropdown closes, header reverts to "Connect Wallet", **browser navigates to `/`** (this was a real bug fixed earlier — confirm it actually redirects, don't assume) |
| 3.7 | After logout, go directly to `/dashboard` | Shows the "Connect your wallet to trade" prompt, not the trading panels (session correctly cleared) |

---

## 4. Dashboard gating (`/dashboard`)

| ID | Steps | Expected result | Pass/Fail |
|---|---|---|---|
| 4.1 | Visit `/dashboard` while **not** connected | Shows centered "Connect your wallet to trade" panel with its own Connect Wallet button |
| 4.2 | While not connected, check Block Helper and Status panels | Both are visible and usable **without** a wallet — they're read-only |
| 4.3 | While not connected, check Disclosure panel | Also visible and usable without a wallet |
| 4.4 | Connect via the prompt's button | Prompt disappears, full panel grid appears: Open Trade, Deposit Leg, Settle, Check Status |

---

## 5. Read-only panels (no wallet required)

| ID | Steps | Expected result | Pass/Fail |
|---|---|---|---|
| 5.1 | Click "Get Current Sepolia Block" | Returns a real current block number and a suggested `timeout_block` (current + 100) |
| 5.2 | Enter a trade ID that has never been used (e.g. `999999`) in Check Status, click check | Returns `status: 255 (never_opened)` |
| 5.3 | Enter trade ID `1` (used in earlier manual CLI testing, if still on this deployment) | Returns whatever its real on-chain status is — cross-check against the value from your earlier `sncast call get_trade_status` session if you remember it |

---

## 6. Disclosure panel (server-side encryption, no wallet needed)

| ID | Steps | Expected result | Pass/Fail |
|---|---|---|---|
| 6.1 | Enter a trade ID and a counterparty address, click "Issue Disclosure Token" | Returns a token string starting with `dt_` |
| 6.2 | Click "Fetch & Decrypt Report" | Returns a decrypted JSON object containing the tradeId, counterpartyAddress, and a timestamp |
| 6.3 | Restart the dev server, then try step 6.2 again with the **same** token | Fails with "Disclosure not found" — this is the documented in-memory-storage limitation (see `app/api/disclosure/route.ts`'s honesty comment), not a new bug |

---

## 7. Full two-party settlement flow (the real integration test)

This is the test that matters most — it exercises the actual on-chain
contract with two different signing keys, the same way the CLI session
proved it worked earlier, but now through the UI.

**Prerequisite:** two connected wallets (use two browser profiles, or
disconnect/reconnect between steps if testing solo with two accounts in
the same extension).

| ID | Steps | Expected result | Pass/Fail |
|---|---|---|---|
| 7.1 | As **Wallet A**: get current block (Section 5.1), pick a `trade_id` not previously used | Have a fresh trade_id and a `timeout_block` ~100 blocks out ready |
| 7.2 | As **Wallet A**: fill Open Trade panel — trade_id, Wallet B's address as counterparty, token `0x0` (placeholder), amount, price, timeout_block. Click "Open Trade" | Wallet extension prompts for signature. Approve. Result box shows "Submitted. Tx hash: 0x…" |
| 7.3 | Check status (Section 5) for this trade_id | Returns `status: 0 (open)` |
| 7.4 | As **Wallet A**: Deposit Leg panel, same trade_id, click "Deposit Leg" | Signature prompt, approve, tx hash returned |
| 7.5 | Check status again | Still `status: 0 (open)` — only one leg in |
| 7.6 | **Switch to Wallet B** (reconnect as the counterparty) | Header now shows Wallet B's address |
| 7.7 | As **Wallet B**: Deposit Leg panel, same trade_id, click "Deposit Leg" | Signature prompt (Wallet B's), approve, tx hash returned |
| 7.8 | As **Wallet B** (or switch back to A — either party can call settle): Settle panel, same trade_id, click "Settle" | Signature prompt, approve, tx hash returned |
| 7.9 | Check status one final time | Returns `status: 1 (settled)` |
| 7.10 | Check settlement fee for this trade_id | Returns a nonzero fee if `amount` was large enough (per the contract's fee math verified earlier — small amounts round to 0) |

**If this whole section passes, the UI is doing exactly what the CLI
session proved the contract does — same guarantees, now with a real
interface instead of hand-typed `sncast` commands.**

---

## 8. Error-path / adversarial checks

Worth testing deliberately, not just the happy path — these map to the
specific fund-safety risks named in `PITCH.md` §5b and the contract's own
test suite.

| ID | Steps | Expected result | Pass/Fail |
|---|---|---|---|
| 8.1 | Try to Settle a trade_id where only one leg is deposited | Transaction fails — wallet shows a rejected/reverted transaction, UI's ResultBox shows "Failed: ..." with the real contract error |
| 8.2 | Try to Open Trade with a trade_id that's already open | Fails with a real error (contract's `TRADE_ID_ALREADY_USED` guard) |
| 8.3 | Try Deposit Leg as an address that isn't party A or B for that trade | Fails with a real error (`NOT_A_TRADE_PARTY`) |
| 8.4 | Try to Settle an already-settled trade_id | Fails (`TRADE_NOT_OPEN`) |

---

## 9. Responsive / mobile pass

Re-run at three widths: **375px** (mobile), **768px** (tablet), **1280px** (desktop).

| ID | Check | Expected result | Pass/Fail |
|---|---|---|---|
| 9.1 | Hero section at 375px | No horizontal scroll, no content cut off, button reachable without excessive scrolling |
| 9.2 | Footer at 375px | Contract address wraps onto multiple lines instead of overflowing |
| 9.3 | Dashboard panel grid at 375px | Panels stack to a single column |
| 9.4 | Header dropdown at 375px | Dropdown doesn't overflow off the right edge of the screen |

---

## How to record results

Copy this table's Pass/Fail column into an issue or notes file as you go.
For anything that fails, capture:
1. The exact console error (full stack trace, not just the message)
2. The trade_id / addresses involved, so it's reproducible
3. Whether it's a UI bug (wrong data shown) or a real contract rejection (expected behavior, working as designed)

That third distinction matters — Section 8's "failures" are actually
**passes**, since the contract is supposed to reject those cases. Don't
treat a correctly-rejected adversarial transaction as a bug.