from pydantic import BaseModel, Field
from datetime import datetime
from typing import Literal
import uuid
class FriendRequestModel(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    from_user_id: str
    to_user_id: str
    status: Literal["pending", "accepted", "rejected"] = "pending"
    created_at: datetime = Field(default_factory=datetime.utcnow)
class FriendshipModel(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    user_1: str
    user_2: str
    created_at: datetime = Field(default_factory=datetime.utcnow)
class DirectMessageModel(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    sender_id: str
    receiver_id: str
    content: str
    is_read: bool = False
    created_at: datetime = Field(default_factory=datetime.utcnow)
class InviteCodeModel(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    user_id: str
    code: str = Field(default_factory=lambda: str(uuid.uuid4())[:8])
    created_at: datetime = Field(default_factory=datetime.utcnow)
    def get_invite_url(self) -> str:
        return f"https://cliclook.com/invite/{self.code}"