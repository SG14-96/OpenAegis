import logging
import os
from pathlib import Path

import uvicorn
from alembic import command
from alembic.config import Config
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from alarm.manager import AlarmManager
from alarm.ws_manager import WSManager
from api.v1 import auth, user, admin, alarm, hardware, setup
from crud import crud
from db import database
from models.models import User
from onboarding.setup_code import SetupCode
import models.settings  # noqa: F401 — register ORM models before any query
import models.events  # noqa: F401

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(name)s: %(message)s",
    force=True,
)

app = FastAPI()

# Configure CORS
origins_env = os.getenv("FRONTEND_ORIGINS")
if origins_env:
    origins = [o.strip() for o in origins_env.split(",") if o.strip()]
else:
    origins = [
        "http://localhost:5173",
        "http://localhost:3000",
        "http://localhost:8000",
    ]

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.mount(
    "/static/plugins",
    StaticFiles(directory=Path(__file__).parent / "plugins"),
    name="plugin_assets",
)

app.include_router(user.router, prefix="/api/v1/users", tags=["users"])
app.include_router(admin.router, prefix="/api/v1/admin/users", tags=["admin"])
app.include_router(auth.router, prefix="/api/v1/auth", tags=["auth"])
app.include_router(alarm.router, prefix="/api/v1/alarm", tags=["alarm"])
app.include_router(hardware.router, prefix="/api/v1/hardware", tags=["hardware"])
app.include_router(setup.router, prefix="/api/v1/setup", tags=["setup"])


@app.on_event("startup")
async def on_startup():
    """Run Alembic migrations, issue the first-run setup code if needed, and wire the alarm subsystem."""
    try:
        alembic_cfg = Config(os.path.join(os.path.dirname(__file__), "alembic.ini"))
        command.upgrade(alembic_cfg, "head")
    except Exception as e:
        print(f"Error during startup: {e}")

    # First run: no users yet, so issue the code that guards first-admin creation.
    app.state.setup_code = SetupCode()
    setup_db = database.SessionLocal()
    try:
        if setup_db.query(User.id).first() is None:
            app.state.setup_code.issue()
    finally:
        setup_db.close()

    # Wire up alarm subsystem
    app.state.ws_manager = WSManager()
    app.state.alarm_manager = AlarmManager(app.state.ws_manager, database.SessionLocal)

    # Restore the active plugin and alarm state from the last saved configuration.
    restore_db = database.SessionLocal()
    try:
        await app.state.alarm_manager.restore_from_config(restore_db)
    finally:
        print("Alarm state restoration complete.")
        restore_db.close()


@app.on_event("shutdown")
async def on_shutdown():
    database.engine.dispose()


if __name__ == "__main__":
    uvicorn.run(app, host="127.0.0.1", port=8000)