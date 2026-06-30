from fastapi import APIRouter, Request, HTTPException, status
from social import FriendRequestModel, FriendshipModel, DirectMessageModel, InviteCodeModel

router = APIRouter(prefix="/api/social", tags=["Social"])

@router.post("/request", status_code=status.HTTP_201_CREATED)
async def send_friend_request(request: Request, payload: FriendRequestModel):
    db_requests = request.app.state.friend_requests
    existing = await db_requests.find_one({"from_user_id": payload.from_user_id, "to_user_id": payload.to_user_id})
    if existing:
        raise HTTPException(status_code=400, detail="Requête déjà envoyée.")
    await db_requests.insert_one(payload.model_dump())
    return {"status": "success"}

@router.post("/accept")
async def accept_friend_request(request: Request, from_user_id: str, to_user_id: str):
    db_requests = request.app.state.friend_requests
    result = await db_requests.update_one(
        {"from_user_id": from_user_id, "to_user_id": to_user_id, "status": "pending"},
        {"$set": {"status": "accepted"}}
    )
    if result.modified_count == 0:
        raise HTTPException(status_code=404, detail="Requête introuvable.")
    await request.app.state.friendships.insert_one(
        FriendshipModel(user_1=from_user_id, user_2=to_user_id).model_dump()
    )
    return {"status": "success"}

@router.post("/message", status_code=status.HTTP_201_CREATED)
async def send_message(request: Request, payload: DirectMessageModel):
    await request.app.state.messages.insert_one(payload.model_dump())
    return {"status": "success"}

@router.get("/invite/{user_id}", response_model=InviteCodeModel)
async def get_invite_code(request: Request, user_id: str):
    db_invites = request.app.state.invite_codes
    existing = await db_invites.find_one({"user_id": user_id})
    if existing:
        return InviteCodeModel(**existing)
    new_invite = InviteCodeModel(user_id=user_id)
    await db_invites.insert_one(new_invite.model_dump())
    return new_invite
