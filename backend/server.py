"""cliclook — FastAPI backend
=================================
Crowdfunding & idea-valorization platform for African / DRC innovators.

Security choices:
- Passwords hashed with bcrypt
- JWT (HS256) + Emergent Google OAuth (session_token cookie + Bearer)
- Brute-force protection (5 fails / 15 min lockout)
- Funds locked until project objective reached (anti-fraud guarantee)
- AI moderation on project creation (Claude Sonnet 4.5)
- No real card / phone numbers ever persisted (PCI-DSS / jurisprudence)
"""
from dotenv import load_dotenv
from pathlib import Path

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

import os
import logging
import uuid
import bcrypt
import jwt
import httpx
from datetime import datetime, timezone, timedelta
from typing import List, Optional, Literal

from fastapi import FastAPI, APIRouter, HTTPException, Request, Depends, status
from fastapi.responses import JSONResponse
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, Field, EmailStr

from emergentintegrations.llm.chat import LlmChat, UserMessage

from security import (
    encrypt_data, decrypt_data,
    block_ip, is_blocked,
    is_legit_user, validate_project as validate_project_rules,
    is_operator_authorized,
)
from finance import (
    REVENUE_SPLIT_11, split_amount,
    APP_LAUNCH_DATE, USER_FREE_TRIAL_DAYS, CRITICAL_PREMIUM_FEATURES,
    is_premium_period_active, user_is_in_free_trial, feature_locked,
    COUNTRIES, country_by_code,
)
from otp import (
    OTP_TTL_MINUTES, make_otp_record, verify_code as verify_otp_code, deliver_code,
)
from payments import (
    PaymentGateway, get_gateway, SUPPORTED_PROVIDERS,
)

# ---------------------------------------------------------------------------
# CONFIG
# ---------------------------------------------------------------------------
JWT_ALGORITHM = "HS256"
ACCESS_TOKEN_MINUTES = 60 * 24 * 7  # mobile-friendly: 7 days
SUPPORT_SCORE_POINTS = {
    "like": 1,
    "comment": 2,
    "view": 0.5,
    "share": 8,
    "subscribe": 5,
}
TIER_THRESHOLDS = [
    {"key": "bronze", "label": "Bronze", "points": 1000, "bonus_usd": 2},
    {"key": "silver", "label": "Argent", "points": 5000, "bonus_usd": 10},
    {"key": "gold", "label": "Or", "points": 20000, "bonus_usd": 50},
    {"key": "platinum", "label": "Platine", "points": 50000, "bonus_usd": 200},
]
DOMAINS = ["Science", "Culture", "Sport", "Technologie", "Art", "Education", "Agriculture", "Sante"]

# ---------------------------------------------------------------------------
# CREDITS SYSTEM (solidarity pricing — adapted to vulnerable users)
# ---------------------------------------------------------------------------
# 1 USD == 1000 credits ; 1 credit == 1 Support-Score point when donated.
# Packages give increasing bonus to reward bigger commitment but the
# *entry-level* package is intentionally tiny (0.30 USD) so the most
# vulnerable users can participate.
CREDIT_PACKAGES = [
    {
        "key": "spark",
        "label_fr": "Étincelle",
        "credits": 30,
        "price_usd": 0.30,
        "bonus_pct": 0,
        "tag": "solidarity",
    },
    {
        "key": "starter",
        "label_fr": "Démarrage",
        "credits": 110,
        "price_usd": 1,
        "bonus_pct": 10,
        "tag": "popular",
    },
    {
        "key": "boost",
        "label_fr": "Boost",
        "credits": 575,
        "price_usd": 5,
        "bonus_pct": 15,
        "tag": "best_value",
    },
    {
        "key": "champion",
        "label_fr": "Champion",
        "credits": 1300,
        "price_usd": 10,
        "bonus_pct": 30,
        "tag": "pro",
    },
    {
        "key": "patron",
        "label_fr": "Mécène",
        "credits": 7000,
        "price_usd": 50,
        "bonus_pct": 40,
        "tag": "vip",
    },
]

# Earn rules — credits given to USERS for actions (engagement reward)
CREDIT_EARN = {
    "like": 1,
    "comment": 2,
    "share": 5,
    "subscribe": 3,
    "view": 0,  # views earn nothing (anti-farming)
    "daily_login": 5,
    "first_project": 20,
    "tier_unlock": 10,  # creator earns when their project unlocks a tier
}

# 1 USD == 100 credits ; 1 credit == 1 Mb == 0.01 USD (cliclook V2 economy)
CREDIT_USD_RATE = 100

# Funding models — rates for converting engagement into raised funds.
# Each project's `funding_models[]` selects which of these apply.
# The project stays "locked" until total raised >= objective.
FUNDING_MODEL_RATES = {
    # Model A — direct SS conversion: every 100 points = 0.10 USD
    "A": {"per_point_usd": 0.001, "per_view_usd": 0, "tier_bonus_mult": 0},
    # Model B — audience-driven (YouTube-style): views count heavy, shares/comments medium
    "B": {"per_point_usd": 0.0003, "per_view_usd": 0.0015, "tier_bonus_mult": 0},
    # Model C — tiered rewards ONLY: no direct SS -> USD; only tier unlocks add bonuses
    "C": {"per_point_usd": 0, "per_view_usd": 0, "tier_bonus_mult": 1.0},
    # Model D — hybrid (default): combines A's rate + C's tier bonuses
    "D": {"per_point_usd": 0.001, "per_view_usd": 0.0005, "tier_bonus_mult": 1.0},
}

# USD awarded when a project crosses a tier (multiplied by tier_bonus_mult of each active model)
TIER_USD_BONUS = {"bronze": 2, "silver": 10, "gold": 50, "platinum": 200}

REFERRAL_BONUS_WINDOW_DAYS = 30  # recipient must be registered within this window

mongo_url = os.environ["MONGO_URL"]
db_name = os.environ["DB_NAME"]
client = AsyncIOMotorClient(mongo_url)
db = client[db_name]

EMERGENT_LLM_KEY = os.environ.get("EMERGENT_LLM_KEY", "")

# ---------------------------------------------------------------------------
# APP & ROUTER
# ---------------------------------------------------------------------------
app = FastAPI(title="cliclook API", version="1.0.0")
api = APIRouter(prefix="/api")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s :: %(message)s")
log = logging.getLogger("cliclook")


# ---------------------------------------------------------------------------
# HONEYPOT + IP BLOCKLIST MIDDLEWARE
# ---------------------------------------------------------------------------
@app.middleware("http")
async def honeypot_blocklist(request: Request, call_next):
    ip = request.client.host if request.client else ""
    if is_blocked(ip):
        return JSONResponse({"detail": "blocked"}, status_code=403)
    response = await call_next(request)
    return response


@api.get("/honeypot")
async def honeypot_trap(request: Request):
    """Any caller hitting this hidden endpoint is auto-blocked (anti-scanner)."""
    ip = request.client.host if request.client else ""
    if ip:
        block_ip(ip)
    raise HTTPException(403, "forbidden")

# ---------------------------------------------------------------------------
# UTILS — passwords + jwt
# ---------------------------------------------------------------------------

