"""cliclook V2 backend test suite.

Runs against the local FastAPI at http://localhost:8001/api/...

Reports pass/fail per priority test from the review request.
"""
from __future__ import annotations

import json
import re
import subprocess
import time
import sys
from typing import Any, Optional

import requests

BASE = "http://localhost:8001/api"

CREATOR_EMAIL = "creator@cliclook.com"
CREATOR_PASS = "Creator@2026!"
ADMIN_EMAIL = "admin@cliclook.com"
ADMIN_PASS = "Admin@2026!"
INVESTOR_EMAIL = "investor@cliclook.com"
INVESTOR_PASS = "Investor@2026!"

results: list[tuple[str, bool, str]] = []


def record(name: str, ok: bool, detail: str = "") -> None:
    status = "PASS" if ok else "FAIL"
    print(f"[{status}] {name}: {detail}")
    results.append((name, ok, detail))


def login(email: str, password: str) -> dict:
    r = requests.post(f"{BASE}/auth/login", json={"email": email, "password": password}, timeout=15)
    assert r.status_code == 200, f"login failed for {email}: {r.status_code} {r.text}"
    return r.json()


def auth_header(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


def get_latest_otp_for(email: str) -> Optional[str]:
    """Tail backend logs and grep OTP-PREVIEW line for email."""
    # grep both err and out logs
    try:
        out = subprocess.run(
            ["grep", "-h", "OTP-PREVIEW", "/var/log/supervisor/backend.err.log", "/var/log/supervisor/backend.out.log"],
            capture_output=True, text=True, timeout=10,
        ).stdout
    except Exception as e:
        print(f"grep failed: {e}")
        return None
    # find lines for this email, take latest
    lines = [ln for ln in out.splitlines() if f"email={email}" in ln]
    if not lines:
        return None
    last = lines[-1]
    m = re.search(r"code=(\d{4,8})", last)
    return m.group(1) if m else None


# ----------------------------------------------------------------------------
# 0. Login all three accounts
# ----------------------------------------------------------------------------
print("\n=== 0. Auth bootstrap ===")
try:
    creator = login(CREATOR_EMAIL, CREATOR_PASS)
    admin = login(ADMIN_EMAIL, ADMIN_PASS)
    investor = login(INVESTOR_EMAIL, INVESTOR_PASS)
    creator_tok = creator["access_token"]
    admin_tok = admin["access_token"]
    investor_tok = investor["access_token"]
    creator_id = creator["user"]["id"]
    investor_id = investor["user"]["id"]
    record("seed_logins", True, f"creator={creator_id} investor={investor_id}")
except Exception as e:
    record("seed_logins", False, str(e))
    print("FATAL: cannot continue without auth")
    sys.exit(1)


# ----------------------------------------------------------------------------
# 1. OTP flow
# ----------------------------------------------------------------------------
print("\n=== 1. Email OTP send + verify ===")

# 1a. Send
r = requests.post(f"{BASE}/auth/otp/send", json={"email": CREATOR_EMAIL}, timeout=10)
ok = r.status_code == 200 and r.json().get("ok") is True and r.json().get("ttl_minutes") == 10
record("otp_send", ok, f"{r.status_code} {r.text[:120]}")

# small wait for log flush
time.sleep(1)
code = get_latest_otp_for(CREATOR_EMAIL)
record("otp_code_in_log", code is not None, f"code={code}")

# 1b. Verify with correct code
if code:
    r = requests.post(f"{BASE}/auth/otp/verify", json={"email": CREATOR_EMAIL, "code": code}, timeout=10)
    body = {}
    try:
        body = r.json()
    except Exception:
        pass
    ok = r.status_code == 200 and body.get("ok") and body.get("verified")
    record("otp_verify_valid", ok, f"{r.status_code} {body}")

    # 1c. Re-verify same code → should be 400 ("déjà utilisé")
    r2 = requests.post(f"{BASE}/auth/otp/verify", json={"email": CREATOR_EMAIL, "code": code}, timeout=10)
    msg = ""
    try:
        msg = r2.json().get("detail", "")
    except Exception:
        msg = r2.text
    ok = r2.status_code == 400 and ("déjà" in msg or "deja" in msg or "utilisé" in msg or "consumed" in msg.lower())
    record("otp_verify_reuse_blocked", ok, f"{r2.status_code} {msg}")
else:
    record("otp_verify_valid", False, "skipped — could not read code from logs")

# 1d. Check email_verified via /auth/me
r = requests.get(f"{BASE}/auth/me", headers=auth_header(creator_tok), timeout=10)
ok = r.status_code == 200 and r.json().get("email_verified") is True
record("otp_user_email_verified_flag", ok, f"{r.status_code} email_verified={r.json().get('email_verified')}")

# 1e. Invalid code → expect 400
# Send a fresh code first so an active record exists
requests.post(f"{BASE}/auth/otp/send", json={"email": INVESTOR_EMAIL}, timeout=10)
r = requests.post(f"{BASE}/auth/otp/verify", json={"email": INVESTOR_EMAIL, "code": "000000"}, timeout=10)
ok = r.status_code == 400
record("otp_verify_invalid_code", ok, f"{r.status_code} {r.text[:120]}")


# ----------------------------------------------------------------------------
# 2. Profile update PATCH /api/users/me
# ----------------------------------------------------------------------------
print("\n=== 2. Profile update ===")

# 2a. name only
r = requests.patch(f"{BASE}/users/me", headers=auth_header(creator_tok), json={"name": "Cibangu Test"}, timeout=10)
ok = r.status_code == 200 and r.json().get("name") == "Cibangu Test"
record("profile_update_name", ok, f"{r.status_code} name={r.json().get('name') if r.status_code==200 else r.text[:80]}")

# 2b. country valid
r = requests.patch(f"{BASE}/users/me", headers=auth_header(creator_tok), json={"country": "CM"}, timeout=10)
ok = r.status_code == 200 and r.json().get("country") == "CM"
record("profile_update_country_valid", ok, f"{r.status_code} country={r.json().get('country') if r.status_code==200 else r.text[:80]}")

# 2c. country invalid → expect 200, keeps previous (CM)
r = requests.patch(f"{BASE}/users/me", headers=auth_header(creator_tok), json={"country": "XX"}, timeout=10)
# The endpoint requires at least one updatable field; invalid country alone yields HTTP 400
# Per spec: "200 (silently keeps default; no error)". Verify behaviour.
body = {}
try:
    body = r.json()
except Exception:
    pass
if r.status_code == 200:
    ok = body.get("country") in ("CM", "CD")
    record("profile_update_country_invalid_silent", ok, f"200 country={body.get('country')}")
else:
    # known deviation: returns 400 if no other field provided
    record("profile_update_country_invalid_silent", False,
           f"expected 200 (silent), got {r.status_code} {str(body)[:120]} — server requires at least one valid field")

# 2d. picture small base64
small_pic = "data:image/png;base64," + ("A" * 100)
r = requests.patch(f"{BASE}/users/me", headers=auth_header(creator_tok), json={"picture": small_pic}, timeout=10)
ok = r.status_code == 200 and r.json().get("picture", "").startswith("data:image")
record("profile_update_picture_small", ok, f"{r.status_code}")

# 2e. picture too big → 413
big_pic = "data:image/png;base64," + ("A" * 3_000_000)
r = requests.patch(f"{BASE}/users/me", headers=auth_header(creator_tok), json={"picture": big_pic}, timeout=30)
ok = r.status_code == 413
record("profile_update_picture_too_large_413", ok, f"{r.status_code} {r.text[:80]}")

# Restore name to "Cibangu Test" (keep CM as country)


# ----------------------------------------------------------------------------
# 3. Delete account DELETE /api/users/me
# ----------------------------------------------------------------------------
print("\n=== 3. Delete account ===")
# Use unique email to avoid clashes
del_email = f"delete_me_{int(time.time())}@test.com"
r = requests.post(f"{BASE}/auth/register", json={
    "email": del_email, "password": "Test1234", "name": "To Delete", "country": "CD",
}, timeout=10)
ok = r.status_code == 200 and "access_token" in r.json()
record("delete_register_fresh", ok, f"{r.status_code} {r.text[:80]}")

if ok:
    del_tok = r.json()["access_token"]
    r = requests.delete(f"{BASE}/users/me", headers=auth_header(del_tok), timeout=10)
    body = r.json() if r.headers.get("content-type","").startswith("application/json") else {}
    ok = r.status_code == 200 and body.get("ok") and body.get("deleted")
    record("delete_users_me_returns_ok", ok, f"{r.status_code} {body}")

    # Try login again → expect 401
    r = requests.post(f"{BASE}/auth/login", json={"email": del_email, "password": "Test1234"}, timeout=10)
    ok = r.status_code in (400, 401)
    record("delete_login_after_delete_rejected", ok, f"{r.status_code}")


# ----------------------------------------------------------------------------
# 4. Countries
# ----------------------------------------------------------------------------
print("\n=== 4. Countries ===")
r = requests.get(f"{BASE}/meta/countries", timeout=10)
ok = r.status_code == 200
detail = ""
if ok:
    body = r.json()
    countries = body.get("countries", [])
    default = body.get("default")
    has_30 = len(countries) == 30
    first_is_cd = len(countries) > 0 and countries[0].get("code") == "CD"
    default_cd = default == "CD"
    keys_ok = all(set(c.keys()) >= {"code", "name_fr", "flag", "phone"} for c in countries)
    ok = has_30 and first_is_cd and default_cd and keys_ok
    detail = f"len={len(countries)} first={countries[0].get('code') if countries else None} default={default} keys_ok={keys_ok}"
record("countries_list", ok, detail or f"{r.status_code} {r.text[:80]}")


# ----------------------------------------------------------------------------
# 5. Admin stats
# ----------------------------------------------------------------------------
print("\n=== 5. Admin stats ===")
# 5a. As creator → 403
r = requests.get(f"{BASE}/admin/stats", headers=auth_header(creator_tok), timeout=10)
ok = r.status_code == 403
record("admin_stats_creator_forbidden", ok, f"{r.status_code} {r.text[:80]}")

# 5b. As admin → 200 with required keys
r = requests.get(f"{BASE}/admin/stats", headers=auth_header(admin_tok), timeout=15)
admin_body_before = None
ok = r.status_code == 200
detail = ""
if ok:
    body = r.json()
    admin_body_before = body
    required = ["users", "projects", "donations", "credits", "revenue_split_11",
                "current_split_projection", "by_country", "premium_active",
                "app_launch_date", "recent_donations"]
    missing = [k for k in required if k not in body]
    sub_ok = (
        "total" in body.get("users", {}) and "verified" in body.get("users", {}) and
        "total" in body.get("projects", {}) and
        "total_usd" in body.get("donations", {}) and "count" in body.get("donations", {}) and
        "total_circulating" in body.get("credits", {}) and body["credits"].get("rate_per_usd") == 100
    )
    split = body.get("revenue_split_11", {})
    split_sum = sum(split.values()) if split else 0
    split_ok = abs(split_sum - 1.0) < 1e-6
    premium_ok = body.get("premium_active") is False  # current date ~2026-06 → 180d not elapsed
    ok = not missing and sub_ok and split_ok and premium_ok
    detail = f"missing={missing} sub_ok={sub_ok} split_sum={split_sum} premium_active={body.get('premium_active')}"
record("admin_stats_full", ok, detail or f"{r.status_code} {r.text[:100]}")


# ----------------------------------------------------------------------------
# 6. Feature gating
# ----------------------------------------------------------------------------
print("\n=== 6. Feature gating ===")
r = requests.get(f"{BASE}/feature/gate", params={"feature": "live_streaming"},
                 headers=auth_header(creator_tok), timeout=10)
ok = r.status_code == 200 and "locked" in r.json() and r.json().get("locked") is False
record("feature_gate_live_streaming_unlocked", ok, f"{r.status_code} body={r.json() if r.status_code==200 else r.text[:80]}")

r = requests.get(f"{BASE}/feature/gate", params={"feature": "basic_thing"},
                 headers=auth_header(creator_tok), timeout=10)
ok = r.status_code == 200 and r.json().get("locked") is False
record("feature_gate_basic_unlocked", ok, f"{r.status_code} body={r.json() if r.status_code==200 else r.text[:80]}")


# ----------------------------------------------------------------------------
# 7. Donation → revenue_ledger
# ----------------------------------------------------------------------------
print("\n=== 7. Donation revenue ledger ===")
# Find first project from feed
r = requests.get(f"{BASE}/projects/feed", timeout=10)
projects_feed = r.json() if r.status_code == 200 else []
if not projects_feed:
    # ensure there is a project — creator creates one
    pr = requests.post(f"{BASE}/projects", headers=auth_header(creator_tok), json={
        "title": "Projet Test Don", "description": "Projet créé pour tester le ledger de revenus.",
        "domain": "Tech", "objective_amount": 1000, "funding_models": ["D"],
    }, timeout=20)
    if pr.status_code == 200:
        projects_feed = [pr.json()]
        record("donation_helper_create_project", True, pr.json().get("id"))
    else:
        record("donation_helper_create_project", False, f"{pr.status_code} {pr.text[:120]}")

project_id = projects_feed[0]["id"] if projects_feed else None
record("donation_have_project", project_id is not None, f"project_id={project_id}")

# Get admin stats BEFORE for the delta comparison
total_usd_before = (admin_body_before or {}).get("donations", {}).get("total_usd", 0) if admin_body_before else 0

# IMPORTANT: review request says POST /api/wallet/donate. That endpoint doesn't exist.
# We test POST /api/donations (which writes revenue_ledger) using method=demo with amount=2.50.
# Note: method=credits is also valid via /api/credits/donate but that path doesn't write the ledger.
if project_id:
    r = requests.post(f"{BASE}/donations", headers=auth_header(investor_tok), json={
        "project_id": project_id, "amount": 2.50, "method": "demo",
    }, timeout=15)
    ok = r.status_code == 200 and r.json().get("status") == "completed"
    record("donation_post", ok, f"{r.status_code} body={r.text[:120]}")
else:
    record("donation_post", False, "no project")

# Re-fetch admin stats — total_usd should have increased ~2.50
time.sleep(0.5)
r = requests.get(f"{BASE}/admin/stats", headers=auth_header(admin_tok), timeout=15)
if r.status_code == 200:
    total_usd_after = r.json().get("donations", {}).get("total_usd", 0)
    delta = round(total_usd_after - total_usd_before, 2)
    ok = abs(delta - 2.50) < 0.01
    record("donation_stats_delta_2.50", ok, f"before={total_usd_before} after={total_usd_after} delta={delta}")
else:
    record("donation_stats_delta_2.50", False, f"{r.status_code}")


# ----------------------------------------------------------------------------
# 8. Privacy filter on raised_amount
# ----------------------------------------------------------------------------
print("\n=== 8. Privacy filter on raised_amount ===")
# Unauth feed
r = requests.get(f"{BASE}/projects/feed", timeout=10)
ok_priv_unauth = False
detail = ""
if r.status_code == 200:
    feed = r.json()
    bad = []
    for p in feed:
        if p.get("raised_amount") is not None:
            bad.append((p["id"], "raised_amount not None"))
        if p.get("is_owner") is not False:
            bad.append((p["id"], f"is_owner={p.get('is_owner')}"))
        pp = p.get("progress_pct")
        if not (isinstance(pp, (int, float)) and 0 <= pp <= 100):
            bad.append((p["id"], f"progress_pct={pp}"))
    ok_priv_unauth = not bad
    detail = f"n={len(feed)} bad={bad[:3]}"
record("privacy_unauth_feed", ok_priv_unauth, detail or f"{r.status_code}")

# Authed as creator — own projects should expose raised_amount + is_owner=true
r = requests.get(f"{BASE}/projects/feed", headers=auth_header(creator_tok), timeout=10)
ok_priv_owner = False
detail = ""
if r.status_code == 200:
    feed = r.json()
    own = [p for p in feed if p.get("creator_id") == creator_id]
    other = [p for p in feed if p.get("creator_id") != creator_id]
    bad = []
    for p in own:
        if p.get("is_owner") is not True:
            bad.append((p["id"], f"own is_owner={p.get('is_owner')}"))
        if not isinstance(p.get("raised_amount"), (int, float)):
            bad.append((p["id"], f"own raised_amount={p.get('raised_amount')}"))
    for p in other:
        if p.get("raised_amount") is not None:
            bad.append((p["id"], f"other raised={p.get('raised_amount')}"))
    ok_priv_owner = not bad and (len(own) > 0 or len(other) >= 0)
    detail = f"own={len(own)} other={len(other)} bad={bad[:3]}"
record("privacy_owner_sees_amount", ok_priv_owner, detail or f"{r.status_code}")


# ----------------------------------------------------------------------------
# 9. Messaging
# ----------------------------------------------------------------------------
print("\n=== 9. Messaging ===")
msg_text = "Salut, ça va ?"
r = requests.post(f"{BASE}/messages", headers=auth_header(creator_tok),
                  json={"to_user_id": investor_id, "text": msg_text}, timeout=10)
sent_msg = r.json() if r.status_code == 200 else {}
ok = r.status_code == 200 and "id" in sent_msg
record("msg_send", ok, f"{r.status_code} id={sent_msg.get('id')}")

# Creator inbox should have a thread w/ investor
r = requests.get(f"{BASE}/messages/inbox", headers=auth_header(creator_tok), timeout=10)
ok = False
if r.status_code == 200:
    threads = r.json().get("threads", [])
    has_thread = any(t.get("peer", {}).get("id") == investor_id for t in threads)
    ok = has_thread
record("msg_inbox_creator_has_thread", ok, f"{r.status_code} threads={len(r.json().get('threads', [])) if r.status_code==200 else '-'}")

# Investor reads conversation with creator
r = requests.get(f"{BASE}/messages/with/{creator_id}", headers=auth_header(investor_tok), timeout=10)
items = r.json().get("items", []) if r.status_code == 200 else []
ok = r.status_code == 200 and any(i.get("text") == msg_text for i in items)
record("msg_investor_reads_thread", ok, f"{r.status_code} items={len(items)}")

# Re-fetch the same thread → message should be marked read
r = requests.get(f"{BASE}/messages/with/{creator_id}", headers=auth_header(investor_tok), timeout=10)
items = r.json().get("items", []) if r.status_code == 200 else []
read_ok = all(i.get("read") for i in items if i.get("from_user_id") == creator_id and i.get("text") == msg_text)
record("msg_read_flag_flipped", read_ok, f"items_match={[i.get('read') for i in items if i.get('text')==msg_text]}")


# ----------------------------------------------------------------------------
# 10. Invitations
# ----------------------------------------------------------------------------
print("\n=== 10. Invitations ===")
r = requests.post(f"{BASE}/invitations", headers=auth_header(creator_tok),
                  json={"to_user_id": investor_id, "note": "Rejoins mon projet"}, timeout=10)
inv = r.json() if r.status_code == 200 else {}
inv_id = inv.get("id")
ok = r.status_code == 200 and inv_id is not None
record("inv_send", ok, f"{r.status_code} id={inv_id}")

# Investor sees pending
r = requests.get(f"{BASE}/invitations/me", headers=auth_header(investor_tok), timeout=10)
items = r.json().get("items", []) if r.status_code == 200 else []
ok = any(i.get("id") == inv_id and i.get("status") == "pending" for i in items)
record("inv_investor_sees_pending", ok, f"items={len(items)}")

# Investor accepts
if inv_id:
    r = requests.post(f"{BASE}/invitations/{inv_id}/respond", params={"decision": "accepted"},
                      headers=auth_header(investor_tok), timeout=10)
    ok = r.status_code == 200 and r.json().get("status") == "accepted"
    record("inv_accept", ok, f"{r.status_code} {r.text[:80]}")

# Creator sees status=accepted
r = requests.get(f"{BASE}/invitations/me", headers=auth_header(creator_tok), timeout=10)
items = r.json().get("items", []) if r.status_code == 200 else []
ok = any(i.get("id") == inv_id and i.get("status") == "accepted" for i in items)
record("inv_creator_sees_accepted", ok, f"items={len(items)}")


# ----------------------------------------------------------------------------
# SUMMARY
# ----------------------------------------------------------------------------
print("\n=========== SUMMARY ===========")
passed = sum(1 for _, ok, _ in results if ok)
failed = sum(1 for _, ok, _ in results if not ok)
print(f"Total: {len(results)}  Pass: {passed}  Fail: {failed}")
print("\nFailures:")
for name, ok, detail in results:
    if not ok:
        print(f"  [FAIL] {name} — {detail}")

sys.exit(0 if failed == 0 else 1)
