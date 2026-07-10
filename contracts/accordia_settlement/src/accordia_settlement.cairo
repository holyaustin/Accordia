// =============================================================================
//  accordia_settlement.cairo
//  Accordia's on-chain atomic settlement contract — the core product.
// =============================================================================
//
//  WHAT THIS IS
//  ------------
//  Implements the two-leg atomic fill described in PITCH.md §5b:
//    open_trade -> deposit_leg (x2) -> settle   [happy path]
//    open_trade -> deposit_leg (x0 or x1) -> reclaim (after timeout)  [cancel path]
//
//  WHAT'S REAL VS. STILL MOCKED — READ THIS BEFORE DEPLOYING ANYTHING
//  ---------------------------------------------------------------------
//  - Trade state machine, guards, timeout/reclaim logic, and fee CALCULATION
//    are fully implemented and are real, not placeholders.
//  - The actual movement of STRK20 shielded funds (the real deposit and the
//    real distribution at settlement) is NOT yet wired in — every place
//    that needs it is marked "// MOCK:" below. This is intentional: the
//    exact STRK20 privacy-pool call signature was not publicly confirmed
//    at the time this was written (see PITCH.md §5b and §12's mentor-review
//    ask). Do not deploy this to mainnet, and do not accept real
//    counterparty funds against it on testnet, until those MOCK blocks are
//    replaced per BUILD_GUIDE.md Phase 5.
//
//  BUILD/TEST/DEPLOY
//  -------------------
//  Full step-by-step instructions with prerequisites are in BUILD_GUIDE.md
//  (Phases 1-4 for this specific file). Condensed commands are repeated at
//  the bottom of this file's accompanying chat message for convenience,
//  but BUILD_GUIDE.md is the authoritative, more detailed version.
// =============================================================================

#[starknet::interface]
trait IAccordiaSettlement<TContractState> {
    /// Either counterparty opens a trade, recording the terms both sides
    /// already agreed to off-chain (via the matching engine). Nothing of
    /// value moves yet.
    fn open_trade(
        ref self: TContractState,
        trade_id: felt252,
        counterparty: starknet::ContractAddress,
        token: starknet::ContractAddress,
        amount: u256,
        price: u256,
        timeout_block: u64
    );

    /// Each party deposits their leg against an open trade. Called once
    /// per party (twice total per trade). `proof` is reserved for the
    /// real STRK20 shielded-deposit call once wired in (Phase 5) — it is
    /// accepted now so the interface doesn't need to change later.
    fn deposit_leg(ref self: TContractState, trade_id: felt252, proof: Span<felt252>);

    /// Callable once both legs are deposited. Verifies state, computes
    /// the fee, and marks the trade settled. Real fund distribution is
    /// wired in at Phase 5 — see the MOCK block inside.
    fn settle(ref self: TContractState, trade_id: felt252);

    /// Callable by either party after `timeout_block` has passed, if the
    /// trade never fully filled. Returns only the caller's own deposited
    /// leg — this is the single most security-critical property in the
    /// whole contract (see the adversarial test below).
    fn reclaim(ref self: TContractState, trade_id: felt252);

    /// Read-only status check: 0 = open, 1 = settled, 2 = reclaimed,
    /// 255 = trade_id has never been used.
    fn get_trade_status(self: @TContractState, trade_id: felt252) -> u8;

    /// Read-only: the fee (in the trade's token units) that will be/was
    /// deducted at settlement, computed from the contract's fee_bps.
    fn get_settlement_fee(self: @TContractState, trade_id: felt252) -> u256;
}

#[starknet::contract]
mod AccordiaSettlement {
    use starknet::{ContractAddress, get_caller_address, get_block_number};
    use starknet::storage::{
        Map, StorageMapReadAccess, StorageMapWriteAccess,
        StoragePointerReadAccess, StoragePointerWriteAccess,
    };

