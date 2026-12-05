from dataclasses import dataclass
from typing import Generator
from fastapi import BackgroundTasks, Depends, HTTPException, Query, Request, WebSocket, WebSocketException, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.orm import Session

from db import database
from auth import sessions
from models import models

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/v1/auth/token")
# Same scheme, but yields None instead of a 401 when no token is sent — for
# public routes that reveal a bit more to signed-in users.
optional_oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/v1/auth/token", auto_error=False)


def get_db() -> Generator[Session, None, None]:
    db = database.SessionLocal()
    try:
        yield db
    finally:
        db.close()

def user_from_token(token: str, db: Session) -> models.User | None:
    """
    The user an access token belongs to, or None if the token is invalid or
    expired, its session has ended (sign-out, password change, ...), or the
    user has been disabled or deleted. See auth/sessions.py.
    """
    resolved = sessions.resolve_access_token(db, token)
    return resolved[0] if resolved else None


def get_current_user(token: str = Depends(oauth2_scheme), db: Session = Depends(get_db)) -> models.User:
    """The signed-in user; 401 if the bearer token isn't valid."""
    user = user_from_token(token, db)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Could not validate credentials",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return user


def get_optional_user(
    token: str | None = Depends(optional_oauth2_scheme), db: Session = Depends(get_db)
) -> models.User | None:
    """The signed-in user if a valid token was sent, otherwise None (never raises)."""
    return user_from_token(token, db) if token is not None else None


@dataclass
class SocketSession:
    """Who opened an alarm websocket, and from which sign-in session."""
    user: models.User
    session_id: int


async def get_current_user_ws(
    websocket: WebSocket,
    token: str | None = Query(default=None),
    db: Session = Depends(get_db),
) -> SocketSession:
    """
    WebSocket counterpart of get_current_user.

    Native browser WebSockets can't set an Authorization header, so the access
    token travels as a query param instead (?token=...). Raising
    WebSocketException here closes the connection before the handler body
    runs — ws.accept() is never reached for an unauthenticated client.
    """
    resolved = sessions.resolve_access_token(db, token) if token is not None else None
    if resolved is None:
        raise WebSocketException(code=status.WS_1008_POLICY_VIOLATION, reason="Could not validate credentials")
    user, session = resolved
    return SocketSession(user=user, session_id=session.id)


class SessionTerminator:
    """
    Ends sign-in sessions for routes that sign people out (sign-out, password
    changes, disabling or deleting a user). Revoking the sessions in the
    database stops their tokens at once; their open alarm websockets are then
    closed right after the response is sent.

    Use as a route parameter: `terminator: SessionTerminator = Depends()`.
    """

    def __init__(self, request: Request, background_tasks: BackgroundTasks, db: Session = Depends(get_db)) -> None:
        self._db = db
        self._background_tasks = background_tasks
        self._ws_manager = getattr(request.app.state, "ws_manager", None)

    def end_session(self, refresh_token: str) -> bool:
        """End one session (sign-out). False if no such session exists."""
        session_id = sessions.end_session(self._db, refresh_token)
        if session_id is None:
            return False
        self._close_sockets([session_id])
        return True

    def end_all_sessions(self, user_id: int) -> None:
        """Sign a user out everywhere."""
        self._close_sockets(sessions.end_all_sessions(self._db, user_id))

    def _close_sockets(self, session_ids: list[int]) -> None:
        if self._ws_manager is not None and session_ids:
            self._background_tasks.add_task(self._ws_manager.close_sessions, session_ids)


# Permission model:
#   - Admins (isSuperUser) can do everything.
#   - Everyone else can only operate the alarm — arm, disarm, panic, bypass —
#     over the /api/v1/alarm/ws websocket, read its state and history, and
#     manage their own account (/api/v1/users/me). Every route that changes
#     the alarm's configuration or other users depends on this.
def require_super_user(current_user: models.User = Depends(get_current_user)):
    if not current_user.isSuperUser:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Operation not permitted. Admin access required.",
        )
    return current_user
