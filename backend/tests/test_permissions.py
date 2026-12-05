"""
Admins can do everything; other users may only operate the alarm over the
websocket, read its state/history, and manage their own account. Disabled
accounts can do nothing.
"""
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from alarm.manager import AlarmManager
from alarm.ws_manager import WSManager
from api.v1 import admin, alarm, auth, hardware, user
from auth import security
from dependencies import get_db
from models.models import RefreshToken, User
from models.settings import AlarmSettings, PluginSettings

PASSWORD = "correct-horse"


@pytest.fixture
def app(session_factory):
    app = FastAPI()
    app.include_router(auth.router, prefix="/api/v1/auth")
    app.include_router(user.router, prefix="/api/v1/users")
    app.include_router(admin.router, prefix="/api/v1/admin/users")
    app.include_router(alarm.router, prefix="/api/v1/alarm")
    app.include_router(hardware.router, prefix="/api/v1/hardware")
    app.state.alarm_manager = AlarmManager(WSManager(), session_factory)
    app.state.ws_manager = app.state.alarm_manager._ws

    def override_get_db():
        db = session_factory()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db

    hashed = security.get_password_hash(PASSWORD)
    with session_factory() as db:
        db.add_all([
            User(username="owner", hashed_password=hashed, isSuperUser=True),
            User(username="second_admin", email="second@example.com", hashed_password=hashed, isSuperUser=True),
            User(username="guest", hashed_password=hashed, isSuperUser=False),
            User(username="other", hashed_password=hashed, isSuperUser=False),
        ])
        # A saved alarm using the Simulated plugin.
        alarm_row = AlarmSettings(alarm_name="Home", data={})
        db.add(alarm_row)
        db.flush()
        db.add(PluginSettings(
            plugin_name="Simulated Alarm",
            is_currently_used=True,
            data={"module_path": "plugins.Example.Simulated_Alarm", "setup_values": {"2": "1234"}},
            alarm_settings_id=alarm_row.id,
        ))
        db.commit()
    return app


@pytest.fixture
def client(app):
    # The context manager keeps one event loop for the whole test, like the
    # real server; a plugin loaded by one request is bound to that loop.
    with TestClient(app) as client:
        yield client


def _login(client, username: str, password: str = PASSWORD) -> dict:
    res = client.post("/api/v1/auth/token", data={"username": username, "password": password})
    assert res.status_code == 200, res.text
    return res.json()


def _auth(tokens: dict) -> dict:
    return {"Authorization": f"Bearer {tokens['access_token']}"}


# --------------------------------------------------------------------------- #
#  Permission model                                                          #
# --------------------------------------------------------------------------- #

ADMIN_ONLY = [
    ("GET", "/api/v1/alarm/"),  # includes setup values such as the arm/disarm code
    ("POST", "/api/v1/alarm/create"),
    ("PATCH", "/api/v1/alarm/update"),
    ("DELETE", "/api/v1/alarm/delete"),
    ("POST", "/api/v1/alarm/reload"),
    ("GET", "/api/v1/alarm/plugins/available"),
    ("GET", "/api/v1/hardware/ports"),
    ("GET", "/api/v1/admin/users/"),
]


@pytest.mark.parametrize("method, path", ADMIN_ONLY)
def test_non_admins_cannot_touch_configuration(client, method, path):
    res = client.request(method, path, headers=_auth(_login(client, "guest")), json={})
    assert res.status_code == 403


def test_admin_can_read_configuration(client):
    res = client.get("/api/v1/alarm/", headers=_auth(_login(client, "owner")))
    assert res.status_code == 200
    assert res.json()["plugin"]["setup_values"] == {"2": "1234"}


@pytest.mark.parametrize("path", ["/api/v1/alarm/state", "/api/v1/alarm/events", "/api/v1/users/me"])
def test_non_admins_can_read_alarm_state_history_and_themselves(client, path):
    assert client.get(path, headers=_auth(_login(client, "guest"))).status_code == 200


def test_non_admins_operate_the_alarm_over_the_websocket(client):
    # An admin starts the saved plugin...
    assert client.post("/api/v1/alarm/reload", headers=_auth(_login(client, "owner"))).status_code == 200

    # ...and a regular user arms the alarm over the websocket.
    token = _login(client, "guest")["access_token"]
    with client.websocket_connect(f"/api/v1/alarm/ws?token={token}") as ws:
        ws.send_json({"command": "arm_away"})
        assert ws.receive_json() == {"type": "armed_away", "partition_id": 1}


# --------------------------------------------------------------------------- #
#  Disabled accounts                                                         #
# --------------------------------------------------------------------------- #