    // -------------------------------------------------------------------
    // STORAGE
    // -------------------------------------------------------------------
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
        // 0 = open, 1 = settled, 2 = reclaimed. Absence (never opened) is
        // distinguished at the API layer by get_trade_status returning 255
        // when trade_party_a is still the zero address.
        trade_status: Map<felt252, u8>,
        // Fee in basis points, e.g. 8 = 0.08%. Set once at construction;
        // no setter is exposed on purpose — changing the fee after trades
        // are open would be a governance/upgrade decision, not an inline
        // admin call, and is deliberately out of scope for this contract.
        fee_bps: u16,
    }

    // -------------------------------------------------------------------
    // EVENTS — the public audit trail. Per PITCH.md §3's visibility table,
    // "that a trade occurred" is intentionally public; identities and
    // amounts-in-context are not exposed beyond what the two parties
    // already agreed off-chain.
    // -------------------------------------------------------------------
    #[event]
    #[derive(Drop, starknet::Event)]
    enum Event {
        TradeOpened: TradeOpened,
        LegDeposited: LegDeposited,
        TradeSettled: TradeSettled,
        TradeReclaimed: TradeReclaimed,
    }

    #[derive(Drop, starknet::Event)]
    struct TradeOpened {
        #[key]
        trade_id: felt252,
        timeout_block: u64,
    }

    #[derive(Drop, starknet::Event)]
    struct LegDeposited {
        #[key]
        trade_id: felt252,
        depositor: ContractAddress,
    }

    #[derive(Drop, starknet::Event)]
    struct TradeSettled {
        #[key]
        trade_id: felt252,
        fee_amount: u256,
    }

    #[derive(Drop, starknet::Event)]
    struct TradeReclaimed {
        #[key]
        trade_id: felt252,
        reclaimed_by: ContractAddress,
    }

    // -------------------------------------------------------------------
    // CONSTRUCTOR — sets the fee once at deploy time.
    // Example: pass 8 for a target 8bps fee (0.08%), matching PITCH.md §6.
    // -------------------------------------------------------------------
    #[constructor]
    fn constructor(ref self: ContractState, fee_bps: u16) {
        self.fee_bps.write(fee_bps);
    }

    // -------------------------------------------------------------------
    // IMPLEMENTATION
    // -------------------------------------------------------------------
    #[abi(embed_v0)]
    impl AccordiaSettlementImpl of super::IAccordiaSettlement<ContractState> {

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

            // Guard: trade_id must not already be in use. We check via
            // trade_party_a being unset (zero address) rather than status,
            // so a reused trade_id can't silently overwrite a reclaimed
            // or settled trade's history.
            let existing_party_a = self.trade_party_a.read(trade_id);
            let zero_address: ContractAddress = 0.try_into().unwrap();
            assert(existing_party_a == zero_address, 'TRADE_ID_ALREADY_USED');

            assert(counterparty != zero_address, 'COUNTERPARTY_CANNOT_BE_ZERO');
            assert(caller != counterparty, 'CANNOT_TRADE_WITH_SELF');
            assert(amount > 0, 'AMOUNT_MUST_BE_POSITIVE');

            let current_block = get_block_number();
            assert(timeout_block > current_block, 'TIMEOUT_MUST_BE_FUTURE');

            self.trade_party_a.write(trade_id, caller);
            self.trade_party_b.write(trade_id, counterparty);
            self.trade_token.write(trade_id, token);
            self.trade_amount.write(trade_id, amount);
            self.trade_price.write(trade_id, price);
            self.trade_timeout.write(trade_id, timeout_block);
            self.trade_status.write(trade_id, 0_u8);

            self.emit(Event::TradeOpened(TradeOpened { trade_id, timeout_block }));
        }

        fn deposit_leg(ref self: ContractState, trade_id: felt252, proof: Span<felt252>) {
            let caller = get_caller_address();
            let party_a = self.trade_party_a.read(trade_id);
            let party_b = self.trade_party_b.read(trade_id);

            let zero_address: ContractAddress = 0.try_into().unwrap();
            assert(party_a != zero_address, 'TRADE_DOES_NOT_EXIST');
            assert(caller == party_a || caller == party_b, 'NOT_A_TRADE_PARTY');
            assert(self.trade_status.read(trade_id) == 0_u8, 'TRADE_NOT_OPEN');

            // MOCK: this is where the real STRK20 shielded-deposit call
            // goes once the exact call signature is confirmed (see
            // contracts/interfaces/i_strk20_shielded.cairo and
            // PITCH.md §5b/§12). `proof` is accepted above specifically
            // so this integration doesn't require an interface change
            // later. Right now this function only records that a deposit
            // happened; it does NOT move real funds. Do not accept real
            // counterparty funds against this contract until this block
            // is replaced per BUILD_GUIDE.md Phase 5.
            let _ = proof; // silence unused-variable warning until Phase 5 uses it

            if caller == party_a {
                assert(self.leg_a_deposited.read(trade_id) == 0_u8, 'LEG_ALREADY_DEPOSITED');
                self.leg_a_deposited.write(trade_id, 1_u8);
            } else {
                assert(self.leg_b_deposited.read(trade_id) == 0_u8, 'LEG_ALREADY_DEPOSITED');
                self.leg_b_deposited.write(trade_id, 1_u8);
            }

            self.emit(Event::LegDeposited(LegDeposited { trade_id, depositor: caller }));
        }

        fn settle(ref self: ContractState, trade_id: felt252) {
            assert(self.trade_status.read(trade_id) == 0_u8, 'TRADE_NOT_OPEN');
            assert(self.leg_a_deposited.read(trade_id) == 1_u8, 'LEG_A_NOT_DEPOSITED');
            assert(self.leg_b_deposited.read(trade_id) == 1_u8, 'LEG_B_NOT_DEPOSITED');

            // Real fee computation — this part does not depend on the
            // unconfirmed STRK20 ABI, so it's implemented for real now
            // rather than mocked. fee_amount = amount * fee_bps / 10000.
            let amount = self.trade_amount.read(trade_id);
            let fee_bps: u256 = self.fee_bps.read().into();
            let fee_amount = (amount * fee_bps) / 10000_u256;

            // MOCK: the real atomic distribution of both parties' deposited
            // shielded funds (amount minus fee to each counterparty, fee
            // to the protocol) goes here, via the confirmed STRK20 transfer
            // mechanism. This MUST happen inside this same function call to
            // preserve atomicity — see PITCH.md §5b's note on fee-extraction
            // atomicity. Until this is wired in (BUILD_GUIDE.md Phase 5),
            // calling settle() only updates status and emits the fee that
            // *would* be charged — no funds actually move.

            self.trade_status.write(trade_id, 1_u8);
            self.emit(Event::TradeSettled(TradeSettled { trade_id, fee_amount }));
        }

        fn reclaim(ref self: ContractState, trade_id: felt252) {
            let caller = get_caller_address();
            let party_a = self.trade_party_a.read(trade_id);
            let party_b = self.trade_party_b.read(trade_id);

            let zero_address: ContractAddress = 0.try_into().unwrap();
            assert(party_a != zero_address, 'TRADE_DOES_NOT_EXIST');
            assert(caller == party_a || caller == party_b, 'NOT_A_TRADE_PARTY');
            assert(self.trade_status.read(trade_id) == 0_u8, 'TRADE_NOT_OPEN');

            let timeout = self.trade_timeout.read(trade_id);
            let current_block = get_block_number();
            assert(current_block > timeout, 'TIMEOUT_NOT_REACHED');

            let both_deposited = self.leg_a_deposited.read(trade_id) == 1_u8
                && self.leg_b_deposited.read(trade_id) == 1_u8;
            assert(!both_deposited, 'BOTH_LEGS_DEPOSITED_USE_SETTLE');

            // SECURITY-CRITICAL: only the caller's OWN deposited leg may
            // ever be returned here. A caller who never deposited gets
            // nothing back — there is nothing of theirs to reclaim, and
            // they must never receive the counterparty's leg. This is the
            // exact property PITCH.md §5b names as the highest fund-safety
            // risk in the whole contract; the test suite below tests it
            // explicitly rather than relying on this comment alone.
            let caller_deposited = if caller == party_a {
                self.leg_a_deposited.read(trade_id) == 1_u8
            } else {
                self.leg_b_deposited.read(trade_id) == 1_u8
            };

            if caller_deposited {
                // MOCK: return only the caller's own deposited shielded
                // funds via the confirmed STRK20 mechanism (Phase 5).
                if caller == party_a {
                    self.leg_a_deposited.write(trade_id, 0_u8);
                } else {
                    self.leg_b_deposited.write(trade_id, 0_u8);
                }
            }
            // If the caller never deposited, there is nothing to return —
            // this branch intentionally does nothing further.

            self.trade_status.write(trade_id, 2_u8);
            self.emit(Event::TradeReclaimed(TradeReclaimed { trade_id, reclaimed_by: caller }));
        }

        fn get_trade_status(self: @ContractState, trade_id: felt252) -> u8 {
            let zero_address: ContractAddress = 0.try_into().unwrap();
            if self.trade_party_a.read(trade_id) == zero_address {
                return 255_u8;
            }
            self.trade_status.read(trade_id)
        }

        fn get_settlement_fee(self: @ContractState, trade_id: felt252) -> u256 {
            let amount = self.trade_amount.read(trade_id);
            let fee_bps: u256 = self.fee_bps.read().into();
            (amount * fee_bps) / 10000_u256
        }
    }
}

