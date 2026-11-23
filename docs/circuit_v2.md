# Circuit v2: owner-bound transfers

Status: deployed on the dev chain and verified (phase H, 2026-11-23). Every attack in
`docs/evidence/attacks_v2.txt` fails at the intended constraint or with `Only owner`, and
the real gift path in `docs/evidence/gift_v2.txt` (commands → pool signer → enclave →
operator) succeeds. The mobile client (phase F) and envelope pairing in the enclave
(phase G) still have to follow the interface below.

## Why

In v1 a leaf was spendable by anyone who knew `(balance, salt, nonce)`, and
`executePrivateTrade` was public. `docs/evidence/attacks_v1.txt` shows both consequences
on the dev chain:

1. a non-operator account moved pool funds using only the witness;
2. `amount = p − k, fee = k` passed `LessEqThan` (`amount + fee ≡ 0`), so the receiver lost `k`
   and the sender paid nothing.

In v2 only the holder of a slot's BabyJubJub key can spend it. The gateway, enclave,
operator and counterparties cannot, even if they hold every witness.

## Leaf

```
leaf      = Poseidon(tokenId, PedersenX(balance, salt), nonce, ownerHash)
ownerHash = Poseidon(Ax, Ay)        // owner's BabyJubJub public key (EdDSA-Poseidon)
          = 0                       // unowned slot
```

* Pool slots 0..31 (slot *i* holds token *i*) are owned by the operator key `OPERATOR_BJJ_KEY`.
* Slots 32..255 start unowned (`ownerHash = 0`, balance 0).
* `balance` and `salt` are < 2^128 (`Num2Bits(128)` inside every leaf).

**Ownership rule.** The receiver slot must be unowned or already owned by the receiver:
`receiverOldOwnerHash · (receiverOldOwnerHash − Poseidon(receiverAx, receiverAy)) = 0`.
A slot can therefore be claimed once, and its owner can never change afterwards. An unowned
slot can never be a sender. A user's slot stays theirs even at balance 0, so free slots are
found by `owner_hash == 0`, not by `balance == 0`.

## Messages (exact field order)

```
M_s = Poseidon(tokenId, senderNonce, receiverOwnerHash, amount, fee)   // signed by sender key
M_r = Poseidon(tokenId, receiverNonce, senderId, amount)               // signed by receiver key
```

* `M_s` names the receiver's **key** (ownerHash), not its slot. The receiver can still pick
  any slot it owns, or an unowned one, at claim time, but nobody can redirect the payment to
  another key.
* Signatures are bound to nonces, not to the Merkle root, so they stay valid while other
  trades move the root. A stale nonce only means signing again.
* Replay is stopped by the nullifier `Poseidon(senderSalt, senderNonce)`.
* Residual: `M_s` does not include `senderId`. If one key owned two slots of the same token
  with the same nonce, a signature could be applied to either one. Clients should keep one
  slot per token.

## Other constraints

* `amount`, `fee` < 2^128 (`Num2Bits(128)`); `amount + fee ≤ senderBalance` (`LessEqThan(129)`).
* `senderId ≠ receiverId`.
* Public signals are unchanged (`newRoot, senderId, receiverId, newSenderCommitment,
  newReceiverCommitment, nullifier, tokenId, oldRoot`).
* Size: 53,350 constraints (fits `powersOfTau28_hez_final_16.ptau`, 2^16). Each
  `EdDSAPoseidonVerifier` adds about 9.7k.

## Circuit inputs (what the enclave receives)

Witness fields accepted by `zkp_calculator_backend` (`WITNESS_FIELDS`). All are decimal
strings. Anything else, including `oldRoot` and the Merkle paths, is computed by the enclave
and cannot be overridden:

| field | meaning |
|---|---|
| `tokenId`, `amount`, `fee` | transfer |
| `senderBalance`, `senderSalt`, `senderNonce` | sender leaf |
| `receiverBalance`, `receiverSalt`, `receiverNonce` | receiver leaf |
| `senderAx`, `senderAy`, `senderR8x`, `senderR8y`, `senderS` | sender key + EdDSA signature over `M_s` |
| `receiverAx`, `receiverAy`, `receiverR8x`, `receiverR8y`, `receiverS` | receiver key + signature over `M_r` |
| `receiverOldOwnerHash` | `0` for a first claim, else the receiver's own ownerHash |

## Interface for phase F (mobile) and G (enclave envelopes)

**Key derivation (F).** BJJ private key = first 32 bytes of `keccak256("zk-bjj" || seed)`.
EdDSA-Poseidon as in `circomlibjs` (`prv2pub`, `signPoseidon`). Check on a real device
early; a pure-JS EdDSA-Poseidon library is the fallback. `attacks/sign_as_user.js` shows the
exact computation.

**Envelopes (G)**, paired by `pending_id`:

* sender envelope: sender witness + `senderAx/Ay` + signature over `M_s`, and the
  receiver's `Ax/Ay` (from QR / mailbox). The sender needs the receiver's BJJ public key,
  not their slot.
* receiver envelope: receiver witness + `receiverAx/Ay` + signature over `M_r` +
  `receiverOldOwnerHash`.

**Encrypted state JSON** stored on chain gains `owner_hash`:
`{"token_id", "balance", "salt", "nonce", "owner_hash"}`.

**Pool legs.** Buys, sells and gifts get the pool's signature from
`POST /api/pool/sign/` on smart-contract-services:

```
headers: X-Internal-Token, X-Pool-Signer-Token
body:    {"role": "sender"|"receiver", "slot": 0..31, "tokenId": =slot, "nonce": <current pool nonce>,
          "counterparty": <receiverOwnerHash (sender role) | senderId (receiver role)>,
          "amount": <wei>, "fee": <wei, 0 for receiver role>}
200:     {"Ax", "Ay", "R8x", "R8y", "S", "owner_hash"}
```

* `POOL_SIGNER_TOKEN` exists only in the commands service's env (and smart-contract-services,
  which verifies it). The enclave gets it in phase G, when it starts requesting pool
  signatures itself. It never goes in the gateway's env: the gateway holds
  `INTERNAL_SERVICE_SECRET`, so that alone must never be enough to sign payouts.
* The signer refuses a nonce other than the pool's current on-chain nonce. It also refuses
  when the pool's state doesn't match its on-chain leaf.
* **TODO (G):** pricing and atomic-swap policy. Until then sender-role payouts are capped
  per request at `POOL_SIGN_MAX_AMOUNT` (default 1000 × 10^18). Every request is logged.

## Enclave hardening (zkp_calculator_backend)

* Called only server-to-server: compose uses `expose:` (no host port) and there is no CORS.
* `X-Enclave-Token` must equal `ENCLAVE_CALLER_TOKEN` (`hmac.compare_digest`). The token
  is held only by its callers (today: commands); not the gateway's internal secret.
* Responses: 200 success, 400 bad payload or a proof the circuit rejects, 401 bad token,
  429 rate limited (`PROOF_RATE_PER_MIN` per caller), 503 busy (`MAX_CONCURRENT_PROOFS`,
  3 s queue wait), 500 unexpected.
* Witness, input and proof files live in `/dev/shm` only. `encrypted_payload` is at most
  8192 hex characters. `ENCLAVE_PRIVATE_KEY` is validated at startup.

## Hashing code

`hash_daemon.js` and `hash_client.py` are byte-identical in smart-contract-services,
commands and zkp_calculator_backend.

* The daemon rejects out-of-range input (`balance`/`salt` ≥ 2^128, anything ≥ p, signs,
  hex) and answers `ERR <reason>`, never a number.
* The client converts every argument with a strict `uint()` before building the command line,
  so a value cannot inject a second command. It raises on `ERR`, times out after 10 s
  (kills and reaps the daemon), and is fork-safe.
* `MerkleTree` is built once per request; an update costs 8 hashes and is all-or-nothing.
* `test/trade.test.js` checks that daemon `commit` equals the circuit's `Leaf()` output.

## Contract

* `executePrivateTrade` is `onlyOwner` (the operator submits). This stops front-running of
  the encrypted blobs. The operator can delay a trade but cannot forge one.
* `initializeState`, `seedCommitments` and `seedEncryptedStates` work only until
  `finalizeSetup()`. `reset_system.py` calls it at the end.

## Still trusted / known residuals

* The enclave sees both witnesses, so balance confidentiality depends on it (later, a real TEE).
* Slot ids, token id and timing are public metadata.
* Slot squatting: anyone with a key can claim unowned slots by sending 0. Operator-only
  submission limits this; rate limiting belongs in G.

## Tests

| command (from smart-contract-services/) | covers |
|---|---|
| `npx mocha test/trade.test.js` | 16 circuit acceptance cases, plus 4 daemon-vs-circuit checks |
| `python test/test_hash_client.py -v` | strict client: injection, ERR, timeout + reaping, tree updates |
| `python test/test_contract.py -v` | real v2 proof on an in-memory EVM; setup lock; onlyOwner; tamper; replay |
| `python manage.py test zk_bridge` | pool signer: tokens, cap, nonce, slot rules |
| `python attacks/run_attacks.py --label v2` | phase H attacks on the dev chain → `docs/evidence/attacks_v2.txt` |
| `python attacks/gift_e2e.py` (services running) | real gift path plus forged consent, owned slot and bad key cases → `docs/evidence/gift_v2.txt` |

## Deploying

`deploy.py` pads the gas estimate and fails loudly if a deployed address has no code. On
2026-11-23 the persisted Ganache DB (`./ganache_data`) began accepting contract creations
with status 1 but storing no code; a fresh DB fixed it. Stop `celery-worker` and `commands`
before `deploy.py` / `reset_system.py` so nothing else sends operator transactions.