def _disable(session_factory, username: str) -> None:
    with session_factory() as db:
        db.query(User).filter_by(username=username).update({"disabled": True})
        db.commit()


def test_disabled_user_cannot_sign_in(client, session_factory):
    _disable(session_factory, "guest")
    res = client.post("/api/v1/auth/token", data={"username": "guest", "password": PASSWORD})
    assert res.status_code == 403


def test_disabling_cuts_off_existing_sessions(client, session_factory):
    tokens = _login(client, "guest")
    _disable(session_factory, "guest")

    assert client.get("/api/v1/users/me", headers=_auth(tokens)).status_code == 401
    assert client.post("/api/v1/auth/refresh", json={"refresh_token": tokens["refresh_token"]}).status_code == 401
    with pytest.raises(WebSocketDisconnect):
        with client.websocket_connect(f"/api/v1/alarm/ws?token={tokens['access_token']}") as ws:
            ws.receive_json()


def test_admin_disable_revokes_refresh_tokens(client, session_factory):
    _login(client, "guest")
    with session_factory() as db:
        guest_uuid = db.query(User).filter_by(username="guest").one().user_uuid

    res = client.patch(f"/api/v1/admin/users/{guest_uuid}/disable", headers=_auth(_login(client, "owner")))
    assert res.status_code == 200
    with session_factory() as db:
        guest_id = db.query(User).filter_by(username="guest").one().id
        assert all(t.revoked for t in db.query(RefreshToken).filter_by(user_id=guest_id))


# --------------------------------------------------------------------------- #
#  Passwords                                                                 #
# --------------------------------------------------------------------------- #

def test_change_own_password(client):
    old = _login(client, "guest")
    res = client.put(
        "/api/v1/users/me/password",
        json={"current_password": PASSWORD, "new_password": "brand-new-pass"},
        headers=_auth(old),
    )
    assert res.status_code == 200, res.text
    fresh = res.json()

    # Old password no longer works; the new one does.
    assert client.post("/api/v1/auth/token", data={"username": "guest", "password": PASSWORD}).status_code == 401
    _login(client, "guest", "brand-new-pass")
    # Other sessions are signed out; the one that made the change gets new tokens.
    assert client.post("/api/v1/auth/refresh", json={"refresh_token": old["refresh_token"]}).status_code == 401
    assert client.post("/api/v1/auth/refresh", json={"refresh_token": fresh["refresh_token"]}).status_code == 200


@pytest.mark.parametrize("body, status", [
    ({"current_password": "wrong-password", "new_password": "brand-new-pass"}, 400),
    ({"current_password": PASSWORD, "new_password": "short"}, 422),
    ({"current_password": PASSWORD, "new_password": PASSWORD}, 400),
])
def test_change_own_password_rejects_bad_input(client, body, status):
    res = client.put("/api/v1/users/me/password", json=body, headers=_auth(_login(client, "guest")))
    assert res.status_code == status


def _uuid(session_factory, username: str) -> str:
    with session_factory() as db:
        return db.query(User).filter_by(username=username).one().user_uuid


def test_admin_resets_a_users_password(client, session_factory):
    guest_old = _login(client, "guest")
    res = client.put(
        f"/api/v1/admin/users/{_uuid(session_factory, 'guest')}/password",
        json={"new_password": "reset-by-admin"},
        headers=_auth(_login(client, "owner")),
    )
    assert res.status_code == 200, res.text

    _login(client, "guest", "reset-by-admin")
    assert client.post("/api/v1/auth/refresh", json={"refresh_token": guest_old["refresh_token"]}).status_code == 401


def test_non_admin_cannot_reset_someone_elses_password(client, session_factory):
    res = client.put(
        f"/api/v1/admin/users/{_uuid(session_factory, 'other')}/password",
        json={"new_password": "hijacked-pass"},
        headers=_auth(_login(client, "guest")),
    )
    assert res.status_code == 403


# --------------------------------------------------------------------------- #
#  Admins and other admins                                                   #
# --------------------------------------------------------------------------- #

ADMIN_ON_USER_CHANGES = [
    ("PUT", "/api/v1/admin/users/{uuid}", {"full_name": "Renamed"}),
    ("PUT", "/api/v1/admin/users/{uuid}/password", {"new_password": "taken-over-pass"}),
    ("PATCH", "/api/v1/admin/users/{uuid}/disable", None),
    ("DELETE", "/api/v1/admin/users/{uuid}", None),
]