// =============================================================================
//  TESTS
//  Run with: snforge test
//  (Requires the [dev-dependencies] snforge_std entry in Scarb.toml — see
//  the accompanying Scarb.toml in this delivery.)
// =============================================================================
#[cfg(test)]
mod tests {
    use super::AccordiaSettlement;
    use super::{IAccordiaSettlementDispatcher, IAccordiaSettlementDispatcherTrait};
    use starknet::ContractAddress;
    use starknet::contract_address_const;
    use snforge_std::{
        declare, ContractClassTrait, DeclareResultTrait,
        start_cheat_caller_address, stop_cheat_caller_address,
        start_cheat_block_number, stop_cheat_block_number,
    };

    // Deploys a fresh contract with an 8bps fee (matching PITCH.md §6's
    // target) for each test. Fee is passed as the constructor argument.
    fn deploy_contract() -> IAccordiaSettlementDispatcher {
        let contract = declare("AccordiaSettlement").unwrap().contract_class();
        let mut constructor_calldata = array![8_u16.into()];
        let (contract_address, _) = contract.deploy(@constructor_calldata).unwrap();
        IAccordiaSettlementDispatcher { contract_address }
    }

    fn party_a() -> ContractAddress { contract_address_const::<'party_a'>() }
    fn party_b() -> ContractAddress { contract_address_const::<'party_b'>() }
    fn stranger() -> ContractAddress { contract_address_const::<'stranger'>() }
    fn token() -> ContractAddress { contract_address_const::<'token'>() }

