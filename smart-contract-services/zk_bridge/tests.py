"""
Pool signer tests (Circuit v2). No database and no chain: SimpleTestCase + mocked chain reads.
Run from smart-contract-services/:  python manage.py test zk_bridge
"""
import os
from unittest import mock

from django.test import Client, SimpleTestCase

from zk_bridge import operator_signer

INTERNAL = "i" * 40
POOL_TOKEN = "p" * 40
OP_KEY = "01" * 32
URL = "/api/pool/sign/"

ENV = {
    "INTERNAL_SERVICE_SECRET": INTERNAL,
    "POOL_SIGNER_TOKEN": POOL_TOKEN,
    "OPERATOR_BJJ_KEY": OP_KEY,
    "POOL_SIGN_MAX_AMOUNT": str(1000 * 10**18),
}

POOL_STATE = {"token_id": 0, "balance": str(10**9 * 10**18), "salt": "12345", "nonce": 7}


def fake_chain(slot):
    d = operator_signer.hashd
    leaf = d.commit(slot, POOL_STATE["balance"], POOL_STATE["salt"], POOL_STATE["nonce"], d.owner_hash(OP_KEY))
    return dict(POOL_STATE, token_id=slot), leaf


def body(**over):
    b = {"role": "sender", "slot": 0, "tokenId": 0, "nonce": 7,
         "counterparty": "123456789", "amount": str(500 * 10**18), "fee": "0"}
    b.update(over)
    return b


@mock.patch.dict(os.environ, ENV)
@mock.patch.object(operator_signer, "_chain_pool_state", side_effect=fake_chain)
class PoolSignerTest(SimpleTestCase):
    def post(self, payload, internal=INTERNAL, pool=POOL_TOKEN):
        headers = {}
        if internal is not None:
            headers["HTTP_X_INTERNAL_TOKEN"] = internal
        if pool is not None:
            headers["HTTP_X_POOL_SIGNER_TOKEN"] = pool
        return Client().post(URL, payload, content_type="application/json", **headers)

    # ---- access control ----

    def test_gateway_internal_token_alone_is_forbidden(self, _):
        self.assertEqual(self.post(body(), pool=None).status_code, 403)

    def test_wrong_pool_token_is_forbidden(self, _):
        self.assertEqual(self.post(body(), pool="x" * 40).status_code, 403)

    def test_pool_token_without_internal_token_is_unauthorized(self, _):
        self.assertEqual(self.post(body(), internal=None).status_code, 401)

    def test_unconfigured_signer_fails_closed(self, _):
        with mock.patch.dict(os.environ, {"POOL_SIGNER_TOKEN": ""}):
            self.assertEqual(self.post(body()).status_code, 500)

    # ---- policy ----

    def test_payout_above_cap_is_refused(self, _):
        r = self.post(body(amount=str(1000 * 10**18), fee="1"))
        self.assertEqual(r.status_code, 400)
        self.assertIn("POOL_SIGN_MAX_AMOUNT", r.json()["error"])

    def test_receiver_role_has_no_cap(self, chain):
        r = self.post(body(role="receiver", amount=str(10**6 * 10**18), counterparty="40"))
        self.assertEqual(r.status_code, 200, r.content)

    def test_non_pool_slot_is_refused(self, _):
        self.assertEqual(self.post(body(slot=32, tokenId=0)).status_code, 400)

    def test_slot_token_mismatch_is_refused(self, _):
        self.assertEqual(self.post(body(slot=1, tokenId=0)).status_code, 400)

    def test_stale_or_future_nonce_is_refused(self, _):
        self.assertEqual(self.post(body(nonce=6)).status_code, 409)
        self.assertEqual(self.post(body(nonce=8)).status_code, 409)

    def test_inconsistent_chain_state_is_refused(self, chain):
        chain.side_effect = lambda slot: (dict(POOL_STATE), "999")
        self.assertEqual(self.post(body()).status_code, 409)

    def test_malformed_numbers_are_refused(self, _):
        self.assertEqual(self.post(body(amount="5\nhash 1 2")).status_code, 400)
        self.assertEqual(self.post(body(amount="-1")).status_code, 400)
        self.assertEqual(self.post(body(role="admin")).status_code, 400)

    def test_receiver_role_rejects_fee_and_bad_counterparty(self, _):
        self.assertEqual(self.post(body(role="receiver", counterparty="40", fee="1")).status_code, 400)
        self.assertEqual(self.post(body(role="receiver", counterparty="0")).status_code, 400)
        self.assertEqual(self.post(body(role="receiver", counterparty="256")).status_code, 400)

    # ---- happy path ----

    def test_valid_payout_is_signed_by_the_pool_key(self, _):
        r = self.post(body())
        self.assertEqual(r.status_code, 200, r.content)
        out = r.json()
        d = operator_signer.hashd
        self.assertEqual((out["Ax"], out["Ay"]), d.pubkey(OP_KEY))
        self.assertEqual(out["owner_hash"], d.owner_hash(OP_KEY))
        msg = d.poseidon(0, 7, 123456789, 500 * 10**18, 0)
        self.assertEqual((out["R8x"], out["R8y"], out["S"]), d.sign(OP_KEY, msg))
