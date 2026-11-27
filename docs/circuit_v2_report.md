# Circuit v2: work log and results

What was done to make "non-custodial" true on-chain, what the results were, and what is
still open. The technical spec (leaf format, messages, interfaces for phases F/G) is in
[circuit_v2.md](circuit_v2.md).

**Outcome in one line:** before, anyone holding a slot's witness could spend it and submit
the trade; now only the holder of the slot's BabyJubJub key can spend it, only the operator
can submit, and this was shown on the dev chain with real transactions.

---

## 1. Summary

| | Before (v1) | After (v2) |
|---|---|---|
| Who can spend a slot | anyone who knows `(balance, salt, nonce)` | only the holder of the slot's BabyJubJub key |
| Who can submit a trade | anyone | operator only (`onlyOwner`) |
| Negative / oversized amounts | `amount = p − k, fee = k` drained the receiver | rejected (`Num2Bits(128)` on amount and fee) |
| Receiver consent | none | receiver must sign too |
| Slot ownership | none | claimed once, never changes |
| Setup functions | callable forever by owner | locked after `finalizeSetup()` |
| Circuit size | 33,911 constraints | 53,350 constraints (limit 65,536) |

| Phase | Status | Evidence |
|---|---|---|
| A. Baseline attacks on v1 | both attacks **succeeded** | `docs/evidence/attacks_v1.txt` |
| B. v2 circuit + tests | done, 20/20 tests pass | `smart-contract-services/test/trade.test.js` |
| C. Trusted setup + verifier | done | `trade_final.zkey`, `Verifier.sol`, `verification_key.json` |
| D. Hashing code, enclave, signer | done, all tests pass | see section 4 |
| E. Contract + redeploy + reseed | done, verified | section 5 |
| H. Re-test on the dev chain | all attacks **fail**, real path **works** | `docs/evidence/attacks_v2.txt`, `docs/evidence/gift_v2.txt` |
| F. Mobile signing | not started (planned) | interface in `circuit_v2.md` |
| G. Enclave envelope pairing | not started (planned) | interface in `circuit_v2.md` |

---

## 2. Git history

All on `main` locally (merged with `--no-ff`). **Not pushed.**

| Commit | What |
|---|---|
| `5063235` | Phase A: attack harness (v1 version) + v1 evidence |
| `a36c232` | Phases B–D + contract source: circuit, setup artifacts, hashing code, enclave, pool signer, tests |
| `b556ce4` | Phases E + H: redeploy, evidence, `deploy.py` fix, `admin_gift` contact-card key |
| `7b85494` | Merge `circuit-v2` into `main` |

---

## 3. Phase A: the v1 problem, shown on-chain

Script: `smart-contract-services/attacks/run_attacks.py` as of commit `5063235`.

| Attack | Result |
|---|---|
| 1. Witness holder proves a spend of pool slot 0 and submits it from a **non-operator** account (`0x611f…e773`) | **Succeeded.** 1,000 USD moved from the pool into slot 64; the on-chain leaf matched the new balance. |
| 2. Field-negative amount: `amount = p − 250e18`, `fee = 250e18` from slot 64 to pool slot 0 | **Succeeded.** The pool lost 250 USD, the sender's balance did not change. `amount + fee ≡ 0` passed `LessEqThan`. |

---

## 4. What was built (phases B–D)

### Circuit (`smart-contract-services/trade.circom`)

* Leaf: `Poseidon(tokenId, PedersenX(balance, salt), nonce, ownerHash)`, `ownerHash = Poseidon(Ax, Ay)`.
* Sender signs `M_s = Poseidon(tokenId, senderNonce, receiverOwnerHash, amount, fee)`.
  This binds the receiver's **key**, not its slot (deviation from the original plan, chosen
  because the receiver picks its slot at claim time).
* Receiver signs `M_r = Poseidon(tokenId, receiverNonce, senderId, amount)`.
* Ownership rule: unowned slot (hash 0) can be claimed once; owner never changes; an unowned slot can't send.
* `amount`, `fee` < 2^128; `amount + fee ≤ senderBalance`; `senderId ≠ receiverId`.
* Public signals unchanged, so `views.py`, `tasks.py` and the contract ABI indexes still work.
* 53,350 constraints (39,091 non-linear + 14,259 linear), 51 private inputs.
  The existing `powersOfTau28_hez_final_16.ptau` (2^16 = 65,536) was enough.

### Trusted setup (phase C)

Groth16 setup on the Hermez pot16 ptau, one contribution, `snarkjs zkey verify` OK.
New `trade_final.zkey`, `trade.wasm`, `verification_key.json` copied to
`smart-contract-services/` and `zkp_calculator_backend/`; new `Verifier.sol` (still
`Groth16Verifier`, `uint[8]`).

