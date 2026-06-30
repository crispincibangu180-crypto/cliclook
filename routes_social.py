from fastapi import APIRouter, HTTPException, status, Depends, Request
from api.models.social import FriendRequestModel, DirectMessageModel
import uuid

router = APIRouter(prefix="/api/social", tags=["Social"])

async def get_current_user():
    return {"id": "user_current_uuid", "username": "Crispin"}

@router.post("/friends/request")
async def send_friend_request(payload: FriendRequestModel, current_user: dict = Depends(get_current_user)):
    if current_user["id"] == payload.to_user_id:
        raise HTTPException(status_code=400, detail="Impossible de s ajoute rsoimeme")
    return {"message": "Demande envoyee"}

@router.post("/friends/accept/{request_id}")
async def accept_friend_request(request_id: str, current_user: dict = Depends(get_current_user)):
    return {"message": "Amitie acceptee"}

@router.post("/messages/send/{user_id}")
async def send_message(user_id: str, payload: DirectMessageModel, current_user: dict = Depends(get_current_user)):
    return {"status": "success", "data": {"content": payload.content}}

@router.get("/invites/code")
async def get_invite_code(current_user: dict = Depends(get_current_user)):
    return {"invite_url": f"https://clicklook.com/invite/{str(uuid.uuid4())[:8]}"}