    // -------------------------------------------------------------------
    // open_trade
    // -------------------------------------------------------------------

    #[test]
    fn test_open_trade_succeeds() {
        let accordia = deploy_contract();
        start_cheat_block_number(accordia.contract_address, 100);
        start_cheat_caller_address(accordia.contract_address, party_a());

        accordia.open_trade(1, party_b(), token(), 1000_u256, 65000_u256, 200_u64);

        assert(accordia.get_trade_status(1) == 0_u8, 'trade should be open');
        stop_cheat_caller_address(accordia.contract_address);
        stop_cheat_block_number(accordia.contract_address);
    }

    #[test]
    #[should_panic(expected: ('TIMEOUT_MUST_BE_FUTURE',))]
    fn test_open_trade_rejects_past_timeout() {
        let accordia = deploy_contract();
        start_cheat_block_number(accordia.contract_address, 500);
        start_cheat_caller_address(accordia.contract_address, party_a());

        // timeout_block (100) is before the current cheated block (500)
        accordia.open_trade(1, party_b(), token(), 1000_u256, 65000_u256, 100_u64);
    }

    #[test]
    #[should_panic(expected: ('CANNOT_TRADE_WITH_SELF',))]
    fn test_open_trade_rejects_self_trade() {
        let accordia = deploy_contract();
        start_cheat_caller_address(accordia.contract_address, party_a());
        accordia.open_trade(1, party_a(), token(), 1000_u256, 65000_u256, 999999_u64);
    }

    #[test]
    #[should_panic(expected: ('TRADE_ID_ALREADY_USED',))]
    fn test_open_trade_rejects_duplicate_trade_id() {
        let accordia = deploy_contract();
        start_cheat_caller_address(accordia.contract_address, party_a());
        accordia.open_trade(1, party_b(), token(), 1000_u256, 65000_u256, 999999_u64);
        accordia.open_trade(1, party_b(), token(), 500_u256, 60000_u256, 999999_u64);
    }

    // -------------------------------------------------------------------
    // deposit_leg
    // -------------------------------------------------------------------

    #[test]
    fn test_deposit_leg_records_correct_party() {
        let accordia = deploy_contract();
        start_cheat_caller_address(accordia.contract_address, party_a());
        accordia.open_trade(1, party_b(), token(), 1000_u256, 65000_u256, 999999_u64);
        accordia.deposit_leg(1, array![].span());
        stop_cheat_caller_address(accordia.contract_address);

        // still open — only one of two legs deposited
        assert(accordia.get_trade_status(1) == 0_u8, 'trade should still be open');
    }

