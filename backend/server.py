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


class LoginIn(BaseModel):
    email: EmailStr
    password: str


class GoogleSessionIn(BaseModel):
    session_id: str


class ProjectIn(BaseModel):
    title: str = Field(min_length=3)
    description: str = Field(min_length=10)
    domain: str
    cover_image: Optional[str] = None  # base64 or URL
    media_url: Optional[str] = None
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
        "created_at": u.get("created_at", datetime.now(timezone.utc)),
    }


async def project_to_public(p: dict) -> dict:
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
        "created_at": p.get("created_at", datetime.now(timezone.utc)),
    }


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
        "created_at": datetime.now(timezone.utc),
    }
    await db.users.insert_one(user_doc)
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
    return [await project_to_public(p) for p in projects]


@api.get("/projects/discover")
async def discover(limit: int = 30):
    """Returns categorized lists for the discover screen."""
    out = {"trending": [], "by_domain": {}}
    trending_cursor = db.projects.find(
        {"moderation_status": {"$ne": "rejected"}}, {"_id": 0}
    ).sort("support_score", -1).limit(8)
    out["trending"] = [await project_to_public(p) async for p in trending_cursor]
    for d in DOMAINS:
        cur = db.projects.find(
            {"domain": d, "moderation_status": {"$ne": "rejected"}}, {"_id": 0}
        ).sort("created_at", -1).limit(6)
        out["by_domain"][d] = [await project_to_public(p) async for p in cur]
    return out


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
    cur = db.projects.find({"creator_id": user_id}, {"_id": 0}).sort("created_at", -1)
    items = await cur.to_list(100)
    return [await project_to_public(p) for p in items]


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

    # check tier
    new_score = float(project.get("support_score", 0)) + points
    new_tier = compute_tier(new_score)
    if new_tier and new_tier != project.get("tier_unlocked"):
        await db.projects.update_one(
            {"id": payload.project_id}, {"$set": {"tier_unlocked": new_tier}}
        )

    # creator total
    await db.users.update_one(
        {"id": project["creator_id"]}, {"$inc": {"total_support_score": points}}
    )
    return {"ok": True, "points_added": points, "new_tier": new_tier}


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
# META
# ---------------------------------------------------------------------------

@api.get("/")
async def root():
    return {"app": "cliclook", "status": "ok", "version": "1.0.0"}


@api.get("/meta/config")
async def meta_config():
    return {
        "domains": DOMAINS,
        "tiers": TIER_THRESHOLDS,
        "support_points": SUPPORT_SCORE_POINTS,
        "supported_methods": ["stripe", "mobile_money", "demo"],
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
        (os.environ["CREATOR_EMAIL"], os.environ["CREATOR_PASSWORD"], "Mwamba Kabongo", "creator"),
        (os.environ["INVESTOR_EMAIL"], os.environ["INVESTOR_PASSWORD"], "Aïssa Mwilambwe", "investor"),
    ]
    creator_id = None
    for email, pw, name, role in accounts:
        existing = await db.users.find_one({"email": email})
        if not existing:
            uid = f"u_{uuid.uuid4().hex[:12]}"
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
                "created_at": datetime.now(timezone.utc),
            })
            if role == "creator":
                creator_id = uid
        else:
            # ensure password is in sync (idempotent)
            if not verify_password(pw, existing.get("password_hash", "")):
                await db.users.update_one({"email": email}, {"$set": {"password_hash": hash_password(pw)}})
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

    creator_id = await seed_accounts()
    await seed_projects(creator_id)
    log.info("cliclook seed complete")


@app.on_event("shutdown")
async def shutdown():
    client.close()


app.include_router(api)
