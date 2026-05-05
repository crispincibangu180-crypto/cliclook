"""Comprehensive backend tests for cliclook"""
import os
import time
import uuid
import pytest
import requests

BASE_URL = (os.environ.get("EXPO_PUBLIC_BACKEND_URL") or "https://compliance-hub-666.preview.emergentagent.com").rstrip("/")


# --------------------------- Health & Meta ---------------------------
class TestMeta:
    def test_root(self):
        r = requests.get(f"{BASE_URL}/api/", timeout=15)
        assert r.status_code == 200
        assert r.json().get("app") == "cliclook"

    def test_meta_config(self):
        r = requests.get(f"{BASE_URL}/api/meta/config", timeout=15)
        assert r.status_code == 200
        d = r.json()
        assert "Science" in d["domains"]
        # tiers
        keys = [t["key"] for t in d["tiers"]]
        assert keys == ["bronze", "silver", "gold", "platinum"]
        assert d["support_points"]["like"] == 1
        assert d["support_points"]["share"] == 8
        assert "stripe" in d["supported_methods"]


# --------------------------- Auth ---------------------------
class TestAuth:
    def test_register_and_login(self):
        unique_email = f"TEST_{uuid.uuid4().hex[:8]}@cliclook.com"
        r = requests.post(
            f"{BASE_URL}/api/auth/register",
            json={"email": unique_email, "password": "Test@1234", "name": "Test User", "role": "creator"},
            timeout=20,
        )
        assert r.status_code == 200, r.text
        body = r.json()
        assert "access_token" in body
        # backend lowercases emails (RFC-compliant)
        assert body["user"]["email"] == unique_email.lower()

        # login
        r2 = requests.post(
            f"{BASE_URL}/api/auth/login",
            json={"email": unique_email, "password": "Test@1234"},
            timeout=20,
        )
        assert r2.status_code == 200
        token = r2.json()["access_token"]

        # me
        me = requests.get(f"{BASE_URL}/api/auth/me", headers={"Authorization": f"Bearer {token}"}, timeout=15)
        assert me.status_code == 200
        assert me.json()["email"] == unique_email.lower()

    def test_login_seeded_creator(self, creator_token):
        assert creator_token

    def test_login_seeded_admin(self, admin_token):
        assert admin_token

    def test_login_seeded_investor(self, investor_token):
        assert investor_token

    def test_me_unauth(self):
        r = requests.get(f"{BASE_URL}/api/auth/me", timeout=15)
        assert r.status_code == 401

    def test_google_session_invalid(self):
        r = requests.post(
            f"{BASE_URL}/api/auth/google/session",
            json={"session_id": "INVALID_SESSION_FAKE_123"},
            timeout=20,
        )
        # Expect 400 for invalid session per spec
        assert r.status_code == 400, f"Expected 400, got {r.status_code}: {r.text}"

    def test_brute_force_lockout(self):
        # NOTE: behind k8s ingress, client IP varies per request, so the per-IP+email
        # counter may need a few extra attempts before any single IP hits 5.
        email = f"TEST_brute_{uuid.uuid4().hex[:6]}@cliclook.com"
        requests.post(
            f"{BASE_URL}/api/auth/register",
            json={"email": email, "password": "Right@1234", "name": "Brute Test"},
            timeout=15,
        )
        got_429 = False
        for i in range(15):
            r = requests.post(
                f"{BASE_URL}/api/auth/login",
                json={"email": email, "password": "WrongPass!"},
                timeout=15,
            )
            if r.status_code == 429:
                got_429 = True
                break
        assert got_429, "Expected 429 lockout within 15 attempts"


