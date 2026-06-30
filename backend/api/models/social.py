from pydantic import BaseModel, Field
from typing import Optional, Literal
from datetime import datetime
import uuid

class FriendRequestModel(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    to_user_id: str

class DirectMessageModel(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    content: str

class InviteCodeModel(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    code: str
