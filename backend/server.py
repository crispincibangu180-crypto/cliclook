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
        "credits": 500,
        "price_usd": 0.50,
        "bonus_pct": 0,
        "tag": "solidarity",
    },
    {
        "key": "starter",
        "label_fr": "Démarrage",
        "credits": 1100,
        "price_usd": 1,
        "bonus_pct": 10,
        "tag": "popular",
    },
    {
        "key": "boost",
        "label_fr": "Boost",
        "credits": 5750,
        "price_usd": 5,
        "bonus_pct": 15,
        "tag": "best_value",
    },
    {
        "key": "champion",
        "label_fr": "Champion",
        "credits": 13000,
        "price_usd": 10,
        "bonus_pct": 30,
        "tag": "pro",
    },
    {
        "key": "patron",
        "label_fr": "Mécène",
        "credits": 70000,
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
    "daily_login": 50,
    "first_project": 200,
    "tier_unlock": 100,  # creator earns when their project unlocks a tier
}

CREDIT_USD_RATE = 1000  # 1 USD == 1000 credits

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


class LoginIn(BaseModel):
    email: EmailStr
    password: str


class GoogleSessionIn(BaseModel):
    session_id: str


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


async def project_to_public(p: dict, creator_map: Optional[dict] = None) -> dict:
    if creator_map is not None:
        creator = creator_map.get(p["creator_id"]) or {"name": "Anonyme", "picture": None}
    else:
        creator = await db.users.find_one({"id": p["creator_id"]}, {"_id": 0, "name": 1, "picture": 1})
        creator = creator or {"name": "Anonyme", "picture": None}
    raised = float(p.get("raised_amount", 0))
    objective = float(p.get("objective_amount", 1))
    return {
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
        "raised_amount": raised,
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
        "created_at": p.get("created_at", datetime.now(timezone.utc)),
    }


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

    user_doc = {
        "id": user_id,
        "email": email,
        "password_hash": hash_password(payload.password),
        "name": payload.name.strip(),
        "role": role,
        "picture": None,
        "bio": None,
        "subscriber_count": 0,
        "total_support_score": 0,
        "credit_balance": 200,  # welcome credits
        "language": "fr",
        "referred_by": referred_by,
        "referral_bonus_triggered": False,
        "created_at": datetime.now(timezone.utc),
    }
    await db.users.insert_one(user_doc)
    # log welcome bonus transaction (don't double-add since balance already includes 200)
    await db.credit_transactions.insert_one({
        "id": f"ct_{uuid.uuid4().hex[:12]}",
        "user_id": user_id,
        "delta": 200,
        "reason": "welcome_bonus",
        "ref": None,
        "balance_after": 200,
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
async def feed(domain: Optional[str] = None, limit: int = 20):
    query = {"moderation_status": {"$ne": "rejected"}}
    if domain and domain != "Tous":
        query["domain"] = domain
    cursor = db.projects.find(query, {"_id": 0}).sort("support_score", -1).limit(limit)
    projects = await cursor.to_list(limit)
    cmap = await build_creator_map(projects)
    return [await project_to_public(p, cmap) for p in projects]


@api.get("/projects/discover")
async def discover(limit: int = 30):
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

    out["trending"] = [await project_to_public(p, cmap) for p in trending]
    for d, arr in by_domain_raw.items():
        out["by_domain"][d] = [await project_to_public(p, cmap) for p in arr]
    return out


@api.get("/projects/top-of-month")
async def top_of_month():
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
    if not ids:
        cur = (
            db.projects.find({"moderation_status": {"$ne": "rejected"}}, {"_id": 0})
            .sort("support_score", -1)
            .limit(3)
        )
        items = await cur.to_list(3)
        cmap = await build_creator_map(items)
        return {"period_days": 30, "items": [await project_to_public(p, cmap) for p in items]}

    # batch fetch projects
    proj_cur = db.projects.find({"id": {"$in": ids}}, {"_id": 0})
    projects_map = {p["id"]: p for p in await proj_cur.to_list(len(ids))}
    items_raw = [projects_map[pid] for pid in ids if pid in projects_map and projects_map[pid].get("moderation_status") != "rejected"]
    cmap = await build_creator_map(items_raw)
    items = []
    for p in items_raw:
        d = await project_to_public(p, cmap)
        recent_row = next((r for r in rows if r["_id"] == p["id"]), {})
        d["recent_score"] = float(recent_row.get("recent_score", 0))
        items.append(d)
    return {"period_days": 30, "items": items}


@api.get("/projects/{project_id}")
async def get_project(project_id: str):
    p = await db.projects.find_one({"id": project_id}, {"_id": 0})
    if not p:
        raise HTTPException(404, "Projet introuvable")
    return await project_to_public(p)


@api.get("/projects/{project_id}/comments")
async def project_comments(project_id: str, limit: int = 50):
    cur = db.comments.find({"project_id": project_id}, {"_id": 0}).sort("created_at", -1).limit(limit)
    return await cur.to_list(limit)


@api.get("/users/{user_id}/projects")
async def user_projects(user_id: str):
    cur = db.projects.find({"creator_id": user_id}, {"_id": 0}).sort("created_at", -1).limit(100)
    items = await cur.to_list(100)
    cmap = await build_creator_map(items)
    return [await project_to_public(p, cmap) for p in items]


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

    # boost project: 1 USD = 1000 points (per doc)
    points = float(payload.amount) * 1000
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
    status = await sc.get_checkout_status(session_id)
    txn = await db.payment_transactions.find_one({"session_id": session_id, "user_id": user["id"]}, {"_id": 0})
    if txn and status.payment_status == "paid" and not txn.get("credits_granted"):
        # grant credits exactly once
        upd = await db.payment_transactions.update_one(
            {"session_id": session_id, "credits_granted": False},
            {"$set": {"credits_granted": True, "status": status.status, "payment_status": status.payment_status}},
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
            {"$set": {"status": status.status, "payment_status": status.payment_status}},
        )
    return {
        "session_id": session_id,
        "status": status.status,
        "payment_status": status.payment_status,
        "amount_total": status.amount_total,
        "currency": status.currency,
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
# ABOUT — developer + contact info (used by mobile About screen)
# ---------------------------------------------------------------------------

@api.get("/about")
async def about():
    return {
        "app": "cliclook",
        "version": "1.4.0",
        "tagline": "Valoriser l'innovation africaine",
        "developer": {
            "name": os.environ.get("DEVELOPER_NAME", "Crispin Cibangu"),
            "email": "contact@cliclook.com",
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
    }


# ---------------------------------------------------------------------------
# USER LANGUAGE
# ---------------------------------------------------------------------------

@api.post("/auth/language")
async def set_language(payload: LanguageIn, user: dict = Depends(get_current_user)):
    await db.users.update_one({"id": user["id"]}, {"$set": {"language": payload.language}})
    return {"ok": True, "language": payload.language}


# ---------------------------------------------------------------------------
# META
# ---------------------------------------------------------------------------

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
        "creator": 5000,
        "investor": 8000,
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
            # back-fill credit_balance / language for older seeds & enforce the
            # canonical display name (so 'Mwamba Kabongo' becomes 'Cibangu Mwanza' etc.)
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
            await db.users.update_one({"email": email}, {"$set": updates})
            if role == "creator":
                creator_id = existing["id"]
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

    creator_id = await seed_accounts()
    await seed_projects(creator_id)
    log.info("cliclook seed complete")


@app.on_event("shutdown")
async def shutdown():
    client.close()


app.include_router(api)
