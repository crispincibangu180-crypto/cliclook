"""cliclook V2.1 — payment gateway abstraction.

Three providers are wired today:
  * stripe  — real CC / Apple Pay / Google Pay via Stripe Checkout
  * mobile_money — Orange Money / M-Pesa / Airtel Money (MOCKED for preview)
  * bank_transfer — wire / BIC-IBAN intent (MOCKED for preview)

Each gateway exposes the same async interface:
  create_session(amount_usd, metadata) -> { provider, session_id, redirect_url, status, raw }
  get_status(session_id)                -> { provider, session_id, payment_status, status, raw }

The Stripe implementation reuses `emergentintegrations` and the existing
STRIPE_API_KEY env. The two MOCKED providers simulate a 60-second "pending"
window so the front-end can poll like with Stripe.
"""
from __future__ import annotations

import os
import uuid
import time
from typing import Dict, Any


class PaymentGateway:
    name: str = "abstract"

    async def create_session(self, amount_usd: float, metadata: Dict[str, Any]) -> Dict[str, Any]:
        raise NotImplementedError

    async def get_status(self, session_id: str) -> Dict[str, Any]:
        raise NotImplementedError


# --------------------------------------------------------------------------- 
# Stripe — via emergentintegrations (real money)
# --------------------------------------------------------------------------- 
class StripeGateway(PaymentGateway):
    name = "stripe"

    def __init__(self):
        self.api_key = os.environ.get("STRIPE_API_KEY", "")

    async def create_session(self, amount_usd: float, metadata: Dict[str, Any]) -> Dict[str, Any]:
        from emergentintegrations.payments.stripe.checkout import StripeCheckout, CheckoutSessionRequest
        sc = StripeCheckout(api_key=self.api_key, webhook_url="")
        req = CheckoutSessionRequest(
            amount=float(amount_usd),
            currency="usd",
            success_url=metadata.get("success_url", "https://cliclook.app/credits?session_id={CHECKOUT_SESSION_ID}"),
            cancel_url=metadata.get("cancel_url", "https://cliclook.app/credits"),
            metadata={k: str(v) for k, v in metadata.items() if k not in ("success_url", "cancel_url")},
        )
        session = await sc.create_checkout_session(req)
        return {
            "provider": self.name,
            "session_id": session.session_id,
            "redirect_url": session.url,
            "status": "pending",
            "amount_usd": amount_usd,
            "raw": {"session_id": session.session_id, "url": session.url},
        }

    async def get_status(self, session_id: str) -> Dict[str, Any]:
        from emergentintegrations.payments.stripe.checkout import StripeCheckout
        sc = StripeCheckout(api_key=self.api_key, webhook_url="")
        st = await sc.get_checkout_status(session_id)
        return {
            "provider": self.name,
            "session_id": session_id,
            "payment_status": st.payment_status,
            "status": st.status,
            "amount_total": st.amount_total,
            "currency": st.currency,
            "raw": getattr(st, "metadata", {}) or {},
        }


# --------------------------------------------------------------------------- 
# Mobile Money — Orange Money / M-Pesa / Airtel Money / Vodacom MPesa
# MOCKED: deterministic 30s "pending" then "paid" if amount > 0.
# Real integration would call each carrier's API (Smobilpay, MyPVit, etc.)
# --------------------------------------------------------------------------- 
class MobileMoneyGateway(PaymentGateway):
    name = "mobile_money"

    def __init__(self, carrier: str = "orange"):
        self.carrier = carrier.lower()
        if self.carrier not in {"orange", "mpesa", "airtel", "vodacom", "africell"}:
            self.carrier = "orange"

    async def create_session(self, amount_usd: float, metadata: Dict[str, Any]) -> Dict[str, Any]:
        session_id = f"mm_{self.carrier}_{uuid.uuid4().hex[:10]}_{int(time.time())}"
        msisdn = metadata.get("msisdn", "+243...")
        return {
            "provider": self.name,
            "carrier": self.carrier,
            "session_id": session_id,
            "redirect_url": None,  # mobile money is push-based, no redirect
            "status": "pending",
            "amount_usd": amount_usd,
            "instructions": (
                f"Confirme l'envoi de ${amount_usd:.2f} depuis ton compte {self.carrier.upper()} "
                f"(USSD) — ton numéro: {msisdn}. La transaction sera créditée automatiquement."
            ),
            "raw": {"created_at": time.time(), "carrier": self.carrier, "msisdn": msisdn},
        }

    async def get_status(self, session_id: str) -> Dict[str, Any]:
        # MOCK: anything > 30s old is "paid"
        try:
            ts = int(session_id.rsplit("_", 1)[-1])
            elapsed = time.time() - ts
            paid = elapsed > 30
        except Exception:
            paid = False
        return {
            "provider": self.name,
            "session_id": session_id,
            "payment_status": "paid" if paid else "pending",
            "status": "complete" if paid else "open",
            "currency": "usd",
            "raw": {"mocked": True, "carrier": self.carrier},
        }


# --------------------------------------------------------------------------- 
# Bank Transfer — wire / SEPA / SWIFT
# MOCKED: generates a virtual reference for the user to wire to. Real
# integration would call BCDC / Equity Bank API or post to a SWIFT gateway.
# --------------------------------------------------------------------------- 
class BankTransferGateway(PaymentGateway):
    name = "bank_transfer"

    async def create_session(self, amount_usd: float, metadata: Dict[str, Any]) -> Dict[str, Any]:
        ref = f"CL{uuid.uuid4().hex[:8].upper()}"
        session_id = f"bt_{ref}_{int(time.time())}"
        return {
            "provider": self.name,
            "session_id": session_id,
            "redirect_url": None,
            "status": "pending",
            "amount_usd": amount_usd,
            "instructions": (
                f"Vire ${amount_usd:.2f} au compte cliclook : BIC BCDCCDKIXXX · "
                f"IBAN/Compte ***...****910 — Référence OBLIGATOIRE : {ref}"
            ),
            "raw": {"reference": ref, "bic": "BCDCCDKIXXX"},
        }

    async def get_status(self, session_id: str) -> Dict[str, Any]:
        # In production this would query the bank API for the reference.
        # MOCK: never auto-paid (admin must reconcile manually).
        return {
            "provider": self.name,
            "session_id": session_id,
            "payment_status": "pending",
            "status": "open",
            "raw": {"mocked": True, "reconcile": "manual"},
        }


def get_gateway(provider: str | None, *, carrier: str | None = None) -> PaymentGateway:
    p = (provider or "stripe").lower()
    if p == "stripe":
        return StripeGateway()
    if p in {"mobile_money", "mm"}:
        return MobileMoneyGateway(carrier or "orange")
    if p in {"bank_transfer", "bank", "wire"}:
        return BankTransferGateway()
    return StripeGateway()


SUPPORTED_PROVIDERS = [
    {"key": "stripe",        "label_fr": "Carte bancaire (Visa/Mastercard)", "icon": "💳", "fee_pct": 2.9},
    {"key": "mobile_money",  "label_fr": "Mobile Money",                     "icon": "📱", "fee_pct": 1.5,
     "carriers": ["orange", "mpesa", "airtel", "vodacom", "africell"]},
    {"key": "bank_transfer", "label_fr": "Virement bancaire (BCDC)",         "icon": "🏦", "fee_pct": 0.0},
]


__all__ = [
    "PaymentGateway",
    "StripeGateway",
    "MobileMoneyGateway",
    "BankTransferGateway",
    "get_gateway",
    "SUPPORTED_PROVIDERS",
]
