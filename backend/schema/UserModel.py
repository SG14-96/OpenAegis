from pydantic import BaseModel, Field, field_validator
from typing import Optional

# Full User model with all fields, including optional ones
class UserBase(BaseModel):
    user_uuid: str
    username: str
    email: Optional[str] = None
    full_name: Optional[str] = None
    disabled: Optional[bool] = False
    isSuperUser: Optional[bool] = False


class UserCreate(BaseModel):
    """Body of POST /api/v1/admin/users/ — an admin creating an account."""
    username: str = Field(min_length=1, max_length=64)
    email: Optional[str] = None
    full_name: Optional[str] = None
    # Same rule as the first-run admin (schema/setup.py).
    password: str = Field(min_length=8, max_length=128)
    # Whether the new account is an administrator itself.
    isSuperUser: bool = False

    @field_validator("username")
    @classmethod
    def _strip_username(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("Username cannot be blank.")
        return v

    @field_validator("email", "full_name")
    @classmethod
    def _blank_to_none(cls, v: Optional[str]) -> Optional[str]:
        # The form sends "" for fields left empty; store those as NULL so
        # two users without an email don't collide on the unique index.
        if v is None:
            return None
        v = v.strip()
        return v or None


class UserUpdate(BaseModel):
    username: Optional[str] = None
    email: Optional[str] = None
    full_name: Optional[str] = None
    disabled: Optional[bool] = None


class UserPasswordUpdate(BaseModel):
    """PUT /api/v1/users/me/password — changing your own password."""
    current_password: str
    new_password: str = Field(min_length=8, max_length=128)


class AdminPasswordReset(BaseModel):
    """
    PUT /api/v1/admin/users/{uuid}/password — an admin setting someone
    else's password. No current password: the admin doesn't know it.
    """
    new_password: str = Field(min_length=8, max_length=128)


class User(UserBase):
    isSuperUser: bool

    class Config:
        from_attributes = True


class Token(BaseModel):
    access_token: str
    token_type: str
    refresh_token: Optional[str] = None


class TokenData(BaseModel):
    username: Optional[str] = None