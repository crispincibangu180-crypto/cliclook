"""cliclook v1.1 tests — credits, top-of-month, i18n language"""
import os
import uuid
import pytest
import requests

BASE_URL = (os.environ.get("EXPO_PUBLIC_BACKEND_URL") or "https://compliance-hub-666.preview.emergentagent.com").rstrip("/")


# --------------------------- Meta / Config ---------------------------
class TestMetaV11:
    def test_meta_exposes_credits_config(self):
        r = requests.get(f"{BASE_URL}/api/meta/config", timeout=15)
        assert r.status_code == 200
        d = r.json()
        assert "credit_packages" in d
        assert d.get("credit_usd_rate") == 1000
        assert "credit_earn_rules" in d
        keys = {p["key"] for p in d["credit_packages"]}
        assert keys == {"spark", "starter", "boost", "champion", "patron"}
        assert set(d["supported_languages"]) == {"fr", "en", "sw", "ln", "pt", "ar"}
        assert "credits" in d["supported_methods"]


# --------------------------- Credits: packages + me + daily-bonus ---------------------------
class TestCreditsBasics:
    def test_packages_public(self):
        r = requests.get(f"{BASE_URL}/api/credits/packages", timeout=15)
        assert r.status_code == 200
        d = r.json()
        assert d.get("rate_per_usd") == 1000
        assert "earn_rules" in d
        pkgs = {p["key"]: p for p in d["packages"]}
        assert set(pkgs.keys()) == {"spark", "starter", "boost", "champion", "patron"}
        assert pkgs["spark"]["credits"] == 300
        assert pkgs["starter"]["credits"] == 1100

    def test_credits_me_requires_auth(self):
        r = requests.get(f"{BASE_URL}/api/credits/me", timeout=15)
        assert r.status_code == 401

    def test_credits_me_authed(self, creator_token):
        h = {"Authorization": f"Bearer {creator_token}"}
        r = requests.get(f"{BASE_URL}/api/credits/me", headers=h, timeout=15)
        assert r.status_code == 200
        d = r.json()
        assert "balance" in d
        assert "transactions" in d
        assert isinstance(d["transactions"], list)

    def test_seeded_creator_has_credits(self, creator_token):
        h = {"Authorization": f"Bearer {creator_token}"}
        r = requests.get(f"{BASE_URL}/api/credits/me", headers=h, timeout=15)
        assert r.status_code == 200
        d = r.json()
        # Creator seeded with 5000; may be debited by previous test iterations.
        # Verify a substantial balance AND that seed logic ran (either via tx or
        # via sufficient remaining balance).
        assert d["balance"] >= 1000, f"creator balance unexpectedly low: {d['balance']}"

    def test_auth_me_includes_credit_balance_and_language(self, creator_token):
        h = {"Authorization": f"Bearer {creator_token}"}
        r = requests.get(f"{BASE_URL}/api/auth/me", headers=h, timeout=15)
        assert r.status_code == 200
        d = r.json()
        assert "credit_balance" in d
        assert "language" in d

    def test_daily_bonus_idempotent_same_day(self, investor_token):
        """Either first call gives 50 OR already_claimed=true (previous test run).
        Second call must always return already_claimed=true."""
        h = {"Authorization": f"Bearer {investor_token}"}
        r1 = requests.post(f"{BASE_URL}/api/credits/daily-bonus", headers=h, timeout=15)
        assert r1.status_code == 200, r1.text
        d1 = r1.json()
        assert ("credits_added" in d1) or (d1.get("already_claimed") is True)
        if d1.get("ok") is True:
            assert d1.get("credits_added") == 50
        # second call: always already_claimed
        r2 = requests.post(f"{BASE_URL}/api/credits/daily-bonus", headers=h, timeout=15)
        assert r2.status_code == 200
        assert r2.json().get("already_claimed") is True


