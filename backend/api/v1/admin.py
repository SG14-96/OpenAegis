from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from crud import crud
from schema import UserModel
from models.models import User
from dependencies import SessionTerminator, get_db, require_super_user

router = APIRouter()

"""
Admin-only endpoints for managing user accounts (every route depends on
require_super_user).

Admins manage regular users only: they can't edit, reset the password of,
disable or delete another admin. An admin's own account is managed through
the self-service /api/v1/users/me endpoints instead, like everyone else's.
"""


def _get_manageable_user(db: Session, user_uuid: str) -> User:
    """
    The user an admin is about to change. 404 if they don't exist; 403 if
    they're an admin — including the caller themselves, whose own account
    goes through /api/v1/users/me.
    """
    db_user = crud.get_user_by_uuid(db, user_uuid=user_uuid)
    if not db_user:
        raise HTTPException(status_code=404, detail="User not found")
    if db_user.isSuperUser:
        raise HTTPException(
            status_code=403,
            detail="Admin accounts can't be changed by other admins. Admins manage their own account under My Account.",
        )
    return db_user


@router.post("/", response_model=UserModel.User, status_code=201)
def create_user(user: UserModel.UserCreate, db: Session = Depends(get_db), current_user: User = Depends(require_super_user)):
    """
    Create a new account. There's no self-registration — apart from the first
    admin, created by the setup wizard, every account is made by an admin.
    """
    conflict = crud.find_identity_conflict(db, username=user.username, email=user.email)
    if conflict:
        raise HTTPException(status_code=400, detail=conflict)
    return crud.create_user(db, user)


@router.get("/", response_model=list[UserModel.User])
def get_all_users(db: Session = Depends(get_db), current_user: User = Depends(require_super_user)):
    return crud.get_all_users(db)


@router.get("/{user_uuid}", response_model=UserModel.User)
def get_user(user_uuid: str, db: Session = Depends(get_db), current_user: User = Depends(require_super_user)):
    # Reading any account, admins included, is fine; only changes are restricted.
    db_user = crud.get_user_by_uuid(db, user_uuid=user_uuid)
    if not db_user:
        raise HTTPException(status_code=404, detail="User not found")
    return db_user


@router.put("/{user_uuid}", response_model=UserModel.User)
def update_user(user_uuid: str, user: UserModel.UserUpdate, db: Session = Depends(get_db), current_user: User = Depends(require_super_user)):
    """Edit a regular user's details (also how a disabled user is re-enabled)."""
    db_user = _get_manageable_user(db, user_uuid)
    conflict = crud.find_identity_conflict(db, username=user.username, email=user.email, exclude_user_id=db_user.id)
    if conflict:
        raise HTTPException(status_code=400, detail=conflict)
    return crud.update_user(db, db_user, user)


@router.put("/{user_uuid}/password", response_model=bool)
def update_user_password(
    user_uuid: str,
    password_reset: UserModel.AdminPasswordReset,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_super_user),
    terminator: SessionTerminator = Depends(),
):
    """
    Set a regular user's password, e.g. when they've forgotten it. Signs
    them out everywhere so the old password's sessions end.
    """
    db_user = _get_manageable_user(db, user_uuid)
    crud.update_user_password(db, db_user, password_reset.new_password)
    terminator.end_all_sessions(db_user.id)
    return True


@router.post("/{user_uuid}/promote", response_model=UserModel.User)
def promote_user(user_uuid: str, db: Session = Depends(get_db), current_user: User = Depends(require_super_user)):
    """
    Make a regular user an administrator. One-way as far as other admins are
    concerned: once promoted, they're an admin account that only they can
    change (see _get_manageable_user).
    """
    db_user = _get_manageable_user(db, user_uuid)
    if db_user.disabled:
        raise HTTPException(status_code=400, detail="Enable this user before making them an administrator.")
    return crud.promote_to_admin(db, db_user)


@router.delete("/{user_uuid}")
def delete_user(
    user_uuid: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_super_user),
    terminator: SessionTerminator = Depends(),
):
    """Delete a regular user; their sessions end at once."""
    db_user = _get_manageable_user(db, user_uuid)
    terminator.end_all_sessions(db_user.id)
    crud.delete_user(db, db_user)
    return {"deleted": True}


@router.patch("/{user_uuid}/disable", response_model=UserModel.User)
def disable_user(
    user_uuid: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_super_user),
    terminator: SessionTerminator = Depends(),
):
    """Stop a regular user from signing in; their existing sessions end at once."""
    db_user = _get_manageable_user(db, user_uuid)
    disabled = crud.disable_user(db, db_user)
    terminator.end_all_sessions(db_user.id)
    return disabled