@pytest.mark.parametrize("method, path, body", ADMIN_ON_USER_CHANGES)
@pytest.mark.parametrize("target", ["second_admin", "owner"])  # another admin, and the admin themselves
def test_admins_cannot_change_admin_accounts_through_admin_endpoints(client, session_factory, method, path, body, target):
    res = client.request(
        method, path.format(uuid=_uuid(session_factory, target)), json=body, headers=_auth(_login(client, "owner"))
    )
    assert res.status_code == 403

    # Still there, unchanged, and able to sign in.
    with session_factory() as db:
        account = db.query(User).filter_by(username=target).one()
        assert account.full_name is None and not account.disabled
    _login(client, target)


def test_admin_can_still_read_another_admin(client, session_factory):
    res = client.get(f"/api/v1/admin/users/{_uuid(session_factory, 'second_admin')}", headers=_auth(_login(client, "owner")))
    assert res.status_code == 200


def test_admin_edits_own_details_and_keeps_their_session(client):
    tokens = _login(client, "owner")
    res = client.put(
        "/api/v1/users/me",
        json={"full_name": "House Owner", "username": "the_owner", "email": "owner@example.com"},
        headers=_auth(tokens),
    )
    assert res.status_code == 200, res.text
    assert res.json()["username"] == "the_owner"

    # Tokens name the user by user_uuid, so a rename doesn't sign them out.
    assert client.get("/api/v1/users/me", headers=_auth(tokens)).json()["full_name"] == "House Owner"
    assert client.post("/api/v1/auth/refresh", json={"refresh_token": tokens["refresh_token"]}).status_code == 200
    _login(client, "the_owner")


@pytest.mark.parametrize("change, message", [
    ({"username": "second_admin"}, "username"),
    ({"email": "second@example.com"}, "email"),
])
def test_self_edit_rejects_someone_elses_username_or_email(client, change, message):
    res = client.put("/api/v1/users/me", json=change, headers=_auth(_login(client, "owner")))
    assert res.status_code == 400 and message in res.json()["detail"]


def test_admin_edit_of_a_user_rejects_duplicates(client, session_factory):
    res = client.put(
        f"/api/v1/admin/users/{_uuid(session_factory, 'guest')}",
        json={"username": "other"},
        headers=_auth(_login(client, "owner")),
    )
    assert res.status_code == 400


def test_users_cannot_change_their_own_account_status(client, session_factory):
    res = client.put("/api/v1/users/me", json={"disabled": True}, headers=_auth(_login(client, "guest")))
    assert res.status_code == 200
    with session_factory() as db:
        assert db.query(User).filter_by(username="guest").one().disabled is False


# --------------------------------------------------------------------------- #
#  The last admin, and promoting users                                       #
# --------------------------------------------------------------------------- #

def _make_owner_the_only_admin(session_factory) -> None:
    """second_admin is disabled, so owner is the only *active* admin."""
    _disable(session_factory, "second_admin")


@pytest.mark.parametrize("method, path", [("DELETE", "/api/v1/users/me"), ("PATCH", "/api/v1/users/me/disable")])
def test_last_admin_cannot_delete_or_disable_themselves(client, session_factory, method, path):
    _make_owner_the_only_admin(session_factory)
    res = client.request(method, path, headers=_auth(_login(client, "owner")))

    assert res.status_code == 409
    detail = res.json()["detail"]
    assert detail["error"] == "last_admin" and "Make another user an administrator" in detail["reason"]
    _login(client, "owner")  # still there and enabled


def test_admin_can_delete_themselves_when_another_admin_exists(client):
    res = client.delete("/api/v1/users/me", headers=_auth(_login(client, "owner")))
    assert res.status_code == 200 and res.json() == {"deleted": True}
    assert client.post("/api/v1/auth/token", data={"username": "owner", "password": PASSWORD}).status_code == 401


def test_regular_user_can_delete_themselves(client):
    assert client.delete("/api/v1/users/me", headers=_auth(_login(client, "guest"))).status_code == 200


def test_promoting_someone_lets_the_last_admin_leave(client, session_factory):
    _make_owner_the_only_admin(session_factory)
    owner = _auth(_login(client, "owner"))

    res = client.post(f"/api/v1/admin/users/{_uuid(session_factory, 'guest')}/promote", headers=owner)
    assert res.status_code == 200 and res.json()["isSuperUser"] is True

    # guest is an admin now, so owner can no longer change them...
    res = client.put(f"/api/v1/admin/users/{_uuid(session_factory, 'guest')}", json={"full_name": "x"}, headers=owner)
    assert res.status_code == 403
    # ...and owner is no longer the last admin.
    assert client.delete("/api/v1/users/me", headers=owner).status_code == 200