### Hashing code (identical copies in smart-contract-services, commands, zkp_calculator_backend)

* `hash_daemon.js`: `commit` takes the owner hash; new `poseidon`, `pubkey`, `sign`.
  Rejects out-of-range input (balance/salt ≥ 2^128, anything ≥ p, negatives, hex) and
  answers `ERR <reason>` instead of `0` (0 is a valid owner hash).
* `hash_client.py` (new): strict `uint()` conversion so client values can't inject daemon
  commands, raises on `ERR`, 10 s timeout that kills and reaps the daemon, fork-safe
  (Celery), and a `MerkleTree` built once per request with all-or-nothing updates.

### Enclave (`zkp_calculator_backend/main.py`)

* Accepts only the whitelisted v2 witness fields; `oldRoot` and paths are computed, not taken from the payload.
* Own caller token `ENCLAVE_CALLER_TOKEN` (`hmac.compare_digest`), not the gateway's internal secret.
* Real status codes: 400 bad payload / proof rejected, 401, 429 rate limited, 503 busy, 500.
* Witness files only in `/dev/shm`; payload max 8192 hex chars; concurrency limit 1; per-caller rate limit.
* No CORS; compose uses `expose:` (no host port).
* Fixed: `fee` was ignored in the mid-tree leaf.

### Pool signer (`smart-contract-services/zk_bridge/operator_signer.py`, `POST /api/pool/sign/`)

* Signs only pool slots 0–31 with `OPERATOR_BJJ_KEY`.
* Needs `X-Pool-Signer-Token` on top of the internal token (the gateway has the internal token, not this one).
* Signs only for the pool's current on-chain nonce, after checking the pool leaf against the chain.
* Payouts capped per request at `POOL_SIGN_MAX_AMOUNT` (default 1000 × 10^18) until a pricing policy exists.

### Other changes

* `views.py`: free slots chosen by `owner_hash == 0` (a 0-balance user slot is still owned);
  `/api/decommission/` returns 410 (ownership can't go back to the pool).
* `middleware.py`: constant-time token comparison.
* `admin_gift.py`: v2 gift flow (receiver signature, pool signature from the signer, enclave
  token, status-code handling); takes the recipient's contact-card ECIES key (validated as a
  secp256k1 point) instead of the removed gateway wallet lookup.

---

## 5. Phase E: redeploy

* `ZkPrivacyExchange.sol`: SPDX line, `executePrivateTrade` is `onlyOwner` and requires
  `setupDone`, setup functions locked by `finalizeSetup()`.
* Deployed on dev chain 1337 (Ganache 7.9.2):
  * `Groth16Verifier` at `0xF1b58defbd277cC115BF4b2772D3a6Fc3B6a0a91` (2,034 code bytes)
  * `ZkPrivacyExchange` at `0xCD65aa46E350902Fb914EAFF169d339a41aADdBe` (3,967 code bytes)
* Reseeded 256 leaves and finalized. Checks:

| Check | Result |
|---|---|
| 256 leaves on chain | yes |
| `stateRoot` equals a local recomputation | yes |
| `setupDone`, and `initializeState` reverts afterwards | yes |
| Pool slots 0–31 owned by the operator key, leaves recompute | yes |
| User slots 32–255 unowned, leaves recompute | yes |

ABI copied to `smart-contract-services/`, `commands/` and `mobile_frontend/assets/abi/`.

---

## 6. Phase H: results on the dev chain

### Attacks (`docs/evidence/attacks_v2.txt`)

| Attack | Result | Stopped by |
|---|---|---|
| 1. Valid, fully signed proof submitted from a non-operator account | **failed** | contract: `revert Only owner` |
| 2. Field-negative amount, all signatures valid | **failed** | circuit line 169: `Num2Bits(128)` on amount |
| 3a. Full pool witness, attacker signs as sender with own key | **failed** | circuit line 225: sender EdDSA check |
| 3b. Full witness, receiver consent forged by attacker | **failed** | circuit line 241: receiver EdDSA check |
| Control: the same legitimate transfer, submitted by the operator | **succeeded** | slot 32 now owned by the user key |

### Real gift path (`docs/evidence/gift_v2.txt`)

`commands /api/give-gift` → `smart-contract-services /api/pool/sign/` → enclave `/generate-proof` → operator submits on chain. Run against the Docker services.

