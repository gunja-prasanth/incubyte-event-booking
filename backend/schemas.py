
from pydantic import BaseModel, EmailStr, Field
from datetime import datetime


class RegisterRequest(BaseModel):
    name: str
    email: EmailStr
    password: str = Field(min_length=8)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class EventCreate(BaseModel):
    event_code: str
    name: str
    venue: str
    category: str
    date_time: datetime
    price: float = Field(ge=0)
    seats_available: int = Field(ge=0)


class BookingRequest(BaseModel):
    tickets: int = Field(ge=1)


class AddSeatsRequest(BaseModel):
    seats: int = Field(ge=1)

class AddSeatsRequest(BaseModel):
    seats: int = Field(ge=1)