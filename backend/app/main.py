import os
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from sqlalchemy import inspect, text

from .database import Base, engine
from .routers import ai, boards, cards, lists
from .seed import main as seed_demo_data

Base.metadata.create_all(bind=engine)


def _migrate_card_columns() -> None:
    """create_all adds new tables but not new columns on existing tables.

    The deployed demo DB may predate assignee/archived, so add them in place.
    Works on SQLite and PostgreSQL; no-op when columns already exist.
    """
    columns = {col["name"] for col in inspect(engine).get_columns("cards")}
    additions = {
        "assignee": "VARCHAR(120) DEFAULT '' NOT NULL",
        "archived": "BOOLEAN DEFAULT FALSE NOT NULL",
    }
    with engine.begin() as conn:
        for name, ddl in additions.items():
            if name not in columns:
                conn.execute(text(f"ALTER TABLE cards ADD COLUMN {name} {ddl}"))


_migrate_card_columns()


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Render's free tier has an ephemeral SQLite file (wiped on every
    # redeploy/restart) and its web Shell is a paid feature, so the demo
    # board is re-seeded automatically whenever the database is empty.
    # seed_demo_data() is idempotent: it skips when a board already exists.
    seed_demo_data()
    yield


# Allowed browser origins, comma-separated. Set FRONTEND_URL to the deployed
# Vercel frontend URL (e.g. https://taskboard-xyz.vercel.app) when deploying;
# localhost stays allowed for local development.
FRONTEND_URL = os.environ.get("FRONTEND_URL", "http://localhost:3000")
allow_origins = [origin.strip() for origin in FRONTEND_URL.split(",") if origin.strip()]

app = FastAPI(title="TaskBoard API", version="1.0.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=allow_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.include_router(boards.router)
app.include_router(lists.router)
app.include_router(cards.router)
app.include_router(ai.router)


@app.get("/api/health")
def health():
    return {"status": "ok"}