# --------------------------- Credits: purchase ---------------------------
class TestCreditsPurchase:
    def test_purchase_demo_spark_adds_300(self, investor_token):
        h = {"Authorization": f"Bearer {investor_token}"}
        before = requests.get(f"{BASE_URL}/api/credits/me", headers=h, timeout=15).json()["balance"]
        r = requests.post(
            f"{BASE_URL}/api/credits/purchase",
            headers=h,
            json={"package_key": "spark", "method": "demo"},
            timeout=15,
        )
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["credits_added"] == 300
        assert d["credit_balance"] == before + 300
        after = requests.get(f"{BASE_URL}/api/credits/me", headers=h, timeout=15).json()["balance"]
        assert after == before + 300

    def test_purchase_stripe_masks_pan(self, investor_token):
        h = {"Authorization": f"Bearer {investor_token}"}
        r = requests.post(
            f"{BASE_URL}/api/credits/purchase",
            headers=h,
            json={
                "package_key": "starter",
                "method": "stripe",
                "card_label": "4585020000422512",
            },
            timeout=15,
        )
        assert r.status_code == 200, r.text
        # The raw PAN must never appear in the response
        assert "4585020000422512" not in r.text
        d = r.json()
        assert d["credits_added"] == 1100


# --------------------------- Credits: donate ---------------------------
class TestCreditsDonate:
    def _first_project(self):
        return requests.get(f"{BASE_URL}/api/projects/feed", timeout=15).json()[0]

    def test_donate_with_credits_debits_user_and_increments_project(self, investor_token):
        pid = self._first_project()["id"]
        h = {"Authorization": f"Bearer {investor_token}"}
        bal_before = requests.get(f"{BASE_URL}/api/credits/me", headers=h, timeout=15).json()["balance"]
        proj_before = requests.get(f"{BASE_URL}/api/projects/{pid}", timeout=15).json()

        r = requests.post(
            f"{BASE_URL}/api/credits/donate",
            headers=h,
            json={"project_id": pid, "credits": 500},
            timeout=15,
        )
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["credit_balance"] == bal_before - 500

        proj_after = requests.get(f"{BASE_URL}/api/projects/{pid}", timeout=15).json()
        assert round(proj_after["raised_amount"] - proj_before["raised_amount"], 3) == 0.5
        assert proj_after["support_score"] - proj_before["support_score"] >= 500 - 5

    def test_donate_insufficient_balance_400(self, investor_token):
        pid = self._first_project()["id"]
        h = {"Authorization": f"Bearer {investor_token}"}
        bal = requests.get(f"{BASE_URL}/api/credits/me", headers=h, timeout=15).json()["balance"]
        r = requests.post(
            f"{BASE_URL}/api/credits/donate",
            headers=h,
            json={"project_id": pid, "credits": bal + 10_000_000},
            timeout=15,
        )
        assert r.status_code == 400
        assert "Solde" in r.text or "insuffisant" in r.text


# --------------------------- Credits: gift ---------------------------
class TestCreditsGift:
    def test_gift_self_fails_400(self, investor_token):
        h = {"Authorization": f"Bearer {investor_token}"}
        r = requests.post(
            f"{BASE_URL}/api/credits/gift",
            headers=h,
            json={"to_email": "investor@cliclook.com", "credits": 10, "note": "self"},
            timeout=15,
        )
        assert r.status_code == 400, r.text

    def test_gift_unknown_recipient_404(self, investor_token):
        h = {"Authorization": f"Bearer {investor_token}"}
        r = requests.post(
            f"{BASE_URL}/api/credits/gift",
            headers=h,
            json={"to_email": f"TEST_nobody_{uuid.uuid4().hex[:6]}@example.com", "credits": 5},
            timeout=15,
        )
        assert r.status_code == 404, r.text

    def test_gift_debits_sender_and_credits_receiver(self, investor_token, creator_token):
        hs = {"Authorization": f"Bearer {investor_token}"}
        hr = {"Authorization": f"Bearer {creator_token}"}
        sender_before = requests.get(f"{BASE_URL}/api/credits/me", headers=hs, timeout=15).json()["balance"]
        receiver_before = requests.get(f"{BASE_URL}/api/credits/me", headers=hr, timeout=15).json()["balance"]
        r = requests.post(
            f"{BASE_URL}/api/credits/gift",
            headers=hs,
            json={"to_email": "creator@cliclook.com", "credits": 25, "note": "TEST_gift"},
            timeout=15,
        )
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["credit_balance"] == sender_before - 25
        receiver_after = requests.get(f"{BASE_URL}/api/credits/me", headers=hr, timeout=15).json()["balance"]
        assert receiver_after == receiver_before + 25


