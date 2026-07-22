import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from src.api.routes import router
from src.config import get_settings
from src.services.db import close_db_pool

_settings = get_settings()
logging.basicConfig(
    level=getattr(logging, _settings.log_level),
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
)

@asynccontextmanager
async def lifespan(app: FastAPI):
    settings = get_settings()
    print(f"Starting {settings.app_name} in {settings.app_env} mode")
    yield
    print("Shutting down...")
    close_db_pool()


app = FastAPI(
    title="Synthnote",
    description="Smart Study Assistant — FastAPI + LangGraph",
    version="1.0.0",
    lifespan=lifespan,
)

settings = get_settings()
cors_kwargs: dict = {
    "allow_credentials": True,
    "allow_methods": ["*"],
    "allow_headers": ["*"],
}
if settings.app_env == "development":
    cors_kwargs["allow_origin_regex"] = r"https?://(localhost|127\.0\.0\.1|192\.168\.\d{1,3}\.\d{1,3})(:\d+)?"
else:
    cors_kwargs["allow_origins"] = [o.strip() for o in settings.cors_origins.split(",") if o.strip()]

app.add_middleware(CORSMiddleware, **cors_kwargs)

app.include_router(router, prefix="/api/v1")

@app.get("/health")
async def health():
    return {"status": "ok", "env": settings.app_env}