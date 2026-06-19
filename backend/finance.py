"""cliclook V2 — finance helpers.

Implements:
  * 11-part revenue split (ClickLook V3.x model)
  * Feature gating (1 year app life + 1 month per-user trial)
  * Country list (African focus, RDC first)

Crispin Cibangu — © 2026
"""
from __future__ import annotations

from datetime import datetime, timezone, timedelta
from typing import Dict, List, Tuple


# ---------------------------------------------------------------------------
# 11-PART REVENUE SPLIT
# Every USD that flows in (donation, credit purchase, etc.) is allocated to
# eleven buckets that fund the entire economy. Percentages must sum to 1.0.
# ---------------------------------------------------------------------------
REVENUE_SPLIT_11: Dict[str, float] = {
    "creator":          0.35,  # idea owner
    "platform":         0.20,  # cliclook operating margin
    "telecom":          0.10,  # telco partners (data carriers)
    "government":       0.10,  # taxes / government partnerships
    "maintenance":      0.07,  # infra auto-pay (storage, bandwidth)
    "developer":        0.03,  # core dev team (Crispin & co)
    "community_pool":   0.05,  # ecosystem grants / scholarships
    "investor_pool":    0.04,  # reserved for backers ROI
    "ambassador":       0.02,  # referral champions
    "ai_moderation":    0.02,  # AI processing costs (Claude etc.)
    "reserve":          0.02,  # legal & rainy-day fund
}


def split_amount(amount_usd: float) -> Dict[str, float]:
    """Split a USD amount across the eleven buckets. Rounded to cents."""
    return {key: round(amount_usd * pct, 4) for key, pct in REVENUE_SPLIT_11.items()}


def validate_split() -> bool:
    return abs(sum(REVENUE_SPLIT_11.values()) - 1.0) < 1e-6


assert validate_split(), "Revenue split must sum to 100%"


# ---------------------------------------------------------------------------
# FEATURE GATING — premium becomes active 6 months after app launch.
# Each user gets a 1-month free trial after signup. Restrictions only apply
# to a small set of CRITICAL features (live, conference, video uploads).
# ---------------------------------------------------------------------------
APP_LAUNCH_DATE = datetime(2026, 6, 1, tzinfo=timezone.utc)
PREMIUM_ACTIVATION_DELAY_DAYS = 180          # 6 months after launch
USER_FREE_TRIAL_DAYS = 30                    # 1 month per user

CRITICAL_PREMIUM_FEATURES = {
    "live_streaming",
    "video_conference",
    "video_comment_long",   # > 30s
    "unlimited_uploads",
}


def is_premium_period_active(now: datetime | None = None) -> bool:
    now = now or datetime.now(timezone.utc)
    return now >= APP_LAUNCH_DATE + timedelta(days=PREMIUM_ACTIVATION_DELAY_DAYS)


def user_is_in_free_trial(user_created_at: datetime | None, now: datetime | None = None) -> bool:
    if not user_created_at:
        return True
    if user_created_at.tzinfo is None:
        user_created_at = user_created_at.replace(tzinfo=timezone.utc)
    now = now or datetime.now(timezone.utc)
    return now <= user_created_at + timedelta(days=USER_FREE_TRIAL_DAYS)


def feature_locked(feature: str, user: dict, now: datetime | None = None) -> Tuple[bool, str]:
    """Returns (is_locked, reason). True = blocked from using feature."""
    if feature not in CRITICAL_PREMIUM_FEATURES:
        return False, ""
    if not is_premium_period_active(now):
        return False, "Période de pré-lancement — toutes fonctionnalités gratuites."
    if user_is_in_free_trial(user.get("created_at"), now):
        return False, "Période d'essai gratuit de 30 jours active."
    balance = int(user.get("credit_balance", 0))
    if balance > 0:
        return False, "Crédits disponibles, fonctionnalité accessible."
    return True, "Fonctionnalité premium — recharge tes crédits pour continuer."