@pytest.mark.parametrize("target, caller, status", [
    ("other", "guest", 403),         # non-admins can't promote anyone
    ("second_admin", "owner", 403),  # already an admin
])
def test_promote_is_admin_only_and_for_regular_users(client, session_factory, target, caller, status):
    res = client.post(f"/api/v1/admin/users/{_uuid(session_factory, target)}/promote", headers=_auth(_login(client, caller)))
    assert res.status_code == status


def test_disabled_users_cannot_be_promoted(client, session_factory):
    _disable(session_factory, "other")
    res = client.post(f"/api/v1/admin/users/{_uuid(session_factory, 'other')}/promote", headers=_auth(_login(client, "owner")))
    assert res.status_code == 400


# --------------------------------------------------------------------------- #
#  Ending sessions revokes access tokens and closes websockets immediately   #
# --------------------------------------------------------------------------- #

def _assert_socket_closed(ws) -> None:
    with pytest.raises(WebSocketDisconnect) as closed:
        ws.receive_json()
    assert closed.value.code == 1008


def test_sign_out_revokes_the_access_token_immediately(client):
    tokens = _login(client, "guest")
    assert client.post("/api/v1/auth/logout", json={"refresh_token": tokens["refresh_token"]}).status_code == 200

    assert client.get("/api/v1/users/me", headers=_auth(tokens)).status_code == 401


def test_sign_out_closes_only_that_sessions_websocket(client):
    assert client.post("/api/v1/alarm/reload", headers=_auth(_login(client, "owner"))).status_code == 200
    laptop, phone = _login(client, "guest"), _login(client, "guest")

    with client.websocket_connect(f"/api/v1/alarm/ws?token={laptop['access_token']}") as laptop_ws, \
         client.websocket_connect(f"/api/v1/alarm/ws?token={phone['access_token']}") as phone_ws:
        client.post("/api/v1/auth/logout", json={"refresh_token": laptop["refresh_token"]})

        _assert_socket_closed(laptop_ws)
        # The phone's session is untouched and can still operate the alarm.
        phone_ws.send_json({"command": "arm_away"})
        assert phone_ws.receive_json() == {"type": "armed_away", "partition_id": 1}
        assert client.get("/api/v1/users/me", headers=_auth(phone)).status_code == 200


def test_deleting_a_user_cuts_off_their_session_and_websocket(client, session_factory):
    guest = _login(client, "guest")
    with client.websocket_connect(f"/api/v1/alarm/ws?token={guest['access_token']}") as ws:
        res = client.delete(f"/api/v1/admin/users/{_uuid(session_factory, 'guest')}", headers=_auth(_login(client, "owner")))
        assert res.status_code == 200
        _assert_socket_closed(ws)
    assert client.get("/api/v1/users/me", headers=_auth(guest)).status_code == 401


def test_deleting_your_own_account_cuts_off_every_session(client):
    first, second = _login(client, "guest"), _login(client, "guest")
    assert client.delete("/api/v1/users/me", headers=_auth(first)).status_code == 200

    for tokens in (first, second):
        assert client.get("/api/v1/users/me", headers=_auth(tokens)).status_code == 401


def test_disabling_a_user_closes_their_websocket(client, session_factory):
    guest = _login(client, "guest")
    with client.websocket_connect(f"/api/v1/alarm/ws?token={guest['access_token']}") as ws:
        client.patch(f"/api/v1/admin/users/{_uuid(session_factory, 'guest')}/disable", headers=_auth(_login(client, "owner")))
        _assert_socket_closed(ws)


def test_password_change_cuts_off_other_devices_access_tokens_immediately(client):
    other_device = _login(client, "guest")
    res = client.put(
        "/api/v1/users/me/password",
        json={"current_password": PASSWORD, "new_password": "brand-new-pass"},
        headers=_auth(_login(client, "guest")),
    )
    assert res.status_code == 200
    assert client.get("/api/v1/users/me", headers=_auth(other_device)).status_code == 401
    # The device that made the change carries on with its new tokens.
    assert client.get("/api/v1/users/me", headers=_auth(res.json())).status_code == 200


def test_refresh_and_access_tokens_are_not_interchangeable(client):
    tokens = _login(client, "guest")
    # A long-lived refresh token can't be used as a bearer token...
    assert client.get("/api/v1/users/me", headers={"Authorization": f"Bearer {tokens['refresh_token']}"}).status_code == 401
    # ...and an access token can't be used to mint new ones.
    assert client.post("/api/v1/auth/refresh", json={"refresh_token": tokens["access_token"]}).status_code == 401
