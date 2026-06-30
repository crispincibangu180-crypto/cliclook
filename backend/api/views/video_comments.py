from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from typing import List, Optional
import uuid

router = APIRouter(
    prefix="/api/videos",
    tags=["Video Comments"]
)

class VideoCommentSchema(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    project_id: str
    content: str
    video_url: Optional[str] = None

    class Config:
        from_attributes = True

@router.post("/comment", response_model=VideoCommentSchema, status_code=status.HTTP_201_CREATED)
async def create_video_comment(payload: VideoCommentSchema):
    try:
        return payload
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Erreur lors de l'enregistrement : {str(e)}"
        )