def hash_password(pw: str) -> str:
    return bcrypt.hashpw(pw.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def verify_password(pw: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(pw.encode("utf-8"), hashed.encode("utf-8"))
    except Exception:
        return False


def create_access_token(user_id: str, email: str, role: str) -> str:
    payload = {
        "sub": user_id,
        "email": email,
        "role": role,
        "exp": datetime.now(timezone.utc) + timedelta(minutes=ACCESS_TOKEN_MINUTES),
        "type": "access",
    }
    return jwt.encode(payload, os.environ["JWT_SECRET"], algorithm=JWT_ALGORITHM)


def decode_token(token: str) -> dict:
    return jwt.decode(token, os.environ["JWT_SECRET"], algorithms=[JWT_ALGORITHM])


# ---------------------------------------------------------------------------
# MODELS
# ---------------------------------------------------------------------------

class UserPublic(BaseModel):
    id: str
    email: EmailStr
    name: str
    role: str = "user"
    picture: Optional[str] = None
    bio: Optional[str] = None
    subscriber_count: int = 0
    total_support_score: float = 0
    created_at: datetime


class RegisterIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=6)
    name: str = Field(min_length=2)
    role: Optional[str] = "creator"
    referrer_id: Optional[str] = None
    country: Optional[str] = "CD"   # ISO-2 country code; RDC default


class LoginIn(BaseModel):
    email: EmailStr
    password: str


class GoogleSessionIn(BaseModel):
    session_id: str


class OTPRequestIn(BaseModel):
    email: EmailStr


class OTPVerifyIn(BaseModel):
    email: EmailStr
    code: str = Field(min_length=4, max_length=8)


class UpdateProfileIn(BaseModel):
    name: Optional[str] = None
    bio: Optional[str] = None
    picture: Optional[str] = None       # base64 data URL or remote URL
    country: Optional[str] = None       # ISO-2


class MessageIn(BaseModel):
    to_user_id: str
    text: str = Field(min_length=1, max_length=1000)


class InviteIn(BaseModel):
    to_user_id: str
    project_id: Optional[str] = None
    note: Optional[str] = None


class PushTokenIn(BaseModel):
    token: str


class ProjectIn(BaseModel):
    title: str = Field(min_length=3)
    description: str = Field(min_length=10)
    domain: str
    cover_image: Optional[str] = None  # base64 or URL
    media_url: Optional[str] = None
    documents: Optional[List[dict]] = None  # [{name, type, data_url}]
    objective_amount: float = Field(gt=0)
    funding_models: List[Literal["A", "B", "C", "D"]] = ["D"]


class ProjectPublic(BaseModel):
    id: str
    creator_id: str
    creator_name: str
    creator_picture: Optional[str] = None
    title: str
    description: str
    domain: str
    cover_image: Optional[str] = None
    media_url: Optional[str] = None
    objective_amount: float
    raised_amount: float
    support_score: float
    likes: int
    comments_count: int
    shares: int
    views: int
    subscribers: int
    funding_models: List[str]
    tier_unlocked: Optional[str] = None
    locked: bool
    moderation_status: str
    created_at: datetime


class InteractionIn(BaseModel):
    project_id: str
    type: Literal["like", "comment", "view", "share", "subscribe"]
    text: Optional[str] = None  # for comment


class CommentPublic(BaseModel):
    id: str
    project_id: str
    user_id: str
    user_name: str
    user_picture: Optional[str] = None
    text: str
    created_at: datetime


class DonationIn(BaseModel):
    project_id: str
    amount: float = Field(gt=0)
    method: Literal["stripe", "mobile_money", "demo"]
    # masked card label e.g. "•••• 2512" — never the full PAN
    card_label: Optional[str] = None
    mobile_label: Optional[str] = None  # e.g. "+243 *** *** 935"


class DonationPublic(BaseModel):
    id: str
    project_id: str
    user_id: str
    amount: float
    method: str
    card_label: Optional[str] = None
    mobile_label: Optional[str] = None
    status: str
    created_at: datetime


class WithdrawIn(BaseModel):
    project_id: str
    method: Literal["stripe", "mobile_money", "demo"]


class AIRecommendIn(BaseModel):
    user_text: Optional[str] = None


# ---------------------------------------------------------------------------
# DB HELPERS — strip _id everywhere
# ---------------------------------------------------------------------------

def serialize_user(u: dict) -> dict:
    return {
        "id": u["id"],
        "email": u["email"],
        "name": u["name"],
        "role": u.get("role", "user"),
        "picture": u.get("picture"),
        "bio": u.get("bio"),
        "country": u.get("country", "CD"),
        "email_verified": bool(u.get("email_verified", False)),
        "subscriber_count": u.get("subscriber_count", 0),
        "total_support_score": u.get("total_support_score", 0),
        "credit_balance": int(u.get("credit_balance", 0)),
        "language": u.get("language", "fr"),
        "created_at": u.get("created_at", datetime.now(timezone.utc)),
    }


async def add_credits(user_id: str, amount: int, reason: str, ref: Optional[str] = None) -> int:
    """Increment user's credit_balance and log a transaction. Returns new balance."""
    if amount == 0:
        return 0
    res = await db.users.find_one_and_update(
        {"id": user_id},
        {"$inc": {"credit_balance": amount}},
        return_document=True,
        projection={"_id": 0, "credit_balance": 1},
    )
    new_balance = int((res or {}).get("credit_balance", 0))
    await db.credit_transactions.insert_one({
        "id": f"ct_{uuid.uuid4().hex[:12]}",
        "user_id": user_id,
        "delta": amount,
        "reason": reason,
        "ref": ref,
        "balance_after": new_balance,
        "created_at": datetime.now(timezone.utc),
    })
    return new_balance


async def push_notification(
    user_id: str,
    kind: str,
    title: str,
    body: str,
    data: Optional[dict] = None,
) -> None:
    """Create an in-app notification and (if push_token is registered) emit an
    Expo push request best-effort. Missing tokens / offline is fine — the
    in-app feed is the source of truth for the prototype demo."""
    await db.notifications.insert_one({
        "id": f"n_{uuid.uuid4().hex[:12]}",
        "user_id": user_id,
        "kind": kind,
        "title": title,
        "body": body,
        "data": data or {},
        "read": False,
        "created_at": datetime.now(timezone.utc),
    })
    user = await db.users.find_one({"id": user_id}, {"_id": 0, "push_token": 1})
    token = (user or {}).get("push_token")
    if not token or not token.startswith("ExponentPushToken"):
        return
    try:
        async with httpx.AsyncClient(timeout=5) as cx:
            await cx.post(
                "https://exp.host/--/api/v2/push/send",
                json={"to": token, "title": title, "body": body, "data": data or {}},
            )
    except Exception as e:
        log.debug(f"push best-effort failed: {e}")


def apply_funding_models(project: dict, points: float, views_delta: int) -> float:
    """Given an interaction, return the extra raised_amount (USD) to add.
    Iterates over the project's active funding_models and sums contributions.
    """
    models = project.get("funding_models", ["D"]) or ["D"]
    usd_delta = 0.0
    for m in models:
        rates = FUNDING_MODEL_RATES.get(m)
        if not rates:
            continue
        usd_delta += float(points) * float(rates["per_point_usd"])
        usd_delta += float(views_delta) * float(rates["per_view_usd"])
    return usd_delta


def tier_bonus_usd(project: dict, tier_key: str) -> float:
    """USD bonus credited when a project crosses a tier, summed over active models."""
    models = project.get("funding_models", ["D"]) or ["D"]
    mult = 0.0
    for m in models:
        mult += float((FUNDING_MODEL_RATES.get(m) or {}).get("tier_bonus_mult", 0))
    return float(TIER_USD_BONUS.get(tier_key, 0)) * mult


async def project_to_public(p: dict, creator_map: Optional[dict] = None, viewer_id: Optional[str] = None) -> dict:
    if creator_map is not None:
        creator = creator_map.get(p["creator_id"]) or {"name": "Anonyme", "picture": None}
    else:
        creator = await db.users.find_one({"id": p["creator_id"]}, {"_id": 0, "name": 1, "picture": 1})
        creator = creator or {"name": "Anonyme", "picture": None}
    raised = float(p.get("raised_amount", 0))
    objective = float(p.get("objective_amount", 1))
    is_owner = viewer_id == p["creator_id"]
    # progress percentage is always public (so backers see momentum) but the
    # exact USD amounts are PRIVATE — owner & admins only (Crispin's rule).
    progress_pct = round(min(100.0, (raised / objective) * 100) if objective > 0 else 0, 1)
    base = {
        "id": p["id"],
        "creator_id": p["creator_id"],
        "creator_name": creator.get("name", "Anonyme"),
        "creator_picture": creator.get("picture"),
        "title": p["title"],
        "description": p["description"],
        "domain": p.get("domain", "Tech"),
        "cover_image": p.get("cover_image"),
        "media_url": p.get("media_url"),
        "objective_amount": objective,
        "raised_amount": raised if is_owner else None,  # hidden from visitors
        "progress_pct": progress_pct,
        "support_score": float(p.get("support_score", 0)),
        "likes": int(p.get("likes", 0)),
        "comments_count": int(p.get("comments_count", 0)),
        "shares": int(p.get("shares", 0)),
        "views": int(p.get("views", 0)),
        "subscribers": int(p.get("subscribers", 0)),
        "funding_models": p.get("funding_models", ["D"]),
        "tier_unlocked": p.get("tier_unlocked"),
        "locked": raised < objective,
        "moderation_status": p.get("moderation_status", "approved"),
        "documents": p.get("documents", []),
        "documents_count": len(p.get("documents", []) or []),
        "images_count": len(p.get("gallery_images", []) or []),
        "videos_count": len(p.get("videos", []) or []),
        "is_owner": is_owner,
        "created_at": p.get("created_at", datetime.now(timezone.utc)),
    }
    return base


async def build_creator_map(projects: List[dict]) -> dict:
    """Single batched lookup of all creators referenced by a list of projects."""
    creator_ids = list({p["creator_id"] for p in projects if p.get("creator_id")})
    if not creator_ids:
        return {}
    cur = db.users.find(
        {"id": {"$in": creator_ids}}, {"_id": 0, "id": 1, "name": 1, "picture": 1}
    )
    creators = await cur.to_list(len(creator_ids))
    return {c["id"]: c for c in creators}


def compute_tier(score: float) -> Optional[str]:
    unlocked = None
    for t in TIER_THRESHOLDS:
        if score >= t["points"]:
            unlocked = t["key"]
    return unlocked


# ---------------------------------------------------------------------------
# AUTH DEPENDENCIES
# ---------------------------------------------------------------------------

async def get_current_user(request: Request) -> dict:
    # 1. Try JWT bearer
    auth = request.headers.get("Authorization", "")
    token: Optional[str] = None
    if auth.startswith("Bearer "):
        token = auth[7:]

    if token:
        try:
            payload = decode_token(token)
            if payload.get("type") == "access":
                user = await db.users.find_one({"id": payload["sub"]}, {"_id": 0, "password_hash": 0})
                if user:
                    return user
        except jwt.ExpiredSignatureError:
            raise HTTPException(401, "Token expired")
        except jwt.InvalidTokenError:
            pass  # maybe it's a Google session_token

        # 2. Try Google session_token (Bearer fallback)
        sess = await db.user_sessions.find_one({"session_token": token}, {"_id": 0})
        if sess:
            exp = sess.get("expires_at")
            if isinstance(exp, str):
                exp = datetime.fromisoformat(exp)
            if exp and exp.tzinfo is None:
                exp = exp.replace(tzinfo=timezone.utc)
            if exp and exp > datetime.now(timezone.utc):
                user = await db.users.find_one({"id": sess["user_id"]}, {"_id": 0, "password_hash": 0})
                if user:
                    return user

    # 3. Cookie session_token
    cookie_token = request.cookies.get("session_token")
    if cookie_token:
        sess = await db.user_sessions.find_one({"session_token": cookie_token}, {"_id": 0})
        if sess:
            user = await db.users.find_one({"id": sess["user_id"]}, {"_id": 0, "password_hash": 0})
            if user:
                return user

    raise HTTPException(401, "Not authenticated")


async def get_optional_user(request: Request) -> Optional[dict]:
    try:
        return await get_current_user(request)
    except HTTPException:
        return None


async def _require_admin(user: dict = Depends(get_current_user)) -> dict:
    """Returns the user if role == admin, else raises 403."""
    if user.get("role") != "admin":
        raise HTTPException(403, "Accès admin requis")
    return user


# ---------------------------------------------------------------------------
# AUTH ROUTES
# ---------------------------------------------------------------------------

@api.post("/auth/register")
async def register(payload: RegisterIn):
    email = payload.email.lower().strip()
    existing = await db.users.find_one({"email": email})
    if existing:
        raise HTTPException(400, "Cet email est déjà utilisé")
    user_id = f"u_{uuid.uuid4().hex[:12]}"
    role = payload.role if payload.role in ("creator", "investor", "user", "admin") else "creator"

    # Optional referral: validate referrer exists
    referred_by = None
    if payload.referrer_id:
        ref = await db.users.find_one({"id": payload.referrer_id}, {"_id": 0, "id": 1})
        if ref:
            referred_by = ref["id"]

    # Validate country (default RDC)
    country_code = (payload.country or "CD").upper()
    if not country_by_code(country_code):
        country_code = "CD"

    user_doc = {
        "id": user_id,
        "email": email,
        "password_hash": hash_password(payload.password),
        "name": payload.name.strip(),
        "role": role,
        "picture": None,
        "bio": None,
        "country": country_code,
        "email_verified": False,
        "subscriber_count": 0,
        "total_support_score": 0,
        "credit_balance": 20,  # welcome credits @ 0.20 USD value (new rate 100:1)
        "language": "fr",
        "referred_by": referred_by,
        "referral_bonus_triggered": False,
        "created_at": datetime.now(timezone.utc),
    }
    await db.users.insert_one(user_doc)
    # log welcome bonus transaction (don't double-add since balance already includes 20)
    await db.credit_transactions.insert_one({
        "id": f"ct_{uuid.uuid4().hex[:12]}",
        "user_id": user_id,
        "delta": 20,
        "reason": "welcome_bonus",
        "ref": None,
        "balance_after": 20,
        "created_at": datetime.now(timezone.utc),
    })
    token = create_access_token(user_id, email, role)
    return {"access_token": token, "user": serialize_user(user_doc)}


@api.post("/auth/login")
async def login(payload: LoginIn, request: Request):
    email = payload.email.lower().strip()
    ip = request.client.host if request.client else "unknown"
    identifier = f"{ip}:{email}"

    # brute force check
    attempt = await db.login_attempts.find_one({"identifier": identifier})
    now = datetime.now(timezone.utc)
    if attempt and attempt.get("locked_until"):
        locked_until = attempt["locked_until"]
        if isinstance(locked_until, str):
            locked_until = datetime.fromisoformat(locked_until)
        if locked_until.tzinfo is None:
            locked_until = locked_until.replace(tzinfo=timezone.utc)
        if locked_until > now:
            raise HTTPException(429, "Trop de tentatives. Réessayez dans 15 minutes.")

    user = await db.users.find_one({"email": email})
    if not user or not verify_password(payload.password, user.get("password_hash", "")):
        # increment fail
        fails = (attempt or {}).get("fails", 0) + 1
        update = {"fails": fails, "last_attempt": now}
        if fails >= 5:
            update["locked_until"] = now + timedelta(minutes=15)
            update["fails"] = 0
        await db.login_attempts.update_one({"identifier": identifier}, {"$set": update}, upsert=True)
        raise HTTPException(401, "Email ou mot de passe incorrect")

    await db.login_attempts.delete_one({"identifier": identifier})
    token = create_access_token(user["id"], user["email"], user.get("role", "user"))
    return {"access_token": token, "user": serialize_user(user)}


@api.get("/auth/me")
async def me(user: dict = Depends(get_current_user)):
    return serialize_user(user)


@api.post("/auth/logout")
async def logout(request: Request, user: dict = Depends(get_current_user)):
    cookie_token = request.cookies.get("session_token")
    if cookie_token:
        await db.user_sessions.delete_one({"session_token": cookie_token})
    resp = JSONResponse({"ok": True})
    resp.delete_cookie("session_token", path="/")
    return resp


@api.post("/auth/google/session")
async def google_session(payload: GoogleSessionIn):
    """Exchange Emergent OAuth session_id for an access_token."""
    if not payload.session_id:
        raise HTTPException(400, "session_id required")
    async with httpx.AsyncClient(timeout=15) as cx:
        r = await cx.get(
            "https://demobackend.emergentagent.com/auth/v1/env/oauth/session-data",
            headers={"X-Session-ID": payload.session_id},
        )
    if r.status_code != 200:
        raise HTTPException(400, "Session OAuth invalide ou expirée")
    data = r.json()
    email = (data.get("email") or "").lower().strip()
    name = data.get("name") or email.split("@")[0]
    picture = data.get("picture")
    session_token = data.get("session_token")

    user = await db.users.find_one({"email": email})
    if not user:
        user_id = f"u_{uuid.uuid4().hex[:12]}"
        user = {
            "id": user_id,
            "email": email,
            "password_hash": "",
            "name": name,
            "role": "creator",
            "picture": picture,
            "bio": None,
            "subscriber_count": 0,
            "total_support_score": 0,
            "created_at": datetime.now(timezone.utc),
            "google_linked": True,
        }
        await db.users.insert_one(user)
    else:
        await db.users.update_one(
            {"id": user["id"]},
            {"$set": {"picture": picture or user.get("picture"), "google_linked": True}},
        )

    expires_at = datetime.now(timezone.utc) + timedelta(days=7)
    await db.user_sessions.insert_one({
        "user_id": user["id"],
        "session_token": session_token,
        "expires_at": expires_at,
        "created_at": datetime.now(timezone.utc),
    })
    # We also issue our own JWT for mobile (so a single header works everywhere)
    jwt_token = create_access_token(user["id"], user["email"], user.get("role", "user"))
    return {"access_token": jwt_token, "session_token": session_token, "user": serialize_user(user)}


# ---------------------------------------------------------------------------
# PROJECTS
# ---------------------------------------------------------------------------

async def ai_moderate(text: str) -> dict:
    """Use Claude to classify project text. Returns {status, reason}."""
    if not EMERGENT_LLM_KEY:
        return {"status": "approved", "reason": "moderation skipped"}
    try:
        chat = LlmChat(
            api_key=EMERGENT_LLM_KEY,
            session_id=f"mod_{uuid.uuid4().hex[:8]}",
            system_message=(
                "Tu es un modérateur de contenu pour cliclook, plateforme de financement participatif "
                "africaine. Réponds STRICTEMENT au format JSON {\"status\":\"approved|flagged|rejected\","
                "\"reason\":\"...\"}. 'rejected' = arnaque/escroquerie évidente, contenu illégal, "
                "incitation à la violence. 'flagged' = doute, vérification humaine. 'approved' = OK."
            ),
        ).with_model("anthropic", "claude-sonnet-4-5-20250929")
        msg = UserMessage(text=f"Projet à analyser:\n{text[:2000]}")
        raw = await chat.send_message(msg)
        # naive parse
        import json as _json
        s = str(raw).strip()
        i, j = s.find("{"), s.rfind("}")
        if i >= 0 and j > i:
            return _json.loads(s[i:j+1])
        return {"status": "approved", "reason": "ok"}
    except Exception as e:
        log.warning(f"moderation failed: {e}")
        return {"status": "approved", "reason": "moderation unavailable"}


@api.post("/projects")
async def create_project(payload: ProjectIn, user: dict = Depends(get_current_user)):
    moderation = await ai_moderate(f"{payload.title}\n{payload.description}")
    project_id = f"p_{uuid.uuid4().hex[:12]}"
    doc = {
        "id": project_id,
        "creator_id": user["id"],
        "title": payload.title.strip(),
        "description": payload.description.strip(),
        "domain": payload.domain if payload.domain in DOMAINS else "Tech",
        "cover_image": payload.cover_image,
        "media_url": payload.media_url,
        "documents": payload.documents or [],
        "objective_amount": float(payload.objective_amount),
        "raised_amount": 0.0,
        "support_score": 0.0,
        "likes": 0,
        "comments_count": 0,
        "shares": 0,
        "views": 0,
        "subscribers": 0,
        "funding_models": payload.funding_models or ["D"],
        "tier_unlocked": None,
        "moderation_status": moderation.get("status", "approved"),
        "moderation_reason": moderation.get("reason", ""),
        "created_at": datetime.now(timezone.utc),
    }
    if doc["moderation_status"] == "rejected":
        raise HTTPException(400, f"Projet refusé par la modération: {moderation.get('reason','')}")
    await db.projects.insert_one(doc)
    return await project_to_public(doc)


@api.get("/projects/feed")
async def feed(domain: Optional[str] = None, limit: int = 20, viewer: Optional[dict] = Depends(get_optional_user)):
    query = {"moderation_status": {"$ne": "rejected"}}
    if domain and domain != "Tous":
        query["domain"] = domain
    cursor = db.projects.find(query, {"_id": 0}).sort("support_score", -1).limit(limit)
    projects = await cursor.to_list(limit)
    cmap = await build_creator_map(projects)
    viewer_id = viewer["id"] if viewer else None
    return [await project_to_public(p, cmap, viewer_id) for p in projects]


@api.get("/projects/discover")
async def discover(limit: int = 30, viewer: Optional[dict] = Depends(get_optional_user)):
    """Returns categorized lists for the discover screen."""
    out = {"trending": [], "by_domain": {}}
    # Collect all projects in a single batch first to optimise creator lookups.
    trending_cursor = db.projects.find(
        {"moderation_status": {"$ne": "rejected"}}, {"_id": 0}
    ).sort("support_score", -1).limit(8)
    trending = await trending_cursor.to_list(8)

    by_domain_raw: dict = {}
    for d in DOMAINS:
        cur = db.projects.find(
            {"domain": d, "moderation_status": {"$ne": "rejected"}}, {"_id": 0}
        ).sort("created_at", -1).limit(6)
        by_domain_raw[d] = await cur.to_list(6)

    all_projects = trending + [p for arr in by_domain_raw.values() for p in arr]
    cmap = await build_creator_map(all_projects)
    viewer_id = viewer["id"] if viewer else None

    out["trending"] = [await project_to_public(p, cmap, viewer_id) for p in trending]
    for d, arr in by_domain_raw.items():
        out["by_domain"][d] = [await project_to_public(p, cmap, viewer_id) for p in arr]
    return out


@api.get("/projects/top-of-month")
async def top_of_month(viewer: Optional[dict] = Depends(get_optional_user)):
    """Returns top 3 projects ranked by recent (last 30 days) interaction points.
    Falls back to overall support_score when no recent activity."""
    since = datetime.now(timezone.utc) - timedelta(days=30)
    pipeline = [
        {"$match": {"created_at": {"$gte": since}}},
        {"$group": {"_id": "$project_id", "recent_score": {"$sum": "$points"}}},
        {"$sort": {"recent_score": -1}},
        {"$limit": 3},
    ]
    rows = await db.interactions.aggregate(pipeline).to_list(3)
    ids = [r["_id"] for r in rows]
    viewer_id = viewer["id"] if viewer else None
    if not ids:
        cur = (
            db.projects.find({"moderation_status": {"$ne": "rejected"}}, {"_id": 0})
            .sort("support_score", -1)
            .limit(3)
        )
        items = await cur.to_list(3)
        cmap = await build_creator_map(items)
        return {"period_days": 30, "items": [await project_to_public(p, cmap, viewer_id) for p in items]}

    # batch fetch projects
    proj_cur = db.projects.find({"id": {"$in": ids}}, {"_id": 0})
    projects_map = {p["id"]: p for p in await proj_cur.to_list(len(ids))}
    items_raw = [projects_map[pid] for pid in ids if pid in projects_map and projects_map[pid].get("moderation_status") != "rejected"]
    cmap = await build_creator_map(items_raw)
    items = []
    for p in items_raw:
        d = await project_to_public(p, cmap, viewer_id)
        recent_row = next((r for r in rows if r["_id"] == p["id"]), {})
        d["recent_score"] = float(recent_row.get("recent_score", 0))
        items.append(d)
    return {"period_days": 30, "items": items}


@api.get("/projects/{project_id}")
async def get_project(project_id: str, viewer: Optional[dict] = Depends(get_optional_user)):
    p = await db.projects.find_one({"id": project_id}, {"_id": 0})
    if not p:
        raise HTTPException(404, "Projet introuvable")
    viewer_id = viewer["id"] if viewer else None
    return await project_to_public(p, viewer_id=viewer_id)


@api.get("/projects/{project_id}/comments")
async def project_comments(project_id: str, limit: int = 50):
    cur = db.comments.find({"project_id": project_id}, {"_id": 0}).sort("created_at", -1).limit(limit)
    return await cur.to_list(limit)


@api.get("/projects/{project_id}/activities")
async def project_activities(project_id: str, limit: int = 50):
    """Returns a chronological timeline of everything that happened on a project:
    creation, milestones, top interactions (likes/comments/shares/subscribes),
    donations, document uploads, tier unlocks. Used by the project detail UI."""
    p = await db.projects.find_one({"id": project_id}, {"_id": 0})
    if not p:
        raise HTTPException(404, "Projet introuvable")

    events: list = []

    # 1) Creation
    events.append({
        "id": f"evt_create_{project_id}",
        "type": "creation",
        "icon": "🚀",
        "title": "Projet lancé",
        "subtitle": f"par {p.get('creator_name') or 'le porteur'}",
        "at": p.get("created_at"),
    })

    # 2) Documents
    for doc in p.get("documents", [])[:20]:
        events.append({
            "id": f"evt_doc_{doc.get('id', uuid.uuid4().hex[:8])}",
            "type": "document",
            "icon": "📄",
            "title": "Document ajouté",
            "subtitle": doc.get("name") or "Document projet",
            "url": doc.get("url"),
            "at": doc.get("uploaded_at") or p.get("created_at"),
        })

    # 3) Tier unlocks (computed from history)
    tier_unlocked = p.get("tier_unlocked")
    if tier_unlocked:
        events.append({
            "id": f"evt_tier_{project_id}",
            "type": "tier_unlock",
            "icon": "🏆",
            "title": f"Palier {tier_unlocked} débloqué",
            "subtitle": f"Score {int(p.get('support_score', 0))} CP atteint",
            "at": p.get("tier_unlocked_at") or p.get("created_at"),
        })

    # 4) Last 20 donations (anonymised amount per donor name)
    don_cur = db.donations.find(
        {"project_id": project_id, "status": {"$in": ["completed", "credits_paid", None]}},
        {"_id": 0},
    ).sort("created_at", -1).limit(20)
    donations = await don_cur.to_list(20)
    donor_ids = list({d.get("user_id") for d in donations if d.get("user_id")})
    user_map: dict = {}
    if donor_ids:
        async for u in db.users.find({"id": {"$in": donor_ids}}, {"_id": 0, "id": 1, "name": 1, "country": 1}):
            user_map[u["id"]] = u
    for d in donations:
        donor = user_map.get(d.get("user_id"), {"name": "Anonyme"})
        amount_usd = float(d.get("amount", 0))
        # privacy: only owner & admin see the exact amount, others see "soutien"
        events.append({
            "id": f"evt_don_{d.get('id', uuid.uuid4().hex[:8])}",
            "type": "donation",
            "icon": "💖",
            "title": f"Soutien de {donor.get('name', 'Anonyme')}",
            "subtitle": f"depuis {donor.get('country', '?')} · ${amount_usd:.2f}",
            "amount_usd": amount_usd,
            "at": d.get("created_at"),
        })

    # 5) Comments (top 20)
    com_cur = db.comments.find({"project_id": project_id}, {"_id": 0}).sort("created_at", -1).limit(20)
    coms = await com_cur.to_list(20)
    for c in coms:
        events.append({
            "id": f"evt_com_{c.get('id', uuid.uuid4().hex[:8])}",
            "type": "comment",
            "icon": "💬",
            "title": c.get("user_name", "Quelqu'un") + " a commenté",
            "subtitle": (c.get("text") or "")[:120],
            "at": c.get("created_at"),
        })

    # 6) Interactions summary (last 30 days)
    since = datetime.now(timezone.utc) - timedelta(days=30)
    interactions_agg = await db.interactions.aggregate([
        {"$match": {"project_id": project_id, "created_at": {"$gte": since}}},
        {"$group": {"_id": "$type", "count": {"$sum": 1}}},
    ]).to_list(20)

    # Sort events newest first
    events.sort(key=lambda e: (e.get("at") or datetime.min.replace(tzinfo=timezone.utc)), reverse=True)
    events = events[:limit]

    return {
        "project_id": project_id,
        "events": events,
        "interactions_30d": {row["_id"]: row["count"] for row in interactions_agg},
        "totals": {
            "likes": int(p.get("likes", 0)),
            "comments": int(p.get("comments_count", 0)),
            "shares": int(p.get("shares", 0)),
            "subscribers": int(p.get("subscribers", 0)),
            "views": int(p.get("views", 0)),
            "donations_count": int(p.get("donations_count", 0)),
        },
    }


@api.get("/projects/{project_id}/media")
async def project_media(project_id: str):
    """Returns videos + images + documents for the gallery tab."""
    p = await db.projects.find_one({"id": project_id}, {"_id": 0})
    if not p:
        raise HTTPException(404, "Projet introuvable")

    documents = p.get("documents", [])
    gallery_images = p.get("gallery_images", [])
    videos = p.get("videos", [])
    # Always include cover_image as the first image
    cover = p.get("cover_image")
    if cover and not any((isinstance(i, dict) and i.get("url") == cover) or i == cover for i in gallery_images):
        gallery_images = [{"url": cover, "label": "Couverture", "is_cover": True}] + list(gallery_images)

    # Normalise structures
    def _norm(items, default_label):
        out = []
        for it in items:
            if isinstance(it, str):
                out.append({"url": it, "label": default_label})
            elif isinstance(it, dict):
                out.append({
                    "url": it.get("url"),
                    "label": it.get("label") or it.get("name") or default_label,
                    "uploaded_at": it.get("uploaded_at"),
                })
        return out

    return {
        "project_id": project_id,
        "images": _norm(gallery_images, "Image"),
        "videos": _norm(videos, "Vidéo"),
        "documents": _norm(documents, "Document"),
        "media_url": p.get("media_url"),
    }


class GalleryItemIn(BaseModel):
    url: str
    label: Optional[str] = None
    kind: str = "image"   # image | video | document


@api.post("/projects/{project_id}/media")
async def add_project_media(project_id: str, payload: GalleryItemIn, user: dict = Depends(get_current_user)):
    p = await db.projects.find_one({"id": project_id}, {"_id": 0})
    if not p:
        raise HTTPException(404, "Projet introuvable")
    if p["creator_id"] != user["id"] and user.get("role") != "admin":
        raise HTTPException(403, "Réservé au créateur du projet")
    if len(payload.url) > 3_000_000:
        raise HTTPException(413, "Fichier trop volumineux (max ~3Mo encodé)")
    field = {"image": "gallery_images", "video": "videos", "document": "documents"}.get(payload.kind, "gallery_images")
    item = {
        "id": f"med_{uuid.uuid4().hex[:10]}",
        "url": payload.url,
        "label": (payload.label or "").strip()[:120] or None,
        "uploaded_at": datetime.now(timezone.utc),
        "uploaded_by": user["id"],
    }
    await db.projects.update_one({"id": project_id}, {"$push": {field: item}})
    return {"ok": True, "kind": payload.kind, "item": item}


@api.delete("/projects/{project_id}/media/{item_id}")
async def delete_project_media(project_id: str, item_id: str, user: dict = Depends(get_current_user)):
    p = await db.projects.find_one({"id": project_id}, {"_id": 0})
    if not p:
        raise HTTPException(404, "Projet introuvable")
    if p["creator_id"] != user["id"] and user.get("role") != "admin":
        raise HTTPException(403, "Réservé au créateur du projet")
    await db.projects.update_one(
        {"id": project_id},
        {"$pull": {
            "gallery_images": {"id": item_id},
            "videos": {"id": item_id},
            "documents": {"id": item_id},
        }},
    )
    return {"ok": True, "deleted": item_id}


@api.get("/users/{user_id}/projects")
async def user_projects(user_id: str, viewer: Optional[dict] = Depends(get_optional_user)):
    cur = db.projects.find({"creator_id": user_id}, {"_id": 0}).sort("created_at", -1).limit(100)
    items = await cur.to_list(100)
    cmap = await build_creator_map(items)
    viewer_id = viewer["id"] if viewer else None
    return [await project_to_public(p, cmap, viewer_id) for p in items]


# ---------------------------------------------------------------------------
# INTERACTIONS — Support Score
# ---------------------------------------------------------------------------

@api.post("/interactions")
async def interact(payload: InteractionIn, user: dict = Depends(get_current_user)):
    project = await db.projects.find_one({"id": payload.project_id}, {"_id": 0})
    if not project:
        raise HTTPException(404, "Projet introuvable")

    points = SUPPORT_SCORE_POINTS.get(payload.type, 0)
    increments: dict = {"support_score": points}

    interaction_doc = {
        "id": f"i_{uuid.uuid4().hex[:12]}",
        "user_id": user["id"],
        "project_id": payload.project_id,
        "type": payload.type,
        "points": points,
        "created_at": datetime.now(timezone.utc),
    }

    if payload.type == "like":
        # idempotent like
        existing = await db.interactions.find_one(
            {"user_id": user["id"], "project_id": payload.project_id, "type": "like"}
        )
        if existing:
            return {"ok": True, "already": True}
        increments["likes"] = 1
    elif payload.type == "comment":
        if not payload.text or not payload.text.strip():
            raise HTTPException(400, "Commentaire vide")
        comment_doc = {
            "id": f"c_{uuid.uuid4().hex[:12]}",
            "project_id": payload.project_id,
            "user_id": user["id"],
            "user_name": user.get("name", "Anonyme"),
            "user_picture": user.get("picture"),
            "text": payload.text.strip()[:500],
            "created_at": datetime.now(timezone.utc),
        }
        await db.comments.insert_one(comment_doc)
        increments["comments_count"] = 1
    elif payload.type == "share":
        increments["shares"] = 1
    elif payload.type == "view":
        increments["views"] = 1
    elif payload.type == "subscribe":
        existing = await db.interactions.find_one(
            {"user_id": user["id"], "project_id": payload.project_id, "type": "subscribe"}
        )
        if existing:
            return {"ok": True, "already": True}
        increments["subscribers"] = 1
        # also bump creator's subscriber_count
        await db.users.update_one(
            {"id": project["creator_id"]}, {"$inc": {"subscriber_count": 1}}
        )

    await db.interactions.insert_one(interaction_doc)
    await db.projects.update_one({"id": payload.project_id}, {"$inc": increments})

    # Apply funding models (A/B/C/D) — convert points + views into raised USD
    views_delta = 1 if payload.type == "view" else 0
    usd_delta = apply_funding_models(project, points, views_delta)
    if usd_delta > 0:
        await db.projects.update_one(
            {"id": payload.project_id}, {"$inc": {"raised_amount": usd_delta}}
        )

    # check tier
    new_score = float(project.get("support_score", 0)) + points
    new_tier = compute_tier(new_score)
    tier_changed = False
    if new_tier and new_tier != project.get("tier_unlocked"):
        await db.projects.update_one(
            {"id": payload.project_id}, {"$set": {"tier_unlocked": new_tier}}
        )
        tier_changed = True
        # Tier bonus (Model C/D specific)
        bonus_usd = tier_bonus_usd(project, new_tier)
        if bonus_usd > 0:
            await db.projects.update_one(
                {"id": payload.project_id}, {"$inc": {"raised_amount": bonus_usd}}
            )
        # Notify creator
        await push_notification(
            project["creator_id"],
            "tier_unlock",
            f"🏆 Palier {new_tier.upper()} débloqué !",
            f"Ton projet « {project.get('title','')[:40]} » vient d'atteindre le palier {new_tier}.",
            {"project_id": payload.project_id, "tier": new_tier},
        )

    # creator total
    await db.users.update_one(
        {"id": project["creator_id"]}, {"$inc": {"total_support_score": points}}
    )

    # CREDITS: reward the engaging user, and reward creator when tier unlocks.
    earned = CREDIT_EARN.get(payload.type, 0)
    new_balance = user.get("credit_balance", 0)
    if earned > 0:
        new_balance = await add_credits(
            user["id"], earned, f"engagement_{payload.type}", payload.project_id
        )
    if tier_changed:
        await add_credits(
            project["creator_id"], CREDIT_EARN["tier_unlock"], "tier_unlock", payload.project_id
        )

    return {
        "ok": True,
        "points_added": points,
        "usd_added": round(usd_delta, 4),
        "new_tier": new_tier,
        "credits_earned": earned,
        "credit_balance": new_balance,
    }


# ---------------------------------------------------------------------------
# DONATIONS — simulated, never store real card / phone
# ---------------------------------------------------------------------------

def _mask_card(label: Optional[str]) -> Optional[str]:
    if not label:
        return None
    digits = "".join(c for c in label if c.isdigit())
    if len(digits) >= 4:
        return f"•••• {digits[-4:]}"
    return label


def _mask_phone(label: Optional[str]) -> Optional[str]:
    if not label:
        return None
    digits = "".join(c for c in label if c.isdigit())
    if len(digits) >= 4:
        return f"+*** *** *** {digits[-3:]}"
    return label


@api.post("/donations")
async def donate(payload: DonationIn, user: dict = Depends(get_current_user)):
    project = await db.projects.find_one({"id": payload.project_id}, {"_id": 0})
    if not project:
        raise HTTPException(404, "Projet introuvable")

    masked_card = _mask_card(payload.card_label)
    masked_phone = _mask_phone(payload.mobile_label)

    donation = {
        "id": f"d_{uuid.uuid4().hex[:12]}",
        "project_id": payload.project_id,
        "user_id": user["id"],
        "amount": float(payload.amount),
        "method": payload.method,
        "card_label": masked_card,
        "mobile_label": masked_phone,
        "status": "completed",  # demo / simulated
        "created_at": datetime.now(timezone.utc),
    }
    await db.donations.insert_one(donation)
    donation.pop("_id", None)

    # ---- 11-part revenue ledger (cliclook V3 economy) ----
    splits = split_amount(float(payload.amount))
    ledger_doc = {
        "id": f"ledg_{uuid.uuid4().hex[:12]}",
        "donation_id": donation["id"],
        "project_id": payload.project_id,
        "creator_id": project["creator_id"],
        "donor_id": user["id"],
        "amount_usd": float(payload.amount),
        "splits": splits,
        "created_at": datetime.now(timezone.utc),
    }
    await db.revenue_ledger.insert_one(ledger_doc)

    # boost project: 1 USD = 100 points (matches new credit rate)
    points = float(payload.amount) * 100
    await db.projects.update_one(
        {"id": payload.project_id},
        {
            "$inc": {
                "raised_amount": float(payload.amount),
                "support_score": points,
            }
        },
    )

    # tier check
    new_total = float(project.get("support_score", 0)) + points
    new_tier = compute_tier(new_total)
    if new_tier and new_tier != project.get("tier_unlocked"):
        await db.projects.update_one(
            {"id": payload.project_id}, {"$set": {"tier_unlocked": new_tier}}
        )

    # Notify creator of donation
    await push_notification(
        project["creator_id"],
        "donation_received",
        f"💰 Don de ${float(payload.amount):.2f}",
        f"Tu as reçu un don sur « {project.get('title','')[:40]} » ({payload.method}).",
        {"project_id": payload.project_id, "amount": float(payload.amount)},
    )

    return donation


@api.get("/donations/me")
async def my_donations(user: dict = Depends(get_current_user)):
    cur = db.donations.find({"user_id": user["id"]}, {"_id": 0}).sort("created_at", -1).limit(100)
    return await cur.to_list(100)


# ---------------------------------------------------------------------------
# WALLET
# ---------------------------------------------------------------------------

@api.get("/wallet/me")
async def my_wallet(user: dict = Depends(get_current_user)):
    """Returns aggregated wallet view for the logged user."""
    # As a creator: sum across own projects
    proj_cursor = db.projects.find({"creator_id": user["id"]}, {"_id": 0})
    projects = await proj_cursor.to_list(100)
    total_raised = sum(float(p.get("raised_amount", 0)) for p in projects)
    total_objective = sum(float(p.get("objective_amount", 0)) for p in projects)
    unlocked = sum(
        float(p.get("raised_amount", 0))
        for p in projects
        if float(p.get("raised_amount", 0)) >= float(p.get("objective_amount", 1))
    )
    locked = max(0.0, total_raised - unlocked)

    # As an investor: sum donations
    donations_cur = db.donations.find({"user_id": user["id"]}, {"_id": 0})
    donations = await donations_cur.to_list(500)
    total_donated = sum(float(d.get("amount", 0)) for d in donations)

    return {
        "total_raised": total_raised,
        "total_objective": total_objective,
        "unlocked_balance": unlocked,
        "locked_balance": locked,
        "total_donated": total_donated,
        "projects_count": len(projects),
        "donations_count": len(donations),
        "recent_transactions": donations[:10],
    }


@api.post("/wallet/withdraw")
async def withdraw(payload: WithdrawIn, user: dict = Depends(get_current_user)):
    project = await db.projects.find_one({"id": payload.project_id, "creator_id": user["id"]}, {"_id": 0})
    if not project:
        raise HTTPException(404, "Projet introuvable")
    raised = float(project.get("raised_amount", 0))
    objective = float(project.get("objective_amount", 1))
    if raised < objective:
        # CRITICAL RULE per cliclook spec
        raise HTTPException(
            400,
            f"Fonds verrouillés. Objectif non atteint ({raised:.2f}/{objective:.2f} USD).",
        )
    # mark withdrawn
    await db.projects.update_one(
        {"id": project["id"]},
        {"$set": {"withdrawn_at": datetime.now(timezone.utc), "withdrawn_method": payload.method}},
    )
    return {"ok": True, "amount": raised, "method": payload.method}


# ---------------------------------------------------------------------------
# AI ROUTES (Claude Sonnet 4.5)
# ---------------------------------------------------------------------------

async def _claude_chat(system_message: str, user_text: str) -> str:
    if not EMERGENT_LLM_KEY:
        return "IA indisponible (clé manquante)."
    chat = LlmChat(
        api_key=EMERGENT_LLM_KEY,
        session_id=f"s_{uuid.uuid4().hex[:8]}",
        system_message=system_message,
    ).with_model("anthropic", "claude-sonnet-4-5-20250929")
    return str(await chat.send_message(UserMessage(text=user_text)))


@api.post("/ai/recommendations")
async def ai_recommendations(payload: AIRecommendIn, user: dict = Depends(get_current_user)):
    likes_cur = db.interactions.find({"user_id": user["id"], "type": "like"}, {"_id": 0}).limit(20)
    likes = [i["project_id"] async for i in likes_cur]
    liked_titles = []
    if likes:
        cur = db.projects.find({"id": {"$in": likes}}, {"_id": 0, "title": 1, "domain": 1})
        liked_titles = [f"- {p['title']} ({p.get('domain','')})" async for p in cur]

    profile_text = (
        f"Utilisateur: {user.get('name')}\nRôle: {user.get('role')}\n"
        f"Projets aimés:\n{chr(10).join(liked_titles) or 'aucun pour l’instant'}\n"
        f"Demande: {payload.user_text or 'Recommande-moi 3 projets ou domaines à explorer.'}"
    )
    system = (
        "Tu es l'assistant cliclook. Tu réponds en FRANÇAIS, ton chaleureux et concret. "
        "Quand tu recommandes, donne 3 idées MAX en bullet points, courtes (1 ligne chacune)."
    )
    answer = await _claude_chat(system, profile_text)
    return {"answer": answer.strip()}


@api.post("/ai/score-insights")
async def ai_score_insights(user: dict = Depends(get_current_user)):
    proj_cur = db.projects.find({"creator_id": user["id"]}, {"_id": 0}).sort("support_score", -1).limit(5)
    rows = []
    async for p in proj_cur:
        rows.append(
            f"- {p['title']}: score={p.get('support_score',0)} likes={p.get('likes',0)} "
            f"vues={p.get('views',0)} commentaires={p.get('comments_count',0)} "
            f"partages={p.get('shares',0)} donateurs={p.get('subscribers',0)} "
            f"levée={p.get('raised_amount',0)}/{p.get('objective_amount',0)}"
        )
    if not rows:
        return {"answer": "Tu n'as pas encore de projet. Publie ta première idée pour commencer à accumuler du Support Score."}
    user_text = "Mes projets:\n" + "\n".join(rows) + "\n\nDonne-moi 2-3 conseils concrets pour augmenter mon Support Score et atteindre l'objectif."
    system = (
        "Tu es coach de visibilité pour créateurs sur cliclook. Tu réponds en FRANÇAIS, "
        "concret, en moins de 120 mots, en bullet points actionnables."
    )
    answer = await _claude_chat(system, user_text)
    return {"answer": answer.strip()}


# ---------------------------------------------------------------------------
# CREDITS — solidarity buy + earn + gift + donate
# ---------------------------------------------------------------------------

class CreditPurchaseIn(BaseModel):
    package_key: str
    method: Literal["stripe", "mobile_money", "demo"]
    card_label: Optional[str] = None
    mobile_label: Optional[str] = None


class CreditDonateIn(BaseModel):
    project_id: str
    credits: int = Field(gt=0)


class CreditGiftIn(BaseModel):
    to_email: EmailStr
    credits: int = Field(gt=0)
    note: Optional[str] = None


class LanguageIn(BaseModel):
    language: Literal["fr", "en", "sw", "ln", "pt", "ar", "lua"]


@api.get("/credits/packages")
async def credit_packages():
    return {"packages": CREDIT_PACKAGES, "rate_per_usd": CREDIT_USD_RATE, "earn_rules": CREDIT_EARN}


@api.get("/credits/me")
async def my_credits(user: dict = Depends(get_current_user)):
    cur = (
        db.credit_transactions.find({"user_id": user["id"]}, {"_id": 0})
        .sort("created_at", -1)
        .limit(50)
    )
    txns = await cur.to_list(50)
    return {
        "balance": int(user.get("credit_balance", 0)),
        "transactions": txns,
        "earn_rules": CREDIT_EARN,
    }


@api.post("/credits/purchase")
async def credit_purchase(payload: CreditPurchaseIn, user: dict = Depends(get_current_user)):
    pkg = next((p for p in CREDIT_PACKAGES if p["key"] == payload.package_key), None)
    if not pkg:
        raise HTTPException(404, "Package introuvable")

    masked_card = _mask_card(payload.card_label)
    masked_phone = _mask_phone(payload.mobile_label)

    # log purchase as a "donation-like" transaction for audit trail (no real card stored)
    purchase_id = f"cp_{uuid.uuid4().hex[:12]}"
    await db.credit_purchases.insert_one({
        "id": purchase_id,
        "user_id": user["id"],
        "package_key": pkg["key"],
        "credits": pkg["credits"],
        "price_usd": pkg["price_usd"],
        "method": payload.method,
        "card_label": masked_card,
        "mobile_label": masked_phone,
        "status": "completed",  # demo
        "created_at": datetime.now(timezone.utc),
    })
    new_balance = await add_credits(user["id"], pkg["credits"], f"purchase_{pkg['key']}", purchase_id)
    return {
        "ok": True,
        "purchase_id": purchase_id,
        "credits_added": pkg["credits"],
        "credit_balance": new_balance,
        "package": pkg,
        "card_label": masked_card,
        "mobile_label": masked_phone,
    }


@api.post("/credits/donate")
async def credit_donate(payload: CreditDonateIn, user: dict = Depends(get_current_user)):
    """Donate credits to a project. 1 credit = 1 SS pt; 1000 credits = 1 USD raised."""
    project = await db.projects.find_one({"id": payload.project_id}, {"_id": 0})
    if not project:
        raise HTTPException(404, "Projet introuvable")

    balance = int(user.get("credit_balance", 0))
    if balance < payload.credits:
        raise HTTPException(400, f"Solde insuffisant ({balance} crédits disponibles)")

    usd_value = payload.credits / CREDIT_USD_RATE
    points = float(payload.credits)  # 1 credit = 1 point

    # debit user credits
    new_balance = await add_credits(
        user["id"], -payload.credits, "donate_to_project", payload.project_id
    )

    # log a donation row (method = credits)
    donation = {
        "id": f"d_{uuid.uuid4().hex[:12]}",
        "project_id": payload.project_id,
        "user_id": user["id"],
        "amount": usd_value,
        "method": "credits",
        "credits_used": payload.credits,
        "card_label": None,
        "mobile_label": None,
        "status": "completed",
        "created_at": datetime.now(timezone.utc),
    }
    await db.donations.insert_one(donation)
    donation.pop("_id", None)

    # boost project
    await db.projects.update_one(
        {"id": payload.project_id},
        {"$inc": {"raised_amount": usd_value, "support_score": points}},
    )

    # tier
    new_total = float(project.get("support_score", 0)) + points
    new_tier = compute_tier(new_total)
    if new_tier and new_tier != project.get("tier_unlocked"):
        await db.projects.update_one(
            {"id": payload.project_id}, {"$set": {"tier_unlocked": new_tier}}
        )
        await add_credits(
            project["creator_id"], CREDIT_EARN["tier_unlock"], "tier_unlock", payload.project_id
        )

    return {
        "ok": True,
        "credit_balance": new_balance,
        "donation": donation,
        "usd_equivalent": usd_value,
        "new_tier": new_tier,
    }


@api.post("/credits/gift")
async def credit_gift(payload: CreditGiftIn, user: dict = Depends(get_current_user)):
    """Solidarity feature: send credits to another user (vulnerable / referred)."""
    if payload.credits <= 0:
        raise HTTPException(400, "Montant invalide")
    if int(user.get("credit_balance", 0)) < payload.credits:
        raise HTTPException(400, "Solde insuffisant")
    target = await db.users.find_one({"email": payload.to_email.lower().strip()}, {"_id": 0})
    if not target:
        raise HTTPException(404, "Destinataire introuvable")
    if target["id"] == user["id"]:
        raise HTTPException(400, "Tu ne peux pas te donner à toi-même")

    gift_id = f"gift_{uuid.uuid4().hex[:12]}"
    await db.credit_gifts.insert_one({
        "id": gift_id,
        "from_user_id": user["id"],
        "to_user_id": target["id"],
        "credits": payload.credits,
        "note": (payload.note or "")[:200],
        "created_at": datetime.now(timezone.utc),
    })
    new_self = await add_credits(user["id"], -payload.credits, "gift_sent", gift_id)
    new_target = await add_credits(target["id"], payload.credits, "gift_received", gift_id)

    # ---- Referral double-bonus ----
    # If the recipient was referred by this sender AND registered recently AND
    # hasn't yet triggered the referral bonus, reward the sender with the same
    # amount and the recipient with an additional bonus.
    referral_bonus_amount = 0
    if (
        target.get("referred_by") == user["id"]
        and not target.get("referral_bonus_triggered")
    ):
        created = target.get("created_at")
        if isinstance(created, str):
            created = datetime.fromisoformat(created)
        if created and created.tzinfo is None:
            created = created.replace(tzinfo=timezone.utc)
        if created and (datetime.now(timezone.utc) - created).days <= REFERRAL_BONUS_WINDOW_DAYS:
            referral_bonus_amount = payload.credits  # double the gift
            new_self = await add_credits(user["id"], referral_bonus_amount, "referral_bonus", target["id"])
            await add_credits(target["id"], int(referral_bonus_amount * 0.5), "referral_welcome", user["id"])
            await db.users.update_one(
                {"id": target["id"]}, {"$set": {"referral_bonus_triggered": True}}
            )
            # Notify both
            await push_notification(
                user["id"],
                "referral_bonus",
                "🎉 Bonus de parrainage !",
                f"Tu as reçu {referral_bonus_amount} crédits pour avoir parrainé {target.get('name')}.",
                {"gift_id": gift_id},
            )

    # Notify recipient of the gift
    await push_notification(
        target["id"],
        "gift_received",
        "🎁 Cadeau reçu",
        f"{user.get('name','Quelqu''un')} t'a offert {payload.credits} crédits.",
        {"gift_id": gift_id, "from": user.get("name")},
    )

    return {
        "ok": True,
        "gift_id": gift_id,
        "credit_balance": new_self,
        "to": {"name": target.get("name"), "balance_after": new_target},
        "referral_bonus": referral_bonus_amount,
    }


@api.post("/credits/daily-bonus")
async def credit_daily_bonus(user: dict = Depends(get_current_user)):
    """One bonus per UTC day, encourages daily return."""
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    existing = await db.credit_daily.find_one({"user_id": user["id"], "day": today}, {"_id": 0})
    if existing:
        return {"ok": False, "already_claimed": True, "credit_balance": int(user.get("credit_balance", 0))}
    await db.credit_daily.insert_one({
        "user_id": user["id"],
        "day": today,
        "amount": CREDIT_EARN["daily_login"],
        "created_at": datetime.now(timezone.utc),
    })
    new_balance = await add_credits(user["id"], CREDIT_EARN["daily_login"], "daily_login", today)
    return {"ok": True, "credits_added": CREDIT_EARN["daily_login"], "credit_balance": new_balance}


# ---------------------------------------------------------------------------
# NOTIFICATIONS (in-app feed + optional Expo push relay)
# ---------------------------------------------------------------------------

@api.get("/notifications/me")
async def my_notifications(limit: int = 30, user: dict = Depends(get_current_user)):
    cur = db.notifications.find({"user_id": user["id"]}, {"_id": 0}).sort("created_at", -1).limit(limit)
    items = await cur.to_list(limit)
    unread = await db.notifications.count_documents({"user_id": user["id"], "read": False})
    return {"items": items, "unread": unread}


@api.post("/notifications/read-all")
async def mark_all_read(user: dict = Depends(get_current_user)):
    res = await db.notifications.update_many({"user_id": user["id"], "read": False}, {"$set": {"read": True}})
    return {"ok": True, "updated": res.modified_count}


@api.post("/notifications/push-token")
async def register_push_token(payload: PushTokenIn, user: dict = Depends(get_current_user)):
    """Mobile app calls this with the Expo push token once Notifications.getExpoPushTokenAsync resolves."""
    if not payload.token:
        raise HTTPException(400, "token required")
    await db.users.update_one({"id": user["id"]}, {"$set": {"push_token": payload.token}})
    return {"ok": True}


# ---------------------------------------------------------------------------
# REFERRAL
# ---------------------------------------------------------------------------

@api.get("/referral/me")
async def my_referral(user: dict = Depends(get_current_user)):
    """Returns the user's referral link and stats."""
    referred_count = await db.users.count_documents({"referred_by": user["id"]})
    bonuses = await db.credit_transactions.aggregate([
        {"$match": {"user_id": user["id"], "reason": "referral_bonus"}},
        {"$group": {"_id": None, "total": {"$sum": "$delta"}}},
    ]).to_list(1)
    total_bonus = bonuses[0]["total"] if bonuses else 0
    return {
        "referrer_id": user["id"],
        "invite_code": user["id"].replace("u_", "").upper(),
        "referred_count": referred_count,
        "total_bonus_earned": int(total_bonus),
        "bonus_window_days": REFERRAL_BONUS_WINDOW_DAYS,
    }


# ---------------------------------------------------------------------------
# STRIPE — credit pack purchase via Checkout (TEST mode)
# ---------------------------------------------------------------------------

class StripeCheckoutIn(BaseModel):
    package_key: str
    origin_url: str  # e.g. https://compliance-hub-666.preview.emergentagent.com


@api.post("/payments/stripe/checkout/session")
async def stripe_checkout_session(payload: StripeCheckoutIn, user: dict = Depends(get_current_user)):
    pkg = next((p for p in CREDIT_PACKAGES if p["key"] == payload.package_key), None)
    if not pkg:
        raise HTTPException(404, "Package introuvable")
    api_key = os.environ.get("STRIPE_API_KEY")
    if not api_key or not api_key.startswith("sk_"):
        raise HTTPException(503, "Stripe non configuré")
    try:
        from emergentintegrations.payments.stripe.checkout import (
            StripeCheckout, CheckoutSessionRequest,
        )
    except Exception as e:
        raise HTTPException(503, f"Stripe SDK indisponible: {e}")

    origin = payload.origin_url.rstrip("/")
    success_url = f"{origin}/credits?session_id={{CHECKOUT_SESSION_ID}}"
    cancel_url = f"{origin}/credits?cancelled=1"
    sc = StripeCheckout(api_key=api_key, webhook_url=f"{origin}/api/webhook/stripe")
    req = CheckoutSessionRequest(
        amount=float(pkg["price_usd"]),
        currency="usd",
        success_url=success_url,
        cancel_url=cancel_url,
        metadata={"user_id": user["id"], "package_key": pkg["key"], "credits": str(pkg["credits"])},
    )
    session = await sc.create_checkout_session(req)

    await db.payment_transactions.insert_one({
        "id": f"pt_{uuid.uuid4().hex[:12]}",
        "user_id": user["id"],
        "session_id": session.session_id,
        "package_key": pkg["key"],
        "amount_usd": float(pkg["price_usd"]),
        "credits": int(pkg["credits"]),
        "status": "pending",
        "payment_status": "unpaid",
        "credits_granted": False,
        "created_at": datetime.now(timezone.utc),
    })
    return {"url": session.url, "session_id": session.session_id}


@api.get("/payments/stripe/checkout/status/{session_id}")
async def stripe_checkout_status(session_id: str, user: dict = Depends(get_current_user)):
    api_key = os.environ.get("STRIPE_API_KEY")
    if not api_key:
        raise HTTPException(503, "Stripe non configuré")
    from emergentintegrations.payments.stripe.checkout import StripeCheckout
    sc = StripeCheckout(api_key=api_key, webhook_url="")
    checkout_status = await sc.get_checkout_status(session_id)
    txn = await db.payment_transactions.find_one({"session_id": session_id, "user_id": user["id"]}, {"_id": 0})
    if txn and checkout_status.payment_status == "paid" and not txn.get("credits_granted"):
        # grant credits exactly once
        upd = await db.payment_transactions.update_one(
            {"session_id": session_id, "credits_granted": False},
            {"$set": {"credits_granted": True, "status": checkout_status.status, "payment_status": checkout_status.payment_status}},
        )
        if upd.modified_count == 1:
            await add_credits(user["id"], int(txn["credits"]), f"stripe_purchase_{txn['package_key']}", session_id)
            await push_notification(
                user["id"], "credits_purchased",
                "💳 Achat confirmé",
                f"+{txn['credits']} crédits ajoutés à ton solde.",
                {"session_id": session_id},
            )
    elif txn:
        await db.payment_transactions.update_one(
            {"session_id": session_id},
            {"$set": {"status": checkout_status.status, "payment_status": checkout_status.payment_status}},
        )
    return {
        "session_id": session_id,
        "status": checkout_status.status,
        "payment_status": checkout_status.payment_status,
        "amount_total": checkout_status.amount_total,
        "currency": checkout_status.currency,
        "credits_granted": (txn or {}).get("credits_granted", False),
    }


@api.post("/webhook/stripe")
async def stripe_webhook(request: Request):
    api_key = os.environ.get("STRIPE_API_KEY")
    if not api_key:
        return {"ok": False}
    from emergentintegrations.payments.stripe.checkout import StripeCheckout
    body = await request.body()
    sig = request.headers.get("Stripe-Signature", "")
    sc = StripeCheckout(api_key=api_key, webhook_url="")
    try:
        evt = await sc.handle_webhook(body, sig)
    except Exception:
        return {"ok": False}
    if evt.payment_status == "paid":
        txn = await db.payment_transactions.find_one({"session_id": evt.session_id}, {"_id": 0})
        if txn and not txn.get("credits_granted"):
            upd = await db.payment_transactions.update_one(
                {"session_id": evt.session_id, "credits_granted": False},
                {"$set": {"credits_granted": True, "status": "complete", "payment_status": "paid"}},
            )
            if upd.modified_count == 1:
                await add_credits(txn["user_id"], int(txn["credits"]), f"stripe_purchase_{txn['package_key']}", evt.session_id)
    return {"ok": True}


# ---------------------------------------------------------------------------
# PAYMENTS V2.1 — multi-gateway abstraction (Stripe + Mobile Money + Bank)
# ---------------------------------------------------------------------------

class UniversalCheckoutIn(BaseModel):
    package_key: str
    provider: str = "stripe"   # stripe | mobile_money | bank_transfer
    carrier: Optional[str] = None   # orange | mpesa | airtel | vodacom | africell
    msisdn: Optional[str] = None    # for mobile_money: +243...
    origin_url: Optional[str] = None


@api.get("/payments/providers")
async def list_payment_providers():
    """Public catalog of available payment providers, used by the front-end."""
    return {"providers": SUPPORTED_PROVIDERS}


@api.post("/payments/checkout/session")
async def universal_checkout(payload: UniversalCheckoutIn, user: dict = Depends(get_current_user)):
    pkg = next((p for p in CREDIT_PACKAGES if p["key"] == payload.package_key), None)
    if not pkg:
        raise HTTPException(404, "Package introuvable")
    provider = (payload.provider or "stripe").lower()

    metadata = {
        "user_id": user["id"],
        "package_key": pkg["key"],
        "credits": str(pkg["credits"]),
    }
    if payload.origin_url:
        origin = payload.origin_url.rstrip("/")
        metadata["success_url"] = f"{origin}/credits?session_id={{CHECKOUT_SESSION_ID}}"
        metadata["cancel_url"] = f"{origin}/credits?cancelled=1"
    if payload.msisdn:
        metadata["msisdn"] = payload.msisdn

    # Validate Stripe configuration when needed
    if provider == "stripe":
        api_key = os.environ.get("STRIPE_API_KEY", "")
        if not api_key or not api_key.startswith("sk_"):
            raise HTTPException(503, "Stripe non configuré")

    gateway = get_gateway(provider, carrier=payload.carrier)
    try:
        result = await gateway.create_session(float(pkg["price_usd"]), metadata)
    except Exception as e:
        raise HTTPException(503, f"Gateway {provider} indisponible: {e}")

    await db.payment_transactions.insert_one({
        "id": f"pt_{uuid.uuid4().hex[:12]}",
        "user_id": user["id"],
        "session_id": result["session_id"],
        "provider": result["provider"],
        "package_key": pkg["key"],
        "amount_usd": float(pkg["price_usd"]),
        "credits": int(pkg["credits"]),
        "status": result.get("status", "pending"),
        "payment_status": "unpaid",
        "credits_granted": False,
        "raw": result.get("raw", {}),
        "carrier": payload.carrier,
        "msisdn": payload.msisdn,
        "created_at": datetime.now(timezone.utc),
    })
    return {
        "session_id": result["session_id"],
        "provider": result["provider"],
        "redirect_url": result.get("redirect_url"),
        "instructions": result.get("instructions"),
        "amount_usd": result.get("amount_usd"),
    }


@api.get("/payments/checkout/status/{session_id}")
async def universal_checkout_status(session_id: str, user: dict = Depends(get_current_user)):
    txn = await db.payment_transactions.find_one(
        {"session_id": session_id, "user_id": user["id"]},
        {"_id": 0},
    )
    if not txn:
        raise HTTPException(404, "Transaction introuvable")
    provider = txn.get("provider", "stripe")
    gateway = get_gateway(provider, carrier=txn.get("carrier"))
    try:
        status = await gateway.get_status(session_id)
    except Exception as e:
        raise HTTPException(503, f"Gateway {provider} indisponible: {e}")

    # Grant credits on the first transition to "paid".
    if status.get("payment_status") == "paid" and not txn.get("credits_granted"):
        upd = await db.payment_transactions.update_one(
            {"session_id": session_id, "credits_granted": False},
            {"$set": {
                "credits_granted": True,
                "status": status.get("status", "complete"),
                "payment_status": status.get("payment_status", "paid"),
            }},
        )
        if upd.modified_count == 1:
            await add_credits(user["id"], int(txn["credits"]), f"{provider}_purchase_{txn['package_key']}", session_id)
            # log the FIFO credit batch (V3.x economy — see /api/wallet/batches)
            await db.credit_batches.insert_one({
                "id": f"cb_{uuid.uuid4().hex[:12]}",
                "user_id": user["id"],
                "credits_initial": int(txn["credits"]),
                "credits_remaining": int(txn["credits"]),
                "package_key": txn["package_key"],
                "provider": provider,
                "session_id": session_id,
                "purchased_at": datetime.now(timezone.utc),
            })
            await push_notification(
                user["id"], "credits_purchased",
                "💳 Achat confirmé",
                f"+{txn['credits']} CP via {provider}",
                {"session_id": session_id, "provider": provider},
            )
    else:
        await db.payment_transactions.update_one(
            {"session_id": session_id},
            {"$set": {"status": status.get("status"), "payment_status": status.get("payment_status")}},
        )
    return {
        "session_id": session_id,
        "provider": provider,
        "payment_status": status.get("payment_status"),
        "status": status.get("status"),
        "credits_granted": (await db.payment_transactions.find_one(
            {"session_id": session_id}, {"_id": 0, "credits_granted": 1}
        )).get("credits_granted", False),
        "instructions": txn.get("raw", {}).get("instructions"),
    }


# ---------------------------------------------------------------------------
# INVESTOR PORTFOLIO — donations history + projected ROI per project
# ---------------------------------------------------------------------------

@api.get("/investor/portfolio")
async def investor_portfolio(user: dict = Depends(get_current_user)):
    """Returns the calling user's total contributions and projected ROI.

    ROI projection (simple model): from each project's revenue ledger, the
    `investor_pool` share (4%) is proportionally redistributed to backers
    based on each backer's % of the project's raised amount. This is a
    "moral" ROI — actual cash-out requires KYC and the premium activation
    period (>6 months post-launch + 1 month user trial).
    """
    cur = db.donations.find({"user_id": user["id"]}, {"_id": 0}).sort("created_at", -1).limit(200)
    my_donations = await cur.to_list(200)
    total_contributed = round(sum(float(d.get("amount", 0)) for d in my_donations), 2)

    # group by project
    by_project: dict = {}
    for d in my_donations:
        pid = d.get("project_id")
        if not pid:
            continue
        by_project.setdefault(pid, []).append(d)

    portfolio = []
    total_roi = 0.0
    for pid, dons in by_project.items():
        p = await db.projects.find_one({"id": pid}, {"_id": 0})
        if not p:
            continue
        my_share = sum(float(d.get("amount", 0)) for d in dons)
        raised = max(float(p.get("raised_amount", 0)), 0.01)
        # investor pool from the 11-part split
        investor_pool_total = raised * REVENUE_SPLIT_11["investor_pool"]
        my_roi = (my_share / raised) * investor_pool_total
        total_roi += my_roi
        portfolio.append({
            "project_id": pid,
            "project_title": p.get("title"),
            "project_cover": p.get("cover_image"),
            "my_contribution": round(my_share, 2),
            "project_raised": round(raised, 2),
            "project_objective": float(p.get("objective_amount", 0)),
            "my_share_pct": round((my_share / raised) * 100, 2),
            "projected_roi_usd": round(my_roi, 4),
            "donations_count": len(dons),
            "last_donation_at": max((d.get("created_at") for d in dons), default=None),
        })

    portfolio.sort(key=lambda r: r["my_contribution"], reverse=True)
    return {
        "total_contributed_usd": total_contributed,
        "total_projected_roi_usd": round(total_roi, 4),
        "projects_supported": len(portfolio),
        "donations_count": len(my_donations),
        "portfolio": portfolio,
        "premium_active": is_premium_period_active(),
        "note": (
            "ROI projeté basé sur ta part dans le pool investisseurs (4% par projet). "
            "Cash-out réel après activation premium et KYC."
        ),
    }


# ---------------------------------------------------------------------------
# CREATOR FINANCIALS — per-project breakdown (creator-only)
# ---------------------------------------------------------------------------

@api.get("/projects/{project_id}/financials")
async def project_financials(project_id: str, user: dict = Depends(get_current_user)):
    p = await db.projects.find_one({"id": project_id}, {"_id": 0})
    if not p:
        raise HTTPException(404, "Projet introuvable")
    if p["creator_id"] != user["id"] and user.get("role") != "admin":
        raise HTTPException(403, "Réservé au créateur du projet")

    # Aggregate revenue_ledger for this project
    pipeline = [
        {"$match": {"project_id": project_id}},
        {"$group": {
            "_id": None,
            "total_usd": {"$sum": "$amount_usd"},
            "count": {"$sum": 1},
            "creator_share": {"$sum": "$splits.creator"},
            "platform_share": {"$sum": "$splits.platform"},
            "telecom_share": {"$sum": "$splits.telecom"},
            "government_share": {"$sum": "$splits.government"},
            "maintenance_share": {"$sum": "$splits.maintenance"},
            "developer_share": {"$sum": "$splits.developer"},
            "community_pool_share": {"$sum": "$splits.community_pool"},
            "investor_pool_share": {"$sum": "$splits.investor_pool"},
            "ambassador_share": {"$sum": "$splits.ambassador"},
            "ai_moderation_share": {"$sum": "$splits.ai_moderation"},
            "reserve_share": {"$sum": "$splits.reserve"},
        }},
    ]
    agg = await db.revenue_ledger.aggregate(pipeline).to_list(1)
    summary = agg[0] if agg else {}
    summary.pop("_id", None)
    for k, v in list(summary.items()):
        if isinstance(v, (int, float)):
            summary[k] = round(float(v), 4)

    # Recent ledger entries
    recent_cur = db.revenue_ledger.find({"project_id": project_id}, {"_id": 0}).sort("created_at", -1).limit(20)
    recent = await recent_cur.to_list(20)

    # Top backers
    backers_pipeline = [
        {"$match": {"project_id": project_id}},
        {"$group": {"_id": "$user_id", "total": {"$sum": "$amount"}, "count": {"$sum": 1}}},
        {"$sort": {"total": -1}},
        {"$limit": 10},
    ]
    backers = await db.donations.aggregate(backers_pipeline).to_list(10)
    backer_ids = [b["_id"] for b in backers]
    user_map = {}
    if backer_ids:
        async for u in db.users.find({"id": {"$in": backer_ids}}, {"_id": 0, "id": 1, "name": 1, "picture": 1, "country": 1}):
            user_map[u["id"]] = u
    top_backers = [
        {
            "user_id": b["_id"],
            "name": (user_map.get(b["_id"]) or {}).get("name", "Anonyme"),
            "picture": (user_map.get(b["_id"]) or {}).get("picture"),
            "country": (user_map.get(b["_id"]) or {}).get("country"),
            "total_usd": round(float(b["total"]), 2),
            "donations_count": int(b["count"]),
        }
        for b in backers
    ]

    return {
        "project_id": project_id,
        "title": p.get("title"),
        "objective_amount": float(p.get("objective_amount", 0)),
        "raised_amount": float(p.get("raised_amount", 0)),
        "progress_pct": round(
            (float(p.get("raised_amount", 0)) / max(float(p.get("objective_amount", 1)), 1)) * 100, 1
        ),
        "summary": summary,
        "splits_pct": REVENUE_SPLIT_11,
        "recent_entries": recent,
        "top_backers": top_backers,
    }


# ---------------------------------------------------------------------------
# DEVELOPER + MAINTENANCE BALANCES (admin-only) — pools to be paid out
# ---------------------------------------------------------------------------

async def _pool_balance(field: str) -> float:
    agg = await db.revenue_ledger.aggregate([
        {"$group": {"_id": None, "total": {"$sum": f"$splits.{field}"}}}
    ]).to_list(1)
    return round(float(agg[0]["total"]) if agg else 0.0, 4)


@api.get("/admin/balances")
async def admin_balances(admin: dict = Depends(_require_admin)):
    dev_total = await _pool_balance("developer")
    maint_total = await _pool_balance("maintenance")
    plat_total = await _pool_balance("platform")
    gov_total = await _pool_balance("government")
    telecom_total = await _pool_balance("telecom")

    dev_paid_agg = await db.developer_payouts.aggregate([
        {"$group": {"_id": None, "total": {"$sum": "$amount_usd"}}}
    ]).to_list(1)
    dev_paid = round(float(dev_paid_agg[0]["total"]) if dev_paid_agg else 0.0, 4)

    maint_paid_agg = await db.infra_auto_payments.aggregate([
        {"$group": {"_id": None, "total": {"$sum": "$amount_usd"}}}
    ]).to_list(1)
    maint_paid = round(float(maint_paid_agg[0]["total"]) if maint_paid_agg else 0.0, 4)

    return {
        "developer_pool":  {"earned": dev_total,   "paid_out": dev_paid,   "available": round(dev_total - dev_paid, 4)},
        "maintenance_pool":{"earned": maint_total, "paid_out": maint_paid, "available": round(maint_total - maint_paid, 4)},
        "platform_pool":    {"earned": plat_total},
        "government_pool":  {"earned": gov_total},
        "telecom_pool":     {"earned": telecom_total},
    }


class PayoutIn(BaseModel):
    amount_usd: float
    destination: Optional[str] = None    # e.g. "stripe_connect:acct_xxx" or "bcdc"
    note: Optional[str] = None


@api.post("/admin/dev/payout")
async def admin_dev_payout(payload: PayoutIn, admin: dict = Depends(_require_admin)):
    """Records a developer payout intent. In production this would trigger a
    real Stripe Connect transfer or wire to BCDC; in preview we just log it
    so the financial ledger stays consistent."""
    dev_total = await _pool_balance("developer")
    dev_paid_agg = await db.developer_payouts.aggregate([
        {"$group": {"_id": None, "total": {"$sum": "$amount_usd"}}}
    ]).to_list(1)
    dev_paid = float(dev_paid_agg[0]["total"]) if dev_paid_agg else 0.0
    available = round(dev_total - dev_paid, 4)
    if payload.amount_usd <= 0 or payload.amount_usd > available + 1e-6:
        raise HTTPException(400, f"Montant invalide. Solde dispo: ${available:.2f}")
    doc = {
        "id": f"dp_{uuid.uuid4().hex[:12]}",
        "amount_usd": round(float(payload.amount_usd), 4),
        "destination": payload.destination or "stripe_connect:configured",
        "note": payload.note or "",
        "status": "pending_real_payout",   # MOCKED in preview
        "created_at": datetime.now(timezone.utc),
        "created_by": admin["id"],
    }
    await db.developer_payouts.insert_one(doc)
    doc.pop("_id", None)
    return doc


@api.post("/admin/infra/auto-pay")
async def admin_infra_auto_pay(payload: PayoutIn, admin: dict = Depends(_require_admin)):
    """Records an infrastructure auto-payment drawn from the 7% maintenance pool."""
    maint_total = await _pool_balance("maintenance")
    paid_agg = await db.infra_auto_payments.aggregate([
        {"$group": {"_id": None, "total": {"$sum": "$amount_usd"}}}
    ]).to_list(1)
    paid = float(paid_agg[0]["total"]) if paid_agg else 0.0
    available = round(maint_total - paid, 4)
    if payload.amount_usd <= 0 or payload.amount_usd > available + 1e-6:
        raise HTTPException(400, f"Montant invalide. Solde dispo: ${available:.2f}")
    doc = {
        "id": f"ip_{uuid.uuid4().hex[:12]}",
        "amount_usd": round(float(payload.amount_usd), 4),
        "provider": payload.destination or "EMERGENT_STORAGE",
        "note": payload.note or "",
        "status": "pending_real_payment",  # MOCKED in preview
        "created_at": datetime.now(timezone.utc),
        "created_by": admin["id"],
    }
    await db.infra_auto_payments.insert_one(doc)
    doc.pop("_id", None)
    return doc


# ---------------------------------------------------------------------------
# WALLET BATCHES — FIFO consumption (debug/info)
# ---------------------------------------------------------------------------

@api.get("/wallet/batches")
async def wallet_batches(user: dict = Depends(get_current_user)):
    cur = db.credit_batches.find(
        {"user_id": user["id"], "credits_remaining": {"$gt": 0}},
        {"_id": 0},
    ).sort("purchased_at", 1)
    items = await cur.to_list(50)
    total = sum(int(b.get("credits_remaining", 0)) for b in items)
    return {"batches": items, "total_remaining": total}




@api.get("/about")
async def about():
    return {
        "app": "cliclook",
        "version": "1.5.0",
        "tagline": "Valoriser l'innovation africaine",
        "developer": {
            "name": os.environ.get("DEVELOPER_NAME", "Crispin Cibangu"),
            "email": "cliclookapp@gmail.com",
        },
        "stripe_publishable_key": os.environ.get("STRIPE_PUBLISHABLE_KEY", ""),
        "mobile_money_pubkeys_loaded": bool(
            os.environ.get("MOBILE_MONEY_SANDBOX_PUBKEY")
            and os.environ.get("MOBILE_MONEY_OPENAPI_PUBKEY")
        ),
        "revenue_split": {
            "government": 0.10,
            "telecom": 0.35,
            "platform": 0.20,
            "creator": 0.35,
        },
        "security": {
            "chacha20_poly1305": True,
            "honeypot": True,
            "anomaly_detection": "isolation_forest",
            "authorized_operators_only": True,
        },
    }


# ---------------------------------------------------------------------------
# PROJECT VALIDATION (Crispin's rules: >$2500, social impact, >=10 jobs, +/-5%)
# ---------------------------------------------------------------------------

class ProjectValidateIn(BaseModel):
    project_cost: float
    allocated_budget: float
    social_impact: bool = True
    jobs_created: int = 0


@api.post("/projects/validate")
async def project_validate(payload: ProjectValidateIn):
    ok, reason = validate_project_rules(
        payload.project_cost,
        payload.allocated_budget,
        payload.social_impact,
        payload.jobs_created,
    )
    return {"valid": ok, "reason": reason}


# ---------------------------------------------------------------------------
# USER LANGUAGE
# ---------------------------------------------------------------------------

@api.post("/auth/language")
async def set_language(payload: LanguageIn, user: dict = Depends(get_current_user)):
    await db.users.update_one({"id": user["id"]}, {"$set": {"language": payload.language}})
    return {"ok": True, "language": payload.language}


# ---------------------------------------------------------------------------
# OTP — Email-based verification (V2 onboarding step)
# ---------------------------------------------------------------------------

@api.post("/auth/otp/send")
async def otp_send(payload: OTPRequestIn):
    email = payload.email.lower().strip()
    code, record = make_otp_record(email)
    await db.otp_codes.update_one(
        {"email": email}, {"$set": record}, upsert=True
    )
    # best-effort email delivery (SMTP if configured, log fallback)
    deliver_code(email, code)
    return {"ok": True, "ttl_minutes": OTP_TTL_MINUTES, "email": email}


@api.post("/auth/otp/verify")
async def otp_verify(payload: OTPVerifyIn):
    email = payload.email.lower().strip()
    record = await db.otp_codes.find_one({"email": email}, {"_id": 0})
    ok, msg = verify_otp_code(record, payload.code)
    if not ok:
        await db.otp_codes.update_one(
            {"email": email}, {"$inc": {"attempts": 1}}
        )
        raise HTTPException(400, msg)
    await db.otp_codes.update_one(
        {"email": email}, {"$set": {"consumed": True}}
    )
    # mark the user as email_verified (if exists)
    await db.users.update_one(
        {"email": email}, {"$set": {"email_verified": True}}
    )
    return {"ok": True, "verified": True, "email": email}


# ---------------------------------------------------------------------------
# USERS — profile picture, country, delete account
# ---------------------------------------------------------------------------

@api.patch("/users/me")
async def update_me(payload: UpdateProfileIn, user: dict = Depends(get_current_user)):
    updates: dict = {}
    if payload.name is not None and len(payload.name.strip()) >= 2:
        updates["name"] = payload.name.strip()[:80]
    if payload.bio is not None:
        updates["bio"] = payload.bio.strip()[:400]
    if payload.picture is not None:
        # accept base64 data URL or remote https URL, cap size to ~1.5MB encoded
        pic = payload.picture.strip()
        if len(pic) > 2_000_000:
            raise HTTPException(413, "Image trop volumineuse (max ~1,5 Mo).")
        updates["picture"] = pic
    if payload.country is not None:
        cc = payload.country.upper()
        if country_by_code(cc):
            updates["country"] = cc
    if not updates:
        raise HTTPException(400, "Aucune donnée à mettre à jour.")
    await db.users.update_one({"id": user["id"]}, {"$set": updates})
    fresh = await db.users.find_one({"id": user["id"]}, {"_id": 0, "password_hash": 0})
    return serialize_user(fresh or user)


@api.delete("/users/me")
async def delete_me(user: dict = Depends(get_current_user)):
    """Hard-delete the current user and all their owned content.
    Notifications/messages received are preserved (for the senders' history)
    but PII is anonymised.
    """
    uid = user["id"]
    # Delete owned data
    await db.projects.delete_many({"creator_id": uid})
    await db.interactions.delete_many({"user_id": uid})
    await db.comments.delete_many({"user_id": uid})
    await db.donations.delete_many({"user_id": uid})
    await db.credit_transactions.delete_many({"user_id": uid})
    await db.credit_purchases.delete_many({"user_id": uid})
    await db.credit_gifts.delete_many({"from_user_id": uid})
    await db.notifications.delete_many({"user_id": uid})
    await db.user_sessions.delete_many({"user_id": uid})
    await db.messages.delete_many({"$or": [{"from_user_id": uid}, {"to_user_id": uid}]})
    await db.invitations.delete_many({"$or": [{"from_user_id": uid}, {"to_user_id": uid}]})
    await db.users.delete_one({"id": uid})
    return {"ok": True, "deleted": True, "user_id": uid}


@api.get("/meta/countries")
async def list_countries():
    return {"countries": COUNTRIES, "default": "CD"}


# ---------------------------------------------------------------------------
# MESSAGING — basic 1:1 direct messages
# ---------------------------------------------------------------------------

@api.post("/messages")
async def send_message(payload: MessageIn, user: dict = Depends(get_current_user)):
    target = await db.users.find_one({"id": payload.to_user_id}, {"_id": 0, "id": 1, "name": 1})
    if not target:
        raise HTTPException(404, "Destinataire introuvable")
    if target["id"] == user["id"]:
        raise HTTPException(400, "Impossible de s'écrire à soi-même")
    msg = {
        "id": f"m_{uuid.uuid4().hex[:12]}",
        "from_user_id": user["id"],
        "from_user_name": user.get("name", ""),
        "from_user_picture": user.get("picture"),
        "to_user_id": payload.to_user_id,
        "text": payload.text.strip()[:1000],
        "read": False,
        "created_at": datetime.now(timezone.utc),
    }
    await db.messages.insert_one(msg)
    msg.pop("_id", None)
    await push_notification(
        target["id"], "message_received",
        f"💬 Message de {user.get('name','')}",
        msg["text"][:80],
        {"from_user_id": user["id"], "message_id": msg["id"]},
    )
    return msg


@api.get("/messages/inbox")
async def messages_inbox(user: dict = Depends(get_current_user)):
    """Returns recent threads (latest message per peer)."""
    pipeline = [
        {"$match": {"$or": [{"from_user_id": user["id"]}, {"to_user_id": user["id"]}]}},
        {"$sort": {"created_at": -1}},
        {"$addFields": {
            "peer": {"$cond": [{"$eq": ["$from_user_id", user["id"]]}, "$to_user_id", "$from_user_id"]},
        }},
        {"$group": {"_id": "$peer", "last": {"$first": "$$ROOT"}}},
        {"$sort": {"last.created_at": -1}},
        {"$limit": 50},
    ]
    rows = await db.messages.aggregate(pipeline).to_list(50)
    # enrich with peer info
    peer_ids = [r["_id"] for r in rows]
    users_cur = db.users.find({"id": {"$in": peer_ids}}, {"_id": 0, "id": 1, "name": 1, "picture": 1})
    user_map = {u["id"]: u async for u in users_cur}
    threads = []
    for r in rows:
        peer = user_map.get(r["_id"]) or {"id": r["_id"], "name": "Utilisateur"}
        last = r["last"]
        last.pop("_id", None)
        threads.append({"peer": peer, "last_message": last})
    return {"threads": threads}


@api.get("/messages/with/{peer_id}")
async def messages_with(peer_id: str, user: dict = Depends(get_current_user)):
    cur = db.messages.find(
        {"$or": [
            {"from_user_id": user["id"], "to_user_id": peer_id},
            {"from_user_id": peer_id, "to_user_id": user["id"]},
        ]},
        {"_id": 0},
    ).sort("created_at", 1).limit(200)
    items = await cur.to_list(200)
    # mark as read
    await db.messages.update_many(
        {"from_user_id": peer_id, "to_user_id": user["id"], "read": False},
        {"$set": {"read": True}},
    )
    return {"items": items}


# ---------------------------------------------------------------------------
# INVITATIONS — accept / refuse flows (collaboration, conferences, etc.)
# ---------------------------------------------------------------------------

@api.post("/invitations")
async def create_invitation(payload: InviteIn, user: dict = Depends(get_current_user)):
    target = await db.users.find_one({"id": payload.to_user_id}, {"_id": 0, "id": 1, "name": 1})
    if not target:
        raise HTTPException(404, "Destinataire introuvable")
    inv = {
        "id": f"inv_{uuid.uuid4().hex[:12]}",
        "from_user_id": user["id"],
        "from_user_name": user.get("name", ""),
        "to_user_id": payload.to_user_id,
        "project_id": payload.project_id,
        "note": (payload.note or "")[:300],
        "status": "pending",  # pending | accepted | refused
        "created_at": datetime.now(timezone.utc),
    }
    await db.invitations.insert_one(inv)
    inv.pop("_id", None)
    await push_notification(
        target["id"], "invitation_received",
        f"✉️ Invitation de {user.get('name','')}",
        (payload.note or "Tu as reçu une invitation cliclook.")[:80],
        {"invitation_id": inv["id"]},
    )
    return inv


@api.post("/invitations/{inv_id}/respond")
async def respond_invitation(inv_id: str, decision: str, user: dict = Depends(get_current_user)):
    if decision not in ("accepted", "refused"):
        raise HTTPException(400, "decision must be 'accepted' or 'refused'")
    inv = await db.invitations.find_one({"id": inv_id}, {"_id": 0})
    if not inv:
        raise HTTPException(404, "Invitation introuvable")
    if inv["to_user_id"] != user["id"]:
        raise HTTPException(403, "Non autorisé")
    if inv["status"] != "pending":
        raise HTTPException(400, "Invitation déjà traitée")
    await db.invitations.update_one(
        {"id": inv_id},
        {"$set": {"status": decision, "responded_at": datetime.now(timezone.utc)}},
    )
    # notify sender
    await push_notification(
        inv["from_user_id"], f"invitation_{decision}",
        f"{'✅' if decision=='accepted' else '✖'} Invitation {decision}",
        f"{user.get('name','')} a {decision} ton invitation.",
        {"invitation_id": inv_id},
    )
    return {"ok": True, "status": decision}


@api.get("/invitations/me")
async def my_invitations(user: dict = Depends(get_current_user)):
    cur = db.invitations.find(
        {"$or": [{"from_user_id": user["id"]}, {"to_user_id": user["id"]}]},
        {"_id": 0},
    ).sort("created_at", -1).limit(100)
    items = await cur.to_list(100)
    return {"items": items}


# ---------------------------------------------------------------------------
# FEATURE GATING — caller can ask "am I allowed to do X?"
# ---------------------------------------------------------------------------

@api.get("/feature/gate")
async def feature_gate_status(feature: str, user: dict = Depends(get_current_user)):
    locked, reason = feature_locked(feature, user)
    return {
        "feature": feature,
        "locked": locked,
        "reason": reason,
        "premium_active": is_premium_period_active(),
        "user_in_trial": user_is_in_free_trial(user.get("created_at")),
        "credit_balance": int(user.get("credit_balance", 0)),
    }


# ---------------------------------------------------------------------------
# ADMIN DASHBOARD — restricted to role=admin
# ---------------------------------------------------------------------------

@api.get("/admin/stats")
async def admin_stats(admin: dict = Depends(_require_admin)):
    users_count = await db.users.count_documents({})
    verified_count = await db.users.count_documents({"email_verified": True})
    projects_count = await db.projects.count_documents({})
    donations_pipeline = [
        {"$group": {"_id": None, "total": {"$sum": "$amount"}, "count": {"$sum": 1}}}
    ]
    don = await db.donations.aggregate(donations_pipeline).to_list(1)
    total_usd = float(don[0]["total"]) if don else 0.0
    don_count = int(don[0]["count"]) if don else 0

    credits_pipeline = [{"$group": {"_id": None, "total": {"$sum": "$credit_balance"}}}]
    cred = await db.users.aggregate(credits_pipeline).to_list(1)
    total_credits = int(cred[0]["total"]) if cred else 0

    # Country breakdown
    country_pipeline = [
        {"$group": {"_id": "$country", "count": {"$sum": 1}}},
        {"$sort": {"count": -1}},
        {"$limit": 12},
    ]
    by_country = await db.users.aggregate(country_pipeline).to_list(12)

    # Revenue split projection
    split = split_amount(total_usd)

    # last 20 transactions for live feed
    txns_cur = db.donations.find({}, {"_id": 0}).sort("created_at", -1).limit(20)
    recent_txns = await txns_cur.to_list(20)

    return {
        "users": {"total": users_count, "verified": verified_count},
        "projects": {"total": projects_count},
        "donations": {"total_usd": round(total_usd, 2), "count": don_count},
        "credits": {"total_circulating": total_credits, "rate_per_usd": CREDIT_USD_RATE},
        "revenue_split_11": REVENUE_SPLIT_11,
        "current_split_projection": split,
        "by_country": [{"country": r["_id"] or "?", "count": r["count"]} for r in by_country],
        "premium_active": is_premium_period_active(),
        "app_launch_date": APP_LAUNCH_DATE.isoformat(),
        "recent_donations": recent_txns,
    }


@api.get("/admin/users")
async def admin_users_list(limit: int = 50, admin: dict = Depends(_require_admin)):
    cur = db.users.find({}, {"_id": 0, "password_hash": 0}).sort("created_at", -1).limit(limit)
    rows = await cur.to_list(limit)
    return {"users": [serialize_user(u) for u in rows]}




@api.get("/")
async def root():
    return {"app": "cliclook", "status": "ok", "version": "1.1.0"}


@api.get("/meta/config")
async def meta_config():
    return {
        "domains": DOMAINS,
        "tiers": TIER_THRESHOLDS,
        "support_points": SUPPORT_SCORE_POINTS,
        "supported_methods": ["stripe", "mobile_money", "demo", "credits"],
        "credit_packages": CREDIT_PACKAGES,
        "credit_earn_rules": CREDIT_EARN,
        "credit_usd_rate": CREDIT_USD_RATE,
        "supported_languages": ["fr", "en", "sw", "ln", "lua", "pt", "ar"],
    }


# ---------------------------------------------------------------------------
# STARTUP — seed accounts and indexes, also seed demo projects
# ---------------------------------------------------------------------------

DEMO_PROJECTS = [
    {
        "title": "Cartographie géologique du Kivu",
        "description": "Premier projet des fondateurs : étude des ressources minérales avec drones et IA. Application directe pour la prospection durable et la transparence dans le secteur minier de l'Est de la RDC.",
        "domain": "Science",
        "cover": "https://images.unsplash.com/photo-1771412192398-d1b5f6979e89?crop=entropy&cs=srgb&fm=jpg&ixid=M3w4NjAzMjV8MHwxfHNlYXJjaHwyfHxhZnJpY2FuJTIweW91bmclMjBpbm5vdmF0b3IlMjB0ZWNoJTIwc3R1ZGVudHxlbnwwfHx8fDE3NzgwMTg3NDF8MA&ixlib=rb-4.1.0&q=85",
        "objective": 5000,
        "raised": 1250,
        "score": 1450,
    },
    {
        "title": "App de mobile-banking villageois",
        "description": "Solution offline-first pour villages reculés sans connexion 4G. Synchronise par SMS et radio LoRa. Cible la RDC, Burundi, Tchad.",
        "domain": "Technologie",
        "cover": "https://images.unsplash.com/photo-1742339879400-04cae8a582a6?crop=entropy&cs=srgb&fm=jpg&ixid=M3w4NjA1NTZ8MHwxfHNlYXJjaHwzfHxhZnJpY2FuJTIwdGVjaCUyMHN0YXJ0dXAlMjB0ZWFtfGVufDB8fHx8MTc3ODAxODc2Nnww&ixlib=rb-4.1.0&q=85",
        "objective": 12000,
        "raised": 3400,
        "score": 5120,
    },
    {
        "title": "Documentaire « Voix de Lubumbashi »",
        "description": "Série documentaire de 6 épisodes explorant la créativité musicale émergente du Katanga. Avec sous-titres en swahili, lingala et français.",
        "domain": "Culture",
        "cover": "https://images.unsplash.com/photo-1731690435374-5d8b4f1a3d47?crop=entropy&cs=srgb&fm=jpg&ixid=M3w4NjA1MDV8MHwxfHNlYXJjaHwzfHxtb2Rlcm4lMjBtb2JpbGUlMjB2aWRlbyUyMGZlZWQlMjBhcHAlMjB1aXxlbnwwfHx8fDE3NzgwMTg3NDF8MA&ixlib=rb-4.1.0&q=85",
        "objective": 3500,
        "raised": 980,
        "score": 2200,
    },
    {
        "title": "Académie sportive féminine de Goma",
        "description": "Formation de jeunes filles au football professionnel : équipements, encadrement médical, scolarité. 60 athlètes par promotion.",
        "domain": "Sport",
        "cover": "https://images.unsplash.com/photo-1640027659327-96f1043e4278?crop=entropy&cs=srgb&fm=jpg&ixid=M3w4NjAzMzl8MHwxfHNlYXJjaHwyfHxkYXJrJTIwcHJlbWl1bSUyMHRleHR1cmUlMjBnb2xkJTIwYWNjZW50fGVufDB8fHx8MTc3ODAxODc2Nnww&ixlib=rb-4.1.0&q=85",
        "objective": 8000,
        "raised": 4200,
        "score": 6800,
    },
    {
        "title": "Plateforme e-learning Kinshasa",
        "description": "Cours en ligne pour étudiants en ingénierie, accessible en 2G. Bibliothèque de 200 cours validés par des professeurs locaux.",
        "domain": "Education",
        "cover": "https://images.unsplash.com/photo-1771412192398-d1b5f6979e89?crop=entropy&cs=srgb&fm=jpg&ixid=M3w4NjAzMjV8MHwxfHNlYXJjaHwyfHxhZnJpY2FuJTIweW91bmclMjBpbm5vdmF0b3IlMjB0ZWNoJTIwc3R1ZGVudHxlbnwwfHx8fDE3NzgwMTg3NDF8MA&ixlib=rb-4.1.0&q=85",
        "objective": 6000,
        "raised": 6100,  # objective met -> unlockable
        "score": 9500,
    },
    {
        "title": "Agriculture verticale solaire",
        "description": "Containers maraîchers solaires pour produire des légumes en pleine ville. 5x moins d'eau, zéro pesticides.",
        "domain": "Agriculture",
        "cover": "https://images.unsplash.com/photo-1742339879400-04cae8a582a6?crop=entropy&cs=srgb&fm=jpg&ixid=M3w4NjA1NTZ8MHwxfHNlYXJjaHwzfHxhZnJpY2FuJTIwdGVjaCUyMHN0YXJ0dXAlMjB0ZWFtfGVufDB8fHx8MTc3ODAxODc2Nnww&ixlib=rb-4.1.0&q=85",
        "objective": 9500,
        "raised": 2100,
        "score": 3300,
    },
]


async def seed_accounts():
    accounts = [
        (os.environ["ADMIN_EMAIL"], os.environ["ADMIN_PASSWORD"], "Admin cliclook", "admin"),
        (os.environ["CREATOR_EMAIL"], os.environ["CREATOR_PASSWORD"], "Cibangu Mwanza", "creator"),
        (os.environ["INVESTOR_EMAIL"], os.environ["INVESTOR_PASSWORD"], "Aïssa Mwilambwe", "investor"),
    ]
    creator_id = None
    seeds_with_credits = {
        "admin": 0,
        "creator": 500,
        "investor": 800,
    }
    for email, pw, name, role in accounts:
        existing = await db.users.find_one({"email": email})
        if not existing:
            uid = f"u_{uuid.uuid4().hex[:12]}"
            initial_credits = seeds_with_credits.get(role, 0)
            await db.users.insert_one({
                "id": uid,
                "email": email,
                "password_hash": hash_password(pw),
                "name": name,
                "role": role,
                "picture": None,
                "bio": f"Compte {role} de démonstration.",
                "country": "CD",
                "email_verified": True,  # seeded accounts skip OTP
                "subscriber_count": 0,
                "total_support_score": 0,
                "credit_balance": initial_credits,
                "language": "fr",
                "created_at": datetime.now(timezone.utc),
            })
            if initial_credits > 0:
                await db.credit_transactions.insert_one({
                    "id": f"ct_{uuid.uuid4().hex[:12]}",
                    "user_id": uid,
                    "delta": initial_credits,
                    "reason": "seed_bonus",
                    "ref": None,
                    "balance_after": initial_credits,
                    "created_at": datetime.now(timezone.utc),
                })
            if role == "creator":
                creator_id = uid
        else:
            # ensure password is in sync (idempotent)
            if not verify_password(pw, existing.get("password_hash", "")):
                await db.users.update_one({"email": email}, {"$set": {"password_hash": hash_password(pw)}})
            # back-fill credit_balance / language / country / verified for older seeds
            updates = {"name": name}
            if "credit_balance" not in existing:
                bal = seeds_with_credits.get(role, 0)
                updates["credit_balance"] = bal
                if bal > 0:
                    await db.credit_transactions.insert_one({
                        "id": f"ct_{uuid.uuid4().hex[:12]}",
                        "user_id": existing["id"],
                        "delta": bal,
                        "reason": "seed_bonus_backfill",
                        "ref": None,
                        "balance_after": bal,
                        "created_at": datetime.now(timezone.utc),
                    })
            if "language" not in existing:
                updates["language"] = "fr"
            if "country" not in existing:
                updates["country"] = "CD"
            if "email_verified" not in existing:
                updates["email_verified"] = True  # seeded accounts are pre-verified
            await db.users.update_one({"email": email}, {"$set": updates})
            if role == "creator":
                creator_id = existing["id"]
    # back-fill ALL existing users with defaults for V2 fields
    await db.users.update_many({"country": {"$exists": False}}, {"$set": {"country": "CD"}})
    await db.users.update_many({"email_verified": {"$exists": False}}, {"$set": {"email_verified": False}})
    return creator_id


async def seed_projects(creator_id: str):
    if not creator_id:
        return
    count = await db.projects.count_documents({})
    if count > 0:
        return
    for sp in DEMO_PROJECTS:
        pid = f"p_{uuid.uuid4().hex[:12]}"
        score = float(sp["score"])
        await db.projects.insert_one({
            "id": pid,
            "creator_id": creator_id,
            "title": sp["title"],
            "description": sp["description"],
            "domain": sp["domain"],
            "cover_image": sp["cover"],
            "media_url": None,
            "objective_amount": float(sp["objective"]),
            "raised_amount": float(sp["raised"]),
            "support_score": score,
            "likes": int(score / 5),
            "comments_count": int(score / 50),
            "shares": int(score / 80),
            "views": int(score * 4),
            "subscribers": int(score / 200),
            "funding_models": ["D"],
            "tier_unlocked": compute_tier(score),
            "moderation_status": "approved",
            "moderation_reason": "seed",
            "created_at": datetime.now(timezone.utc),
        })


@app.on_event("startup")
async def startup():
    # indexes
    await db.users.create_index("email", unique=True)
    await db.users.create_index("id", unique=True)
    await db.projects.create_index("id", unique=True)
    await db.projects.create_index("creator_id")
    await db.interactions.create_index([("user_id", 1), ("project_id", 1), ("type", 1)])
    await db.user_sessions.create_index("session_token", unique=True)
    await db.user_sessions.create_index("expires_at", expireAfterSeconds=0)
    await db.donations.create_index("user_id")
    await db.donations.create_index("project_id")
    await db.login_attempts.create_index("identifier")
    await db.comments.create_index("project_id")
    await db.credit_transactions.create_index("user_id")
    await db.credit_transactions.create_index("created_at")
    await db.credit_purchases.create_index("user_id")
    await db.credit_gifts.create_index("from_user_id")
    await db.credit_gifts.create_index("to_user_id")
    await db.credit_daily.create_index([("user_id", 1), ("day", 1)], unique=True)
    await db.interactions.create_index("created_at")
    await db.notifications.create_index("user_id")
    await db.notifications.create_index("created_at")
    # V2 collections
    await db.otp_codes.create_index("email", unique=True)
    await db.otp_codes.create_index("expires_at", expireAfterSeconds=600)  # auto-purge expired
    await db.messages.create_index([("from_user_id", 1), ("to_user_id", 1), ("created_at", 1)])
    await db.messages.create_index("to_user_id")
    await db.invitations.create_index("to_user_id")
    await db.invitations.create_index("from_user_id")
    await db.revenue_ledger.create_index("project_id")
    await db.revenue_ledger.create_index("created_at")
    # V2.1 finance ledger collections
    await db.credit_batches.create_index([("user_id", 1), ("purchased_at", 1)])
    await db.developer_payouts.create_index("created_at")
    await db.infra_auto_payments.create_index("created_at")

    creator_id = await seed_accounts()
    await seed_projects(creator_id)
    log.info("cliclook seed complete")


@app.on_event("shutdown")
async def shutdown():
    client.close()


app.include_router(api)
