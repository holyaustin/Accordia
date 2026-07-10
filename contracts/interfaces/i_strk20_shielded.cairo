// =============================================================================
//  i_strk20_shielded.cairo
//  PLACEHOLDER interface for STRK20's shielded-token functions.
// =============================================================================
//
//  WHY THIS FILE EXISTS
//  ---------------------
//  AccordiaRegistry (../accordia_disclosure_registry.cairo) is designed to sit
//  alongside any STRK20 token, but does not itself call into STRK20 — it
//  only anchors key hashes and disclosure grants. This file documents the
//  shape of the calls Accordia's OFF-CHAIN services (api/server.js,
//  matcher/matcher-server.js) would eventually make once STRK20's final
//  ABI is confirmed, so integration is a drop-in swap rather than a
//  rewrite.
//
//  ⚠️  CONFIRM BEFORE MAINNET USE: the function names, argument order,
//  and return types below are inferred from STRK20's public announcements
//  (shielded balances, private transfers, viewing keys, Starknet Privacy
//  Pool, selective disclosure) and are NOT guaranteed to match StarkWare's
//  final published interface. Treat this as a design placeholder only.
// =============================================================================

#[starknet::interface]
trait IStrk20Shielded<TContractState> {
    /// Moves `amount` of the public-balance token into the shielded
    /// (private) balance, depositing into the Starknet Privacy Pool.
    fn shield(ref self: TContractState, amount: u256);

    /// Moves `amount` out of the shielded balance back to the public,
    /// transparent balance.
    fn unshield(ref self: TContractState, amount: u256);

    /// Transfers `amount` from the caller's shielded balance to
    /// `recipient`'s shielded balance, without revealing sender,
    /// recipient, or amount on the public ledger. `proof` is the
    /// client-generated zero-knowledge proof of a valid transfer.
    fn transfer_private(
        ref self: TContractState,
        recipient: starknet::ContractAddress,
        amount: u256,
        proof: Span<felt252>
    );

    /// Registers an encrypted viewing key for the caller's shielded
    /// balance, enabling a designated auditor to later decrypt activity
    /// if legally required — this is the hook Accordia's off-chain
    /// registry is designed to wrap with richer key-lifecycle management.
    fn register_viewing_key(ref self: TContractState, encrypted_viewing_key: Span<felt252>);
}