# ---------------------------------------------------------------------------
# COUNTRIES — African focus, RDC pinned first.
# ---------------------------------------------------------------------------
COUNTRIES: List[Dict[str, str]] = [
    {"code": "CD", "name_fr": "Rép. Démocratique du Congo", "name_en": "DR Congo", "flag": "🇨🇩", "phone": "+243"},
    {"code": "CG", "name_fr": "Congo-Brazzaville",          "name_en": "Congo (Brazzaville)",  "flag": "🇨🇬", "phone": "+242"},
    {"code": "CM", "name_fr": "Cameroun",                   "name_en": "Cameroon",            "flag": "🇨🇲", "phone": "+237"},
    {"code": "SN", "name_fr": "Sénégal",                    "name_en": "Senegal",             "flag": "🇸🇳", "phone": "+221"},
    {"code": "CI", "name_fr": "Côte d'Ivoire",              "name_en": "Ivory Coast",         "flag": "🇨🇮", "phone": "+225"},
    {"code": "BJ", "name_fr": "Bénin",                      "name_en": "Benin",               "flag": "🇧🇯", "phone": "+229"},
    {"code": "BF", "name_fr": "Burkina Faso",               "name_en": "Burkina Faso",        "flag": "🇧🇫", "phone": "+226"},
    {"code": "ML", "name_fr": "Mali",                       "name_en": "Mali",                "flag": "🇲🇱", "phone": "+223"},
    {"code": "TG", "name_fr": "Togo",                       "name_en": "Togo",                "flag": "🇹🇬", "phone": "+228"},
    {"code": "NG", "name_fr": "Nigéria",                    "name_en": "Nigeria",             "flag": "🇳🇬", "phone": "+234"},
    {"code": "GH", "name_fr": "Ghana",                      "name_en": "Ghana",               "flag": "🇬🇭", "phone": "+233"},
    {"code": "KE", "name_fr": "Kenya",                      "name_en": "Kenya",               "flag": "🇰🇪", "phone": "+254"},
    {"code": "RW", "name_fr": "Rwanda",                     "name_en": "Rwanda",              "flag": "🇷🇼", "phone": "+250"},
    {"code": "UG", "name_fr": "Ouganda",                    "name_en": "Uganda",              "flag": "🇺🇬", "phone": "+256"},
    {"code": "TZ", "name_fr": "Tanzanie",                   "name_en": "Tanzania",            "flag": "🇹🇿", "phone": "+255"},
    {"code": "BI", "name_fr": "Burundi",                    "name_en": "Burundi",             "flag": "🇧🇮", "phone": "+257"},
    {"code": "ET", "name_fr": "Éthiopie",                   "name_en": "Ethiopia",            "flag": "🇪🇹", "phone": "+251"},
    {"code": "ZA", "name_fr": "Afrique du Sud",             "name_en": "South Africa",        "flag": "🇿🇦", "phone": "+27"},
    {"code": "AO", "name_fr": "Angola",                     "name_en": "Angola",              "flag": "🇦🇴", "phone": "+244"},
    {"code": "MA", "name_fr": "Maroc",                      "name_en": "Morocco",             "flag": "🇲🇦", "phone": "+212"},
    {"code": "EG", "name_fr": "Égypte",                     "name_en": "Egypt",               "flag": "🇪🇬", "phone": "+20"},
    {"code": "DZ", "name_fr": "Algérie",                    "name_en": "Algeria",             "flag": "🇩🇿", "phone": "+213"},
    {"code": "TN", "name_fr": "Tunisie",                    "name_en": "Tunisia",             "flag": "🇹🇳", "phone": "+216"},
    {"code": "TD", "name_fr": "Tchad",                      "name_en": "Chad",                "flag": "🇹🇩", "phone": "+235"},
    {"code": "GA", "name_fr": "Gabon",                      "name_en": "Gabon",               "flag": "🇬🇦", "phone": "+241"},
    # Diaspora
    {"code": "FR", "name_fr": "France",                     "name_en": "France",              "flag": "🇫🇷", "phone": "+33"},
    {"code": "BE", "name_fr": "Belgique",                   "name_en": "Belgium",             "flag": "🇧🇪", "phone": "+32"},
    {"code": "CA", "name_fr": "Canada",                     "name_en": "Canada",              "flag": "🇨🇦", "phone": "+1"},
    {"code": "US", "name_fr": "États-Unis",                 "name_en": "United States",       "flag": "🇺🇸", "phone": "+1"},
    {"code": "GB", "name_fr": "Royaume-Uni",                "name_en": "United Kingdom",      "flag": "🇬🇧", "phone": "+44"},
]


def country_by_code(code: str) -> Dict | None:
    for c in COUNTRIES:
        if c["code"].lower() == (code or "").lower():
            return c
    return None


__all__ = [
    "REVENUE_SPLIT_11",
    "split_amount",
    "validate_split",
    "APP_LAUNCH_DATE",
    "USER_FREE_TRIAL_DAYS",
    "CRITICAL_PREMIUM_FEATURES",
    "is_premium_period_active",
    "user_is_in_free_trial",
    "feature_locked",
    "COUNTRIES",
    "country_by_code",
]