# --------------------------- Top of Month ---------------------------
class TestTopOfMonth:
    def test_top_of_month_route_shape(self):
        r = requests.get(f"{BASE_URL}/api/projects/top-of-month", timeout=20)
        # must NOT be a 404 from the project_id route
        assert r.status_code == 200, r.text
        d = r.json()
        assert d.get("period_days") == 30
        assert isinstance(d.get("items"), list)
        assert len(d["items"]) <= 3
        if d["items"]:
            p = d["items"][0]
            assert "recent_score" in p
            # should carry regular project fields
            assert "id" in p and "title" in p


# --------------------------- Language ---------------------------
class TestLanguage:
    def test_set_language_requires_auth(self):
        r = requests.post(f"{BASE_URL}/api/auth/language", json={"language": "sw"}, timeout=15)
        assert r.status_code == 401

    def test_set_language_valid(self, investor_token):
        h = {"Authorization": f"Bearer {investor_token}"}
        r = requests.post(f"{BASE_URL}/api/auth/language", headers=h, json={"language": "sw"}, timeout=15)
        assert r.status_code == 200, r.text
        assert r.json().get("language") == "sw"
        # verify via /auth/me
        me = requests.get(f"{BASE_URL}/api/auth/me", headers=h, timeout=15).json()
        assert me.get("language") == "sw"
        # restore fr
        requests.post(f"{BASE_URL}/api/auth/language", headers=h, json={"language": "fr"}, timeout=15)

    def test_set_language_invalid(self, investor_token):
        h = {"Authorization": f"Bearer {investor_token}"}
        r = requests.post(f"{BASE_URL}/api/auth/language", headers=h, json={"language": "xx"}, timeout=15)
        assert r.status_code in (400, 422)


# --------------------------- Interactions return credits_earned ---------------------------
class TestInteractionsCreditsEarned:
    def _first_project(self):
        return requests.get(f"{BASE_URL}/api/projects/feed", timeout=15).json()[0]

    def test_like_returns_credits_earned_and_updates_balance(self):
        # use a fresh registered user to avoid "already liked" idempotency
        email = f"TEST_{uuid.uuid4().hex[:8]}@cliclook.com"
        reg = requests.post(
            f"{BASE_URL}/api/auth/register",
            json={"email": email, "password": "Test@1234", "name": "Earner", "role": "investor"},
            timeout=20,
        )
        assert reg.status_code == 200, reg.text
        token = reg.json()["access_token"]
        h = {"Authorization": f"Bearer {token}"}
        # welcome bonus check
        me = requests.get(f"{BASE_URL}/api/auth/me", headers=h, timeout=15).json()
        assert me.get("credit_balance") == 200

        tx = requests.get(f"{BASE_URL}/api/credits/me", headers=h, timeout=15).json()["transactions"]
        assert any(t.get("reason") == "welcome_bonus" for t in tx)

        pid = self._first_project()["id"]
        r = requests.post(
            f"{BASE_URL}/api/interactions",
            headers=h,
            json={"project_id": pid, "type": "like"},
            timeout=15,
        )
        assert r.status_code == 200, r.text
        d = r.json()
        assert d.get("credits_earned") == 1
        assert d.get("credit_balance") == 200 + 1

        # share => +5
        r2 = requests.post(
            f"{BASE_URL}/api/interactions",
            headers=h,
            json={"project_id": pid, "type": "share"},
            timeout=15,
        )
        assert r2.status_code == 200
        assert r2.json().get("credits_earned") == 5


# --------------------------- PCI rule on /donations ---------------------------
class TestPCI:
    def _first_project(self):
        return requests.get(f"{BASE_URL}/api/projects/feed", timeout=15).json()[0]

    def test_donations_masks_full_pan(self, investor_token):
        pid = self._first_project()["id"]
        h = {"Authorization": f"Bearer {investor_token}"}
        r = requests.post(
            f"{BASE_URL}/api/donations",
            headers=h,
            json={"project_id": pid, "amount": 1, "method": "stripe", "card_label": "4585020000422512"},
            timeout=20,
        )
        assert r.status_code == 200, r.text
        assert "4585020000422512" not in r.text
        assert r.json()["card_label"] == "•••• 2512"