# --------------------------- Projects ---------------------------
class TestProjects:
    def test_feed_returns_seed_projects(self):
        r = requests.get(f"{BASE_URL}/api/projects/feed", timeout=15)
        assert r.status_code == 200
        items = r.json()
        assert len(items) >= 6, f"Expected >=6 seed projects, got {len(items)}"
        # sorted desc by support_score
        scores = [p["support_score"] for p in items]
        assert scores == sorted(scores, reverse=True)
        # essential fields
        p = items[0]
        for k in ["id", "title", "description", "domain", "objective_amount", "raised_amount", "support_score", "locked"]:
            assert k in p

    def test_feed_filter_by_domain(self):
        r = requests.get(f"{BASE_URL}/api/projects/feed", params={"domain": "Science"}, timeout=15)
        assert r.status_code == 200
        items = r.json()
        assert len(items) >= 1
        for p in items:
            assert p["domain"] == "Science"

    def test_discover(self):
        r = requests.get(f"{BASE_URL}/api/projects/discover", timeout=20)
        assert r.status_code == 200
        d = r.json()
        assert "trending" in d and "by_domain" in d
        assert len(d["trending"]) >= 1
        assert "Science" in d["by_domain"]

    def test_get_single_project(self):
        feed = requests.get(f"{BASE_URL}/api/projects/feed", timeout=15).json()
        pid = feed[0]["id"]
        r = requests.get(f"{BASE_URL}/api/projects/{pid}", timeout=15)
        assert r.status_code == 200
        assert r.json()["id"] == pid

    def test_get_unknown_project_404(self):
        r = requests.get(f"{BASE_URL}/api/projects/p_doesnotexist", timeout=15)
        assert r.status_code == 404

    def test_create_project_requires_auth(self):
        r = requests.post(
            f"{BASE_URL}/api/projects",
            json={"title": "X", "description": "Y" * 20, "domain": "Tech", "objective_amount": 100},
            timeout=15,
        )
        assert r.status_code == 401

    def test_create_project_authed(self, creator_token):
        r = requests.post(
            f"{BASE_URL}/api/projects",
            headers={"Authorization": f"Bearer {creator_token}"},
            json={
                "title": "TEST_Projet auto",
                "description": "Description complète d'un projet de test pour valider la création par l'API et la modération automatique.",
                "domain": "Technologie",
                "objective_amount": 500,
                "funding_models": ["D"],
            },
            timeout=60,  # AI moderation
        )
        assert r.status_code == 200, r.text
        data = r.json()
        assert data["title"] == "TEST_Projet auto"
        assert data["raised_amount"] == 0
        assert data["locked"] is True


# --------------------------- Interactions ---------------------------
class TestInteractions:
    def _first_project(self):
        return requests.get(f"{BASE_URL}/api/projects/feed", timeout=15).json()[0]

    def test_like_idempotent_and_score(self, investor_token):
        proj = self._first_project()
        pid = proj["id"]
        before = proj["support_score"]
        h = {"Authorization": f"Bearer {investor_token}"}
        r1 = requests.post(f"{BASE_URL}/api/interactions", headers=h, json={"project_id": pid, "type": "like"}, timeout=15)
        assert r1.status_code == 200
        # idempotent
        r2 = requests.post(f"{BASE_URL}/api/interactions", headers=h, json={"project_id": pid, "type": "like"}, timeout=15)
        assert r2.status_code == 200
        assert r2.json().get("already") is True
        # score increased by ~1
        after = requests.get(f"{BASE_URL}/api/projects/{pid}", timeout=15).json()
        assert after["support_score"] >= before + 1

    def test_comment_increments(self, investor_token):
        pid = self._first_project()["id"]
        h = {"Authorization": f"Bearer {investor_token}"}
        before = requests.get(f"{BASE_URL}/api/projects/{pid}", timeout=15).json()["comments_count"]
        r = requests.post(f"{BASE_URL}/api/interactions", headers=h, json={"project_id": pid, "type": "comment", "text": "TEST_super projet"}, timeout=15)
        assert r.status_code == 200
        after = requests.get(f"{BASE_URL}/api/projects/{pid}", timeout=15).json()["comments_count"]
        assert after == before + 1

    def test_share_view_subscribe(self, investor_token):
        pid = self._first_project()["id"]
        h = {"Authorization": f"Bearer {investor_token}"}
        for t in ["share", "view", "subscribe"]:
            r = requests.post(f"{BASE_URL}/api/interactions", headers=h, json={"project_id": pid, "type": t}, timeout=15)
            assert r.status_code == 200, f"{t} -> {r.text}"
        # subscribe idempotent
        r2 = requests.post(f"{BASE_URL}/api/interactions", headers=h, json={"project_id": pid, "type": "subscribe"}, timeout=15)
        assert r2.json().get("already") is True


