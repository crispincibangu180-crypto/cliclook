import os
import pytest
import requests

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL") or "https://compliance-hub-666.preview.emergentagent.com"
BASE_URL = BASE_URL.rstrip("/")


@pytest.fixture(scope="session")
def base_url():
    return BASE_URL


@pytest.fixture
def api_client():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s


@pytest.fixture(scope="session")
def creator_token():
    r = requests.post(
        f"{BASE_URL}/api/auth/login",
        json={"email": "creator@cliclook.com", "password": "Creator@2026!"},
        timeout=20,
    )
    assert r.status_code == 200, f"creator login failed: {r.status_code} {r.text}"
    return r.json()["access_token"]


@pytest.fixture(scope="session")
def investor_token():
    r = requests.post(
        f"{BASE_URL}/api/auth/login",
        json={"email": "investor@cliclook.com", "password": "Investor@2026!"},
        timeout=20,
    )
    assert r.status_code == 200, f"investor login failed: {r.status_code} {r.text}"
    return r.json()["access_token"]


@pytest.fixture(scope="session")
def admin_token():
    r = requests.post(
        f"{BASE_URL}/api/auth/login",
        json={"email": "admin@cliclook.com", "password": "Admin@2026!"},
        timeout=20,
    )
    assert r.status_code == 200, f"admin login failed: {r.status_code} {r.text}"
    return r.json()["access_token"]