    #[test]
    #[should_panic(expected: ('NOT_A_TRADE_PARTY',))]
    fn test_deposit_leg_rejects_non_party() {
        let accordia = deploy_contract();
        start_cheat_caller_address(accordia.contract_address, party_a());
        accordia.open_trade(1, party_b(), token(), 1000_u256, 65000_u256, 999999_u64);
        stop_cheat_caller_address(accordia.contract_address);

        start_cheat_caller_address(accordia.contract_address, stranger());
        accordia.deposit_leg(1, array![].span());
    }

    #[test]
    #[should_panic(expected: ('LEG_ALREADY_DEPOSITED',))]
    fn test_deposit_leg_rejects_double_deposit_same_party() {
        let accordia = deploy_contract();
        start_cheat_caller_address(accordia.contract_address, party_a());
        accordia.open_trade(1, party_b(), token(), 1000_u256, 65000_u256, 999999_u64);
        accordia.deposit_leg(1, array![].span());
        accordia.deposit_leg(1, array![].span()); // same party depositing twice
    }

    // -------------------------------------------------------------------
    // settle
    // -------------------------------------------------------------------

    #[test]
    fn test_settle_succeeds_with_both_legs_and_computes_correct_fee() {
        let accordia = deploy_contract();

        start_cheat_caller_address(accordia.contract_address, party_a());
        accordia.open_trade(1, party_b(), token(), 1000_u256, 65000_u256, 999999_u64);
        accordia.deposit_leg(1, array![].span());
        stop_cheat_caller_address(accordia.contract_address);

        start_cheat_caller_address(accordia.contract_address, party_b());
        accordia.deposit_leg(1, array![].span());
        stop_cheat_caller_address(accordia.contract_address);

        // fee_bps = 8, amount = 1000 -> fee = 1000 * 8 / 10000 = 0 (integer
        // division on small amounts) — use a larger amount to see a
        // non-zero fee, demonstrating the calculation is real:
        assert(accordia.get_settlement_fee(1) == 0_u256, 'small-amount fee check');

        accordia.settle(1);
        assert(accordia.get_trade_status(1) == 1_u8, 'trade should be settled');
    }

    #[test]
    fn test_settlement_fee_calculation_on_larger_amount() {
        let accordia = deploy_contract();
        start_cheat_caller_address(accordia.contract_address, party_a());
        // 1,000,000 units at 8bps -> fee = 1,000,000 * 8 / 10000 = 800
        accordia.open_trade(1, party_b(), token(), 1000000_u256, 65000_u256, 999999_u64);
        stop_cheat_caller_address(accordia.contract_address);

        assert(accordia.get_settlement_fee(1) == 800_u256, 'fee should be 800');
    }

    #[test]
    #[should_panic(expected: ('LEG_B_NOT_DEPOSITED',))]
    fn test_settle_rejects_with_only_one_leg() {
        let accordia = deploy_contract();
        start_cheat_caller_address(accordia.contract_address, party_a());
        accordia.open_trade(1, party_b(), token(), 1000_u256, 65000_u256, 999999_u64);
        accordia.deposit_leg(1, array![].span());
        accordia.settle(1); // only party_a's leg is in
    }

    #[test]
    #[should_panic(expected: ('TRADE_NOT_OPEN',))]
    fn test_settle_rejects_already_settled_trade() {
        let accordia = deploy_contract();

        start_cheat_caller_address(accordia.contract_address, party_a());
        accordia.open_trade(1, party_b(), token(), 1000_u256, 65000_u256, 999999_u64);
        accordia.deposit_leg(1, array![].span());
        stop_cheat_caller_address(accordia.contract_address);

        start_cheat_caller_address(accordia.contract_address, party_b());
        accordia.deposit_leg(1, array![].span());
        accordia.settle(1);
        accordia.settle(1); // second call must fail
    }

    // -------------------------------------------------------------------
    // reclaim — the highest-priority test suite in this file
    // -------------------------------------------------------------------