| Check | Result |
|---|---|
| Gift of 500 USD from pool slot 0 to an unowned slot | HTTP 200, tx on chain |
| Merkle root moved | yes |
| New slot leaf = commit(500, owner = user's key) | yes |
| User decrypts their own new state with their contact-card key: balance 500 | yes |
| Pool debited 500, nonce +1, pool leaf recomputes | yes |
| Forged receiver consent | HTTP 400, `proof rejected: … Trade_258 line: 241` |
| Second gift to the now-owned slot | HTTP 409 |
| Contact-card key that is not a curve point | HTTP 400 |
| Enclave `/dev/shm` empty after proofs; no witness fields in its logs | yes |

---

## 7. Tests

Run from `smart-contract-services/`.

| Command | Result | Covers |
|---|---|---|
| `npx mocha test/trade.test.js` | 20 passing | 16 circuit acceptance cases (each checked to fail on the intended constraint) + 4 daemon-vs-circuit checks |
| `python test/test_hash_client.py -v` | 7 passing | injection, `ERR`, timeout + reaping, tree updates |
| `python test/test_contract.py -v` | 1 passing | real v2 proof on an in-memory EVM; setup lock; onlyOwner; tampered signal; replay |
| `python manage.py test zk_bridge` | 13 passing | pool signer tokens, cap, nonce, slot rules |
| `python attacks/run_attacks.py --label v2` | all attacks fail, control OK | phase H on the dev chain |
| `python attacks/gift_e2e.py` (services running) | all checks passed | real gift path |

The circuit tests below are what each negative case is rejected by:

| Case | Rejected at |
|---|---|
| negative / oversized amount | `amountBits` (line 169) |
| oversized fee | `feeBits` (line 171) |
| amount + fee above balance | `lessEq` (line 263) |
| wrong sender message, or signer ≠ owner | sender EdDSA (line 225) |
| key not matching the leaf owner, or unowned slot as sender | `oldRoot` (line 257) |
| missing or wrong receiver signature | receiver EdDSA (line 241) |
| second owner, true old owner hash | ownership rule (line 208) |
| second owner, lying old owner hash | `midRoot` (line 298) |
| self-transfer | `sameSlot` (line 192) |

---

## 8. Problems hit along the way

* **Codeless contract on the first deploy.** The exchange deployed with status 1 but no code,
  with nothing else running. The same bytecode deployed fine on a throwaway in-memory Ganache,
  so the cause was the persisted `./ganache_data` database. Fixed by restarting Ganache on a
  fresh database. `deploy.py` now pads gas and refuses to write an address with no code.
* **Docker Desktop crashed** while pulling images. The stack was run on the native Docker
  engine instead, which is the project's normal engine.
* **Ganache mnemonic printed in the session transcript** (a redaction pattern missed
  `--mnemonic`). It is a dev mnemonic; see "Still to do".

---

## 9. Secrets and configuration

Names only; values are in the per-service `.env` files (all git-ignored).

| Variable | Where | Purpose |
|---|---|---|
| `OPERATOR_BJJ_KEY` | `smart-contract-services/.env` | owns pool slots 0–31. **Backup:** `~/.zk-exchange-secrets/operator_bjj_key` |
| `POOL_SIGNER_TOKEN` | `smart-contract-services/.env`, `commands/.env` | access to `/api/pool/sign/` (enclave gets it in phase G) |
| `ENCLAVE_CALLER_TOKEN` | `zkp_calculator_backend/.env`, `commands/.env` | access to `/generate-proof` |
| `INTERNAL_SERVICE_SECRET` | now also in `commands/.env` | needed by the signer's middleware |
| `FASTAPI_ZKP_URL` | `commands/.env` → `http://zkp-calculator:8002` | enclave no longer has a host port |
| `WEB3_PROVIDER` | added to `commands/.env` | was missing |
| `PRIVATE_KEY` | **removed** from the root `.env` | the gateway no longer gets the operator key (verified in the running container) |

---

## 10. Still to do

* [ ] Store `OPERATOR_BJJ_KEY` in your password manager, then delete
      `~/.zk-exchange-secrets/operator_bjj_key`. Losing the key means the pool can never be spent.
* [ ] Stop tracking `ganache_data/` and `node_modules/` in git and add both to `.gitignore`.
* [ ] Before pushing: `git diff origin/main --stat` and scan the diff for keys or tokens.
* [ ] Delete the commented `#PRIVATE_KEY=` line (line 16) from the root `.env`.
* [ ] Use `expose:` instead of `ports:` for `smart-contract-services` (8001).
* [ ] Rotate the Ganache mnemonic before showing the demo to anyone (immediately if it was
      ever used on a real network). Its first account is the operator key, so this means a
      redeploy and reseed.
* [ ] Phase F: BabyJubJub key derivation and signing on the phone.
* [ ] Phase G: envelope pairing in the enclave, pricing / atomic-swap policy for pool legs
      (replaces the payout cap), slot-squatting rate limit.

### Known residuals (documented, not bugs)

* The enclave sees both witnesses, so balance confidentiality still depends on it.
* Slot ids, token id and timing are public metadata.
* `M_s` doesn't include `senderId`; keep one slot per token per key.
