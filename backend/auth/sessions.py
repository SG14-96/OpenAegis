"""
Sign-in sessions.

Every sign-in starts a *session*, stored as one row in `refresh_tokens`.
The pair of tokens handed to the client both belong to it:

  - the refresh token is the row's own token (long-lived, 7 days);
  - each access token (short-lived, 60 min) carries the row's id as "sid".

Every request checks that the access token's session is still active, so
revoking the row ends the session *immediately* — both tokens stop working
at once, rather than the access token lingering until it expires. Sessions
end on sign-out, password changes, and when a user is disabled or deleted.
(Open alarm websockets remember their session and are closed too; see
SessionTerminator in dependencies.py.)
"""
from datetime import datetime, timedelta, timezone

from jose import JWTError, jwt
from sqlalchemy.orm import Session

from auth import security
from crud import crud
from models.models import RefreshToken, User


def decode_token(token: str, expected_type: str) -> dict | None:
    """The token's claims if it's a valid, unexpired token of `expected_type`; otherwise None."""
    try:
        claims = jwt.decode(token, security.SECRET_KEY, algorithms=[security.ALGORITHM])
    except JWTError:
        return None
    if claims.get("type") != expected_type or claims.get("sub") is None:
        return None
    return claims


def _access_token_for(user: User, session: RefreshToken) -> str:
    return security.create_access_token(
        data={"sub": user.user_uuid, "sid": session.id},
        expires_delta=timedelta(minutes=security.ACCESS_TOKEN_EXPIRE_MINUTES),
    )


def start_session(db: Session, user: User) -> dict:
    """
    Sign `user` in: record a new session and return its token pair, in the
    shape the frontend expects from /auth/token.
    """
    refresh_token = security.create_refresh_token(data={"sub": user.user_uuid})
    expires_at = datetime.fromtimestamp(decode_token(refresh_token, security.REFRESH_TOKEN_TYPE)["exp"], tz=timezone.utc)
    session = crud.create_refresh_token(db, user.id, refresh_token, expires_at.replace(tzinfo=None))
    return {
        "access_token": _access_token_for(user, session),
        "refresh_token": refresh_token,
        "token_type": "bearer",
    }


def resolve_access_token(db: Session, token: str) -> tuple[User, RefreshToken] | None:
    """
    The (user, session) an access token belongs to, or None if the token is
    invalid or expired, its session has ended, or its user has been
    disabled or deleted.
    """
    claims = decode_token(token, security.ACCESS_TOKEN_TYPE)
    if claims is None or claims.get("sid") is None:
        return None

    session = db.get(RefreshToken, claims["sid"])
    if session is None or session.revoked:
        return None

    # Users are identified by user_uuid, which (unlike the username) never
    # changes — renaming yourself doesn't end your session.
    user = crud.get_user_by_uuid(db, user_uuid=claims["sub"])
    if user is None or user.disabled or user.id != session.user_id:
        return None
    return user, session


def refresh_access_token(db: Session, refresh_token: str) -> str | None:
    """A new access token for the session `refresh_token` belongs to, or None if it has ended."""
    claims = decode_token(refresh_token, security.REFRESH_TOKEN_TYPE)
    if claims is None:
        return None
    session = crud.get_refresh_token(db, refresh_token)
    if session is None or session.revoked:
        return None
    user = crud.get_user_by_uuid(db, user_uuid=claims["sub"])
    if user is None or user.disabled or user.id != session.user_id:
        return None
    return _access_token_for(user, session)


def end_session(db: Session, refresh_token: str) -> int | None:
    """End the session `refresh_token` belongs to. Returns its id, or None if there's no such session."""
    session = crud.revoke_refresh_token(db, refresh_token)
    return session.id if session else None


def end_all_sessions(db: Session, user_id: int) -> list[int]:
    """Sign a user out everywhere. Returns the ids of the sessions that were ended."""
    return crud.revoke_all_refresh_tokens(db, user_id)
