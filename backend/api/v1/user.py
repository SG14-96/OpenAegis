from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from auth import security, sessions
from crud import crud
from schema import UserModel
from models.models import User
from dependencies import SessionTerminator, get_current_user, get_db

router = APIRouter()

"""
User-related API endpoints meant for self-service operations by the authenticated user. 
These endpoints allow users to view and update their own profile information, change their password, and manage their account status (e.g., disable or delete their account). 
Each endpoint requires the user to be authenticated, ensuring that users can only access and modify their own data.
"""

@router.get("/me", response_model=UserModel.UserBase)
def get_me(current_user: User = Depends(get_current_user)):
    return current_user


@router.put("/me", response_model=UserModel.UserBase)
def update_me(user: UserModel.UserUpdate, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """
    Edit your own name, username and email. This is how admins edit their
    own account too — the admin endpoints won't touch an admin account.
    """
    conflict = crud.find_identity_conflict(db, username=user.username, email=user.email, exclude_user_id=current_user.id)
    if conflict:
        raise HTTPException(status_code=400, detail=conflict)
    # Your own account status isn't yours to change here; admins handle that.
    changes = user.model_copy(update={"disabled": None})
    return crud.update_user(db, current_user, changes)


@router.put("/me/password", response_model=UserModel.Token)
def update_me_password(
    password_update: UserModel.UserPasswordUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    terminator: SessionTerminator = Depends(),
):
    """
    Change your own password. Ends every session — this one included — and
    returns the token pair of a fresh session, so the browser that made the
    change stays signed in while every other device is signed out.
    """
    if not security.verify_password(password_update.current_password, current_user.hashed_password):
        raise HTTPException(status_code=400, detail="Current password is incorrect.")
    if password_update.new_password == password_update.current_password:
        raise HTTPException(status_code=400, detail="The new password must be different from the current one.")

    crud.update_user_password(db, current_user, password_update.new_password)
    terminator.end_all_sessions(current_user.id)
    return sessions.start_session(db, current_user)


def _ensure_not_last_admin(db: Session, user: User, action: str) -> None:
    """
    Refuse to let the only remaining admin delete or disable themselves:
    nobody would be left to manage users or the alarm, and with accounts
    still in the database the setup wizard can't create a new admin.
    """
    if user.isSuperUser and crud.count_other_active_admins(db, exclude_user_id=user.id) == 0:
        raise HTTPException(
            status_code=409,
            detail={
                "error": "last_admin",
                "reason": (
                    f"You're the only administrator, so you can't {action} your account yet. "
                    "Make another user an administrator first: under Settings › Other Accounts, "
                    "choose Make Admin on an existing user, or add a new user with Administrator ticked."
                ),
            },
        )


@router.delete("/me")
def delete_me(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    terminator: SessionTerminator = Depends(),
):
    """Delete your own account and end all its sessions (409 if you're the last admin)."""
    _ensure_not_last_admin(db, current_user, "delete")
    terminator.end_all_sessions(current_user.id)
    crud.delete_user(db, current_user)
    return {"deleted": True}


@router.patch("/me/disable")
def disable_me(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    terminator: SessionTerminator = Depends(),
):
    """
    Disable your own account and end all its sessions (409 if you're the
    last admin). Only an admin can re-enable it.
    """
    _ensure_not_last_admin(db, current_user, "disable")
    crud.disable_user(db, current_user)
    terminator.end_all_sessions(current_user.id)
    return {"disabled": True}
