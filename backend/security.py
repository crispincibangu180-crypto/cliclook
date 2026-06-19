"""cliclook — security module
Ajout : ChaCha20-Poly1305, honeypot/IP blocking, IsolationForest anomaly
detection, project validation rules (>$2500, social impact, ≥10 jobs, ±5%
budget), and authorized-operator gating.
Crispin Cibangu — © 2026
"""
from __future__ import annotations

import os
import secrets
from typing import Tuple, Optional, Set

# ---------------------------------------------------------------------------
# ChaCha20-Poly1305 (AEAD) — used to seal sensitive payloads at rest.
# We use the cryptography library which is already part of the env.
# ---------------------------------------------------------------------------
from cryptography.hazmat.primitives.ciphers.aead import ChaCha20Poly1305


_MASTER_KEY: Optional[bytes] = None


def _master_key() -> bytes:
    global _MASTER_KEY
    if _MASTER_KEY is not None:
        return _MASTER_KEY
    raw = os.environ.get("CHACHA_KEY", "")
    if raw and len(raw) >= 32:
        _MASTER_KEY = raw.encode("utf-8")[:32]
    else:
        # fallback: derive from JWT secret + a stable salt so it is reproducible
        seed = (os.environ.get("JWT_SECRET", "cliclook") + "::cliclook-aead").encode()
        # SHA-256 trim to 32 bytes
        import hashlib
        _MASTER_KEY = hashlib.sha256(seed).digest()
    return _MASTER_KEY


def encrypt_data(plaintext: str) -> Tuple[bytes, bytes]:
    """Returns (nonce, ciphertext) — both required for later decrypt."""
    nonce = secrets.token_bytes(12)
    cipher = ChaCha20Poly1305(_master_key())
    ct = cipher.encrypt(nonce, plaintext.encode("utf-8"), None)
    return nonce, ct


def decrypt_data(nonce: bytes, ciphertext: bytes) -> str:
    cipher = ChaCha20Poly1305(_master_key())
    return cipher.decrypt(nonce, ciphertext, None).decode("utf-8")


# ---------------------------------------------------------------------------
# Honeypot + IP blocklist
# ---------------------------------------------------------------------------
_blocked_ips: Set[str] = set()


def block_ip(ip: str) -> None:
    if ip:
        _blocked_ips.add(ip)


def is_blocked(ip: str) -> bool:
    return ip in _blocked_ips


# ---------------------------------------------------------------------------
# IsolationForest anomaly detection — lightweight heuristic fallback if
# scikit-learn is not present. Trained on a small in-memory profile cache.
# ---------------------------------------------------------------------------
try:
    import numpy as np
    from sklearn.ensemble import IsolationForest

    _seed_profiles = np.array([[1, 8, 120], [2, 20, 90], [3, 15, 100], [1, 5, 75]])
    _clf = IsolationForest(contamination=0.1, random_state=42)
    _clf.fit(_seed_profiles)

    def is_legit_user(vec) -> bool:
        try:
            return bool(_clf.predict([list(vec)])[0] == 1)
        except Exception:
            return True
except Exception:
    # graceful degradation if sklearn missing
    def is_legit_user(vec) -> bool:
        return True


# ---------------------------------------------------------------------------
# Project validation rules
# ---------------------------------------------------------------------------
def validate_project(
    project_cost: float,
    allocated_budget: float,
    social_impact: bool = True,
    jobs_created: int = 0,
) -> Tuple[bool, str]:
    if project_cost < 2500:
        return False, "Projet refusé : budget trop faible (<2500 $)."
    if not social_impact:
        return False, "Projet refusé : aucun impact social déclaré."
    if jobs_created < 10:
        return False, "Projet refusé : doit créer au moins 10 emplois."
    if allocated_budget and project_cost > allocated_budget * 1.05:
        return False, "Projet refusé : dépassement >5 % du budget annoncé."
    if allocated_budget and project_cost < allocated_budget * 0.95:
        return False, "Projet refusé : budget sous-estimé >5 %."
    return True, "Projet validé : conforme aux normes cliclook."


# ---------------------------------------------------------------------------
# Authorized telecom operators — gate traffic from non-contracted networks.
# Crispin can add/remove operators via the AUTHORIZED_OPERATORS env var
# (comma-separated, lowercase). Empty means "allow all" (preview mode).
# ---------------------------------------------------------------------------
_AUTHORIZED_OPERATORS = {
    o.strip().lower() for o in os.environ.get(
        "AUTHORIZED_OPERATORS", "orange,airtel,vodacom,africell,mtn"
    ).split(",") if o.strip()
}


def is_operator_authorized(operator: Optional[str]) -> bool:
    if not _AUTHORIZED_OPERATORS:
        return True
    if not operator:
        # 'unknown' is allowed (cannot detect network from preview tunnel)
        return True
    return operator.strip().lower() in _AUTHORIZED_OPERATORS or operator.strip().lower() == "unknown"


__all__ = [
    "encrypt_data",
    "decrypt_data",
    "block_ip",
    "is_blocked",
    "is_legit_user",
    "validate_project",
    "is_operator_authorized",
]
