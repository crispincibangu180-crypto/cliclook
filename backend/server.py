from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from routes_social import router as social_router
from api.views.video_comments import router as video_comments_router
from api.views.feed import router as feed_router

app = FastAPI(title="ClickLook Core API", version="1.0.0")

app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_credentials=True, allow_methods=["*"], allow_headers=["*"])

@app.get("/")
async def health_check():
    return {"status": "healthy", "service": "clicklook-backend"}

app.include_router(social_router)
app.include_router(video_comments_router)
app.include_router(feed_router)
