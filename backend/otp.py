"""cliclook — Email OTP helpers.

In production this would send via SMTP / SendGrid. For the preview / MVP we
print the code to backend logs so Crispin can verify the flow. The code is
hashed in DB (never stored in plain text) and expires in 10 minutes.
"""
from __future__ import annotations

import hashlib
import logging
import secrets
import smtplib
import ssl
import os
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
from typing import Optional

log = logging.getLogger("cliclook.otp")


OTP_TTL_MINUTES = 10
OTP_LENGTH = 6


def generate_code() -> str:
    """Return a 6-digit numeric code (RFC-style OTP)."""
    return "".join(secrets.choice("0123456789") for _ in range(OTP_LENGTH))


def hash_code(code: str, salt: str) -> str:
    """SHA-256 hash of (code+salt). Never store the code in plain text."""
    return hashlib.sha256(f"{code}::{salt}".encode("utf-8")).hexdigest()


def make_otp_record(email: str) -> tuple[str, dict]:
    """Returns (plain_code, db_record). Caller MUST upsert the record then
    send `plain_code` over email and never persist it elsewhere."""
    code = generate_code()
    salt = secrets.token_hex(8)
    now = datetime.now(timezone.utc)
    record = {
        "email": email.lower().strip(),
        "salt": salt,
        "code_hash": hash_code(code, salt),
        "expires_at": now + timedelta(minutes=OTP_TTL_MINUTES),
        "created_at": now,
        "attempts": 0,
        "consumed": False,
    }
    return code, record


def verify_code(record: dict, submitted: str) -> tuple[bool, str]:
    if not record:
        return False, "Code introuvable. Demande un nouveau code."
    if record.get("consumed"):
        return False, "Ce code a déjà été utilisé."
    exp = record.get("expires_at")
    if isinstance(exp, str):
        exp = datetime.fromisoformat(exp)
    if exp and exp.tzinfo is None:
        exp = exp.replace(tzinfo=timezone.utc)
    if exp and exp < datetime.now(timezone.utc):
        return False, "Code expiré. Demande un nouveau code."
    if record.get("attempts", 0) >= 5:
        return False, "Trop de tentatives. Demande un nouveau code."
    expected = record.get("code_hash", "")
    if hash_code(submitted.strip(), record.get("salt", "")) != expected:
        return False, "Code incorrect."
    return True, "ok"


def deliver_code(email: str, code: str, *, lang: str = "fr") -> None:
    """Send the code by email. Tries SMTP if SMTP_HOST/USER/PASS are set in
    env; otherwise logs the code so Crispin can read it from the backend
    log during the preview phase."""
    subject = "cliclook — Code de vérification" if lang == "fr" else "cliclook verification code"
    body = (
        f"Bonjour,\n\n"
        f"Votre code de vérification cliclook est : {code}\n\n"
        f"Ce code expire dans {OTP_TTL_MINUTES} minutes.\n"
        f"Ne le partagez jamais — l'équipe cliclook ne le demandera jamais.\n\n"
        f"— L'équipe cliclook"
    )
    host = os.environ.get("SMTP_HOST")
    user = os.environ.get("SMTP_USER")
    pwd = os.environ.get("SMTP_PASSWORD")
    sender = os.environ.get("SMTP_FROM", "no-reply@cliclook.app")

    if host and user and pwd:
        try:
            msg = EmailMessage()
            msg["Subject"] = subject
            msg["From"] = sender
            msg["To"] = email
            msg.set_content(body)
            ctx = ssl.create_default_context()
            with smtplib.SMTP_SSL(host, int(os.environ.get("SMTP_PORT", "465")), context=ctx) as s:
                s.login(user, pwd)
                s.send_message(msg)
            log.info(f"OTP delivered via SMTP to {email}")
            return
        except Exception as e:
            log.warning(f"SMTP delivery failed for {email}: {e} — falling back to log channel")

    # Preview fallback: log the code so the developer can read it from
    # /var/log/supervisor/backend.err.log and complete the verification flow.
    log.info(
        f"📧 [OTP-PREVIEW] email={email} code={code} (valid {OTP_TTL_MINUTES}m). "
        f"Configure SMTP_HOST/SMTP_USER/SMTP_PASSWORD to send via email."
    )


__all__ = [
    "OTP_TTL_MINUTES",
    "generate_code",
    "hash_code",
    "make_otp_record",
    "verify_code",
    "deliver_code",
]
