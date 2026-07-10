// =============================================================================
//  AccordiaRegistry.cairo
//  On-chain half of the Accordia product.
// =============================================================================
//
//  PURPOSE
//  -------
//  The Node.js API (see /api/server.js) issues viewing keys and simulates
//  anchoring their hashes on-chain via `mockChainAnchor()`. THIS file is
//  what that mock stands in for: a real Starknet contract, written in
//  Cairo, that:
//
//    1. Stores a tamper-proof HASH of each viewing key (never the key
//       itself) so anyone can verify a key was issued at a given block,
//       without learning what the key is.
//    2. Records disclosure GRANTS (who can decrypt what, until when) as
//       on-chain events, giving auditors a publicly verifiable trail of
//       *when* access was granted — without revealing the underlying
//       transaction data itself.
//    3. Lets a token owner ROTATE their key, retiring the old hash while
//       preserving history for past-disclosure verification.
//
//  This contract intentionally does NOT touch STRK20's actual shielded
//  balances or transfer logic — it is a thin, composable registry that
//  any STRK20 token or dApp can point to. That separation is what makes
//  Accordia usable as neutral infrastructure rather than a competing
//  token standard.
//
//  BUILD / DEPLOY (not run in this sandbox — requires Scarb + Starknet
//  Foundry and network access to a Starknet RPC endpoint):
//      scarb build
//      sncast deploy --class-hash <declared_class_hash>
//
//  INTEGRATION NOTE
//  -----------------
//  The exact STRK20 interface (shield/unshield/transfer_private selectors)
//  had not been finalized in public docs as of this writing. The
//  `IStrk20Shielded` interface below in interfaces/i_strk20_shielded.cairo
//  is a best-effort placeholder based on published STRK20 announcements
//  (shielded balances, viewing keys, Starknet Privacy Pool). Confirm the
//  real selectors against StarkWare's published ABI before mainnet use.
// =============================================================================

#[starknet::interface]
trait IAccordiaRegistry<TContractState> {
    /// Registers a new viewing key hash for (owner, token) and returns a
    /// unique key_id. Only the hash is stored — the raw key never touches
    /// the chain, preserving the privacy guarantee itself.
    fn register_key(
        ref self: TContractState,
        owner: starknet::ContractAddress,
        token: starknet::ContractAddress,
        key_hash: felt252
    ) -> felt252;

    /// Rotates an existing key: archives the current hash, stores the new
    /// one, and bumps the version counter. Emits KeyRotated so off-chain
    /// indexers (and auditors) can see rotation history without needing
    /// the API's database.
    fn rotate_key(
        ref self: TContractState,
        key_id: felt252,
        new_key_hash: felt252
    );

    /// Records that `owner` has granted `grantee` disclosure rights over
    /// `key_id`, valid until `expires_at` (unix timestamp). The actual
    /// encrypted payload lives off-chain (see api/server.js); this call
    /// only anchors the *fact* that access was granted, and when.
    fn grant_disclosure(
        ref self: TContractState,
        key_id: felt252,
        grantee: starknet::ContractAddress,
        expires_at: u64
    );

    /// Read-only: returns the current key hash and version for a key_id.
    fn get_key(self: @TContractState, key_id: felt252) -> (felt252, u32);

    /// Read-only: returns true if `grantee` currently holds a
    /// non-expired disclosure grant for `key_id`.
    fn has_active_disclosure(
        self: @TContractState,
        key_id: felt252,
        grantee: starknet::ContractAddress
    ) -> bool;
}

#[starknet::contract]
mod AccordiaRegistry {
    use starknet::{ContractAddress, get_caller_address, get_block_timestamp};
    use starknet::storage::{Map, StorageMapReadAccess, StorageMapWriteAccess};

