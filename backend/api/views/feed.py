from fastapi import APIRouter
from datetime import datetime
from typing import List, Optional

router = APIRouter(prefix="/api/feed", tags=["Feed"])

videos_db = [
    {"id": "1", "video_url": "https://cdn.clicklook.com/video1.mp4", "title": "Projet A", "created_at": datetime(2024, 5, 1)},
    {"id": "2", "video_url": "https://cdn.clicklook.com/video2.mp4", "title": "Projet B", "created_at": datetime(2024, 6, 1)},
]

@router.get("/videos")
async def video_feed(limit: int = 20, cursor: Optional[str] = None):
    sorted_videos = sorted(videos_db, key=lambda v: v["created_at"], reverse=True)
    if cursor:
        cursor_dt = datetime.fromisoformat(cursor)
        sorted_videos = [v for v in sorted_videos if v["created_at"] < cursor_dt]
    paginated = sorted_videos[:limit]
    next_cursor = paginated[-1]["created_at"].isoformat() if paginated else None
    return {"videos": paginated, "next_cursor": next_cursor}