# --------------------------- Donations & PCI ---------------------------
class TestDonations:
    def _first_project(self):
        return requests.get(f"{BASE_URL}/api/projects/feed", timeout=15).json()[0]

    def test_stripe_card_label_is_masked(self, investor_token):
        pid = self._first_project()["id"]
        h = {"Authorization": f"Bearer {investor_token}"}
        r = requests.post(
            f"{BASE_URL}/api/donations",
            headers=h,
            json={"project_id": pid, "amount": 5, "method": "stripe", "card_label": "4585020000422512"},
            timeout=20,
        )
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["card_label"] == "•••• 2512"
        # ensure raw PAN never echoed
        assert "4585020000422512" not in r.text
        assert d["status"] == "completed"

    def test_mobile_money_phone_is_masked(self, investor_token):
        pid = self._first_project()["id"]
        h = {"Authorization": f"Bearer {investor_token}"}
        r = requests.post(
            f"{BASE_URL}/api/donations",
            headers=h,
            json={"project_id": pid, "amount": 2, "method": "mobile_money", "mobile_label": "0838355935"},
            timeout=20,
        )
        assert r.status_code == 200, r.text
        d = r.json()
        # last-3 digits visible
        assert d["mobile_label"] is not None
        assert d["mobile_label"].endswith("935")
        assert "0838355935" not in r.text

    def test_donation_increments_raised(self, investor_token):
        pid = self._first_project()["id"]
        h = {"Authorization": f"Bearer {investor_token}"}
        before = requests.get(f"{BASE_URL}/api/projects/{pid}", timeout=15).json()
        r = requests.post(
            f"{BASE_URL}/api/donations",
            headers=h,
            json={"project_id": pid, "amount": 7, "method": "demo"},
            timeout=15,
        )
        assert r.status_code == 200
        after = requests.get(f"{BASE_URL}/api/projects/{pid}", timeout=15).json()
        assert round(after["raised_amount"] - before["raised_amount"], 2) == 7.0
        # 1 USD = 1000 points
        assert after["support_score"] >= before["support_score"] + 7000 - 1


# --------------------------- Wallet & Withdraw ---------------------------
class TestWallet:
    def test_wallet_me(self, creator_token):
        r = requests.get(f"{BASE_URL}/api/wallet/me", headers={"Authorization": f"Bearer {creator_token}"}, timeout=20)
        assert r.status_code == 200
        d = r.json()
        for k in ["total_raised", "locked_balance", "unlocked_balance", "total_donated", "projects_count", "donations_count", "recent_transactions"]:
            assert k in d, f"missing {k}"
        # creator has 6 seeded projects
        assert d["projects_count"] >= 6

    def test_withdraw_locked(self, creator_token):
        # find a creator project with raised < objective
        r = requests.get(f"{BASE_URL}/api/projects/feed", timeout=15).json()
        # creator has all seeded projects
        locked_proj = None
        for p in r:
            if p["raised_amount"] < p["objective_amount"]:
                locked_proj = p
                break
        assert locked_proj, "expected at least one locked project"
        rr = requests.post(
            f"{BASE_URL}/api/wallet/withdraw",
            headers={"Authorization": f"Bearer {creator_token}"},
            json={"project_id": locked_proj["id"], "method": "demo"},
            timeout=15,
        )
        assert rr.status_code == 400
        assert "Fonds verrouill" in rr.text

    def test_withdraw_unlocked(self, creator_token):
        # find a creator project where raised >= objective ('Plateforme e-learning Kinshasa')
        r = requests.get(f"{BASE_URL}/api/projects/feed", timeout=15).json()
        unlocked = None
        for p in r:
            if p["raised_amount"] >= p["objective_amount"]:
                unlocked = p
                break
        assert unlocked, "expected at least one unlocked project"
        rr = requests.post(
            f"{BASE_URL}/api/wallet/withdraw",
            headers={"Authorization": f"Bearer {creator_token}"},
            json={"project_id": unlocked["id"], "method": "demo"},
            timeout=15,
        )
        assert rr.status_code == 200, rr.text
        assert rr.json().get("ok") is True


# --------------------------- AI ---------------------------
class TestAI:
    def test_recommendations_french(self, investor_token):
        r = requests.post(
            f"{BASE_URL}/api/ai/recommendations",
            headers={"Authorization": f"Bearer {investor_token}"},
            json={"user_text": "Je m'intéresse à la technologie et l'éducation"},
            timeout=90,
        )
        assert r.status_code == 200, r.text
        ans = r.json()["answer"]
        assert isinstance(ans, str) and len(ans) > 5

    def test_score_insights_french(self, creator_token):
        r = requests.post(
            f"{BASE_URL}/api/ai/score-insights",
            headers={"Authorization": f"Bearer {creator_token}"},
            json={},
            timeout=90,
        )
        assert r.status_code == 200, r.text
        assert "answer" in r.json()