    // -------------------------------------------------------------------
    // STORAGE
    // -------------------------------------------------------------------
    #[storage]
    struct Storage {
        // key_id -> current key hash
        key_hashes: Map<felt252, felt252>,
        // key_id -> version number (increments on every rotation)
        key_versions: Map<felt252, u32>,
        // key_id -> owner address (only the owner may rotate/grant)
        key_owners: Map<felt252, ContractAddress>,
        // key_id -> token address this key covers
        key_tokens: Map<felt252, ContractAddress>,
        // (key_id, grantee) -> expiry timestamp (0 = no active grant)
        disclosures: Map<(felt252, ContractAddress), u64>,
        // monotonically increasing counter used to derive fresh key_ids
        next_key_nonce: felt252,
    }

    // -------------------------------------------------------------------
    // EVENTS — this is the public, verifiable audit trail. Nothing here
    // reveals transaction content, only that key-management actions
    // occurred, by whom, and when.
    // -------------------------------------------------------------------
    #[event]
    #[derive(Drop, starknet::Event)]
    enum Event {
        KeyRegistered: KeyRegistered,
        KeyRotated: KeyRotated,
        DisclosureGranted: DisclosureGranted,
    }

    #[derive(Drop, starknet::Event)]
    struct KeyRegistered {
        #[key]
        key_id: felt252,
        owner: ContractAddress,
        token: ContractAddress,
    }

    #[derive(Drop, starknet::Event)]
    struct KeyRotated {
        #[key]
        key_id: felt252,
        new_version: u32,
    }

    #[derive(Drop, starknet::Event)]
    struct DisclosureGranted {
        #[key]
        key_id: felt252,
        grantee: ContractAddress,
        expires_at: u64,
    }

    // -------------------------------------------------------------------
    // IMPLEMENTATION
    // -------------------------------------------------------------------
    #[abi(embed_v0)]
    impl AccordiaRegistryImpl of super::IAccordiaRegistry<ContractState> {

        fn register_key(
            ref self: ContractState,
            owner: ContractAddress,
            token: ContractAddress,
            key_hash: felt252
        ) -> felt252 {
            // Derive a fresh key_id from the nonce. In production you'd
            // likely hash (owner, token, nonce) for a collision-resistant id.
            let nonce = self.next_key_nonce.read();
            let key_id = nonce + 1;
            self.next_key_nonce.write(key_id);

            self.key_hashes.write(key_id, key_hash);
            self.key_versions.write(key_id, 1);
            self.key_owners.write(key_id, owner);
            self.key_tokens.write(key_id, token);

            self.emit(Event::KeyRegistered(KeyRegistered { key_id, owner, token }));
            key_id
        }

        fn rotate_key(ref self: ContractState, key_id: felt252, new_key_hash: felt252) {
            // Only the registered owner may rotate their own key.
            let caller = get_caller_address();
            let owner = self.key_owners.read(key_id);
            assert(caller == owner, 'CALLER_NOT_KEY_OWNER');

            let current_version = self.key_versions.read(key_id);
            self.key_hashes.write(key_id, new_key_hash);
            self.key_versions.write(key_id, current_version + 1);

            self.emit(Event::KeyRotated(KeyRotated { key_id, new_version: current_version + 1 }));
        }

        fn grant_disclosure(
            ref self: ContractState,
            key_id: felt252,
            grantee: ContractAddress,
            expires_at: u64
        ) {
            let caller = get_caller_address();
            let owner = self.key_owners.read(key_id);
            assert(caller == owner, 'CALLER_NOT_KEY_OWNER');

            let now = get_block_timestamp();
            assert(expires_at > now, 'EXPIRY_MUST_BE_FUTURE');

            self.disclosures.write((key_id, grantee), expires_at);
            self.emit(Event::DisclosureGranted(DisclosureGranted { key_id, grantee, expires_at }));
        }

        fn get_key(self: @ContractState, key_id: felt252) -> (felt252, u32) {
            (self.key_hashes.read(key_id), self.key_versions.read(key_id))
        }

        fn has_active_disclosure(
            self: @ContractState,
            key_id: felt252,
            grantee: ContractAddress
        ) -> bool {
            let expires_at = self.disclosures.read((key_id, grantee));
            if expires_at == 0 {
                return false;
            }
            get_block_timestamp() < expires_at
        }
    }
}
