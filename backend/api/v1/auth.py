from fastapi import APIRouter, Depends, HTTPException, status, Body
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy.orm import Session

from crud import crud
from auth import sessions
from dependencies import SessionTerminator, get_db
from schema import UserModel

router = APIRouter()


@router.post("/token", response_model=UserModel.Token)
def login_for_access_token(
    form_data: OAuth2PasswordRequestForm = Depends(), db: Session = Depends(get_db)
):
    user = crud.authenticate_user(db, form_data.username, form_data.password)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect username or password",
            headers={"WWW-Authenticate": "Bearer"},
        )
    if user.disabled:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="This account has been disabled.")
    return sessions.start_session(db, user)


@router.post("/refresh")
def refresh_access_token(refresh_payload: dict = Body(...), db: Session = Depends(get_db)):
    """Exchange a refresh token for a new access token.

    Body should be: {"refresh_token": "..."}
    """
    refresh_token = refresh_payload.get("refresh_token")
    if not refresh_token:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Missing refresh_token")

    # Fails once the session has ended (sign-out, password change, user
    # disabled or deleted) — see auth/sessions.py.
    access_token = sessions.refresh_access_token(db, refresh_token)
    if access_token is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or revoked refresh token")
    return {"access_token": access_token, "token_type": "bearer"}


@router.post("/logout")
def logout_refresh_token(payload: dict = Body(...), terminator: SessionTerminator = Depends()):
    """
    Sign out: end the session this refresh token belongs to. Its access
    tokens stop working immediately and its alarm websocket is closed.
    Body: {"refresh_token": "..."}
    """
    token = payload.get("refresh_token")
    if not token:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Missing refresh_token")
    if not terminator.end_session(token):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Refresh token not found")
    return {"revoked": True}