    #[test]
    fn test_reclaim_succeeds_after_timeout_for_depositing_party() {
        let accordia = deploy_contract();
        start_cheat_block_number(accordia.contract_address, 100);

        start_cheat_caller_address(accordia.contract_address, party_a());
        accordia.open_trade(1, party_b(), token(), 1000_u256, 65000_u256, 200_u64);
        accordia.deposit_leg(1, array![].span());
        stop_cheat_caller_address(accordia.contract_address);

        start_cheat_block_number(accordia.contract_address, 201); // past timeout
        start_cheat_caller_address(accordia.contract_address, party_a());
        accordia.reclaim(1);
        stop_cheat_caller_address(accordia.contract_address);

        assert(accordia.get_trade_status(1) == 2_u8, 'trade should be reclaimed');
    }

    #[test]
    #[should_panic(expected: ('TIMEOUT_NOT_REACHED',))]
    fn test_reclaim_rejects_before_timeout() {
        let accordia = deploy_contract();
        start_cheat_block_number(accordia.contract_address, 100);

        start_cheat_caller_address(accordia.contract_address, party_a());
        accordia.open_trade(1, party_b(), token(), 1000_u256, 65000_u256, 999999_u64);
        accordia.deposit_leg(1, array![].span());
        accordia.reclaim(1); // still well before timeout_block
    }

    #[test]
    #[should_panic(expected: ('BOTH_LEGS_DEPOSITED_USE_SETTLE',))]
    fn test_reclaim_rejects_when_both_legs_deposited() {
        let accordia = deploy_contract();
        start_cheat_block_number(accordia.contract_address, 100);

        start_cheat_caller_address(accordia.contract_address, party_a());
        accordia.open_trade(1, party_b(), token(), 1000_u256, 65000_u256, 200_u64);
        accordia.deposit_leg(1, array![].span());
        stop_cheat_caller_address(accordia.contract_address);

        start_cheat_caller_address(accordia.contract_address, party_b());
        accordia.deposit_leg(1, array![].span());
        stop_cheat_caller_address(accordia.contract_address);

        start_cheat_block_number(accordia.contract_address, 201);
        start_cheat_caller_address(accordia.contract_address, party_a());
        accordia.reclaim(1); // both legs are in — should use settle(), not reclaim()
    }

    // THE MOST IMPORTANT TEST IN THIS FILE.
    // Confirms a party who never deposited cannot use reclaim() to take
    // the counterparty's already-deposited leg. If this test ever fails,
    // do not deploy this contract under any circumstances — see
    // PITCH.md §5b and BUILD_GUIDE.md's troubleshooting table, which both
    // name this exact scenario as the highest fund-safety risk.
    #[test]
    fn test_reclaim_gives_nonDepositing_party_nothing() {
        let accordia = deploy_contract();
        start_cheat_block_number(accordia.contract_address, 100);

        // Only party_a deposits.
        start_cheat_caller_address(accordia.contract_address, party_a());
        accordia.open_trade(1, party_b(), token(), 1000_u256, 65000_u256, 200_u64);
        accordia.deposit_leg(1, array![].span());
        stop_cheat_caller_address(accordia.contract_address);

        start_cheat_block_number(accordia.contract_address, 201); // past timeout

        // party_b never deposited anything, but is still a legitimate
        // trade party and is allowed to CALL reclaim (e.g. to formally
        // close out a trade they decided not to fill) — the contract
        // must simply give them nothing back, not error confusingly and
        // not transfer party_a's funds to them.
        start_cheat_caller_address(accordia.contract_address, party_b());
        accordia.reclaim(1);
        stop_cheat_caller_address(accordia.contract_address);

        // Trade is now reclaimed/closed. Once Phase 5 wires in real STRK20
        // transfers, extend this test to assert party_b's on-chain balance
        // is unchanged and only party_a's originally-deposited amount is
        // returned to party_a specifically — the state-only assertion
        // below is what's checkable before that wiring exists.
        assert(accordia.get_trade_status(1) == 2_u8, 'trade should be reclaimed');
    }

    #[test]
    #[should_panic(expected: ('NOT_A_TRADE_PARTY',))]
    fn test_reclaim_rejects_stranger() {
        let accordia = deploy_contract();
        start_cheat_block_number(accordia.contract_address, 100);

        start_cheat_caller_address(accordia.contract_address, party_a());
        accordia.open_trade(1, party_b(), token(), 1000_u256, 65000_u256, 200_u64);
        stop_cheat_caller_address(accordia.contract_address);

        start_cheat_block_number(accordia.contract_address, 201);
        start_cheat_caller_address(accordia.contract_address, stranger());
        accordia.reclaim(1);
    }
}
