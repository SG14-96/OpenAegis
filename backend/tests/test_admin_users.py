"""POST /api/v1/admin/users/ — only admins can create accounts."""
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from api.v1 import admin
from auth import security, sessions
from dependencies import get_db
from models.models import User


@pytest.fixture
def client(session_factory):
    app = FastAPI()
    app.include_router(admin.router, prefix="/api/v1/admin/users")

    def override_get_db():
        db = session_factory()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db

    # One admin and one regular user to make requests as.
    with session_factory() as db:
        db.add_all([
            User(username="owner", user_uuid="owner-uuid", email="owner@example.com", hashed_password="x", isSuperUser=True),
            User(username="guest", user_uuid="guest-uuid", hashed_password="x", isSuperUser=False),
        ])
        db.commit()
    return TestClient(app)


@pytest.fixture
def auth(session_factory):
    """auth("owner") -> headers for a freshly signed-in session of that user."""
    def headers_for(username: str) -> dict:
        with session_factory() as db:
            user = db.query(User).filter_by(username=username).one()
            tokens = sessions.start_session(db, user)
        return {"Authorization": f"Bearer {tokens['access_token']}"}
    return headers_for


NEW_USER = {"username": "alice", "full_name": "Alice", "email": "alice@example.com", "password": "long-enough"}


def test_admin_can_create_a_user(client, auth, session_factory):
    res = client.post("/api/v1/admin/users/", json=NEW_USER, headers=auth("owner"))

    assert res.status_code == 201, res.text
    body = res.json()
    assert body["username"] == "alice" and body["isSuperUser"] is False
    assert "password" not in body and "hashed_password" not in body

    with session_factory() as db:
        alice = db.query(User).filter_by(username="alice").one()
    assert security.verify_password("long-enough", alice.hashed_password)


def test_admin_can_create_another_admin(client, auth):
    res = client.post("/api/v1/admin/users/", json={**NEW_USER, "isSuperUser": True}, headers=auth("owner"))
    assert res.status_code == 201 and res.json()["isSuperUser"] is True


def test_regular_user_cannot_create_users(client, auth, session_factory):
    res = client.post("/api/v1/admin/users/", json=NEW_USER, headers=auth("guest"))

    assert res.status_code == 403
    with session_factory() as db:
        assert db.query(User).filter_by(username="alice").first() is None


def test_anonymous_caller_cannot_create_users(client, auth):
    assert client.post("/api/v1/admin/users/", json=NEW_USER).status_code == 401


@pytest.mark.parametrize("duplicate, message", [
    ({"username": "owner"}, "username"),
    ({"email": "owner@example.com"}, "email"),
])
def test_duplicate_username_or_email_is_a_clear_400(client, auth, duplicate, message):
    res = client.post("/api/v1/admin/users/", json={**NEW_USER, **duplicate}, headers=auth("owner"))
    assert res.status_code == 400 and message in res.json()["detail"]


def test_users_without_email_do_not_collide(client, auth):
    for name in ("bob", "carol"):
        res = client.post(
            "/api/v1/admin/users/",
            json={**NEW_USER, "username": name, "email": ""},
            headers=auth("owner"),
        )
        assert res.status_code == 201, res.text
        assert res.json()["email"] is None


@pytest.mark.parametrize("bad", [{"password": "short"}, {"username": "   "}])
def test_invalid_input_is_rejected(client, auth, bad):
    res = client.post("/api/v1/admin/users/", json={**NEW_USER, **bad}, headers=auth("owner"))
    assert res.status_code == 422
