
import os
from datetime import datetime, timezone

from fastapi import FastAPI, Depends, HTTPException
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from sqlalchemy.orm import Session
from sqlalchemy.exc import IntegrityError

import models
import schemas
from database import Base, engine, get_db
from auth import (
    hash_password,
    verify_password,
    create_access_token,
    decode_token
)

Base.metadata.create_all(bind=engine)

app = FastAPI(title="Incubyte Event Ticket Booking API")
from fastapi.middleware.cors import CORSMiddleware

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173"
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

security = HTTPBearer(auto_error=False)


def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(security),
    db: Session = Depends(get_db)
):
    if not credentials:
        raise HTTPException(status_code=401, detail="Login required")

    payload = decode_token(credentials.credentials)

    if not payload:
        raise HTTPException(status_code=401, detail="Invalid or expired token")

    user = db.query(models.User).filter(
        models.User.id == int(payload["sub"])
    ).first()

    if not user:
        raise HTTPException(status_code=401, detail="User not found")

    return user


def admin_required(user=Depends(get_current_user)):
    if user.role != "admin":
        raise HTTPException(status_code=403, detail="Admin access required")
    return user


def event_data(event):
    return {
        "id": event.id,
        "event_code": event.event_code,
        "name": event.name,
        "venue": event.venue,
        "category": event.category,
        "date_time": event.date_time,
        "price": event.price,
        "seats_available": event.seats_available
    }


@app.get("/")
def home():
    return {"message": "Incubyte Event Booking API is running"}


# AUTHENTICATION

@app.post("/api/auth/register")
def register(data: schemas.RegisterRequest, db: Session = Depends(get_db)):
    existing = db.query(models.User).filter(
        models.User.email == data.email
    ).first()

    if existing:
        raise HTTPException(status_code=409, detail="Email already registered")

    admin_email = os.getenv("ADMIN_EMAIL", "").lower()

    user = models.User(
        name=data.name,
        email=data.email,
        password=hash_password(data.password),
        role="admin" if data.email.lower() == admin_email and admin_email else "user"
    )

    db.add(user)
    db.commit()
    db.refresh(user)

    return {
        "message": "Registration successful",
        "user_id": user.id,
        "role": user.role
    }


@app.post("/api/auth/login")
def login(data: schemas.LoginRequest, db: Session = Depends(get_db)):
    user = db.query(models.User).filter(
        models.User.email == data.email
    ).first()

    if not user or not verify_password(data.password, user.password):
        raise HTTPException(status_code=401, detail="Invalid email or password")

    return {
        "access_token": create_access_token(user.id, user.role),
        "token_type": "bearer",
        "role": user.role
    }


# EVENTS

@app.get("/api/events")
def get_events(db: Session = Depends(get_db)):
    now = datetime.now(timezone.utc).replace(tzinfo=None)

    events = db.query(models.Event).filter(
        models.Event.date_time > now
    ).all()

    return [event_data(event) for event in events]


@app.get("/api/events/search")
def search_events(
    name: str = "",
    venue: str = "",
    category: str = "",
    db: Session = Depends(get_db)
):
    now = datetime.now(timezone.utc).replace(tzinfo=None)

    query = db.query(models.Event).filter(
        models.Event.date_time > now
    )

    if name:
        query = query.filter(models.Event.name.ilike(f"%{name}%"))
    if venue:
        query = query.filter(models.Event.venue.ilike(f"%{venue}%"))
    if category:
        query = query.filter(models.Event.category.ilike(f"%{category}%"))

    return [event_data(event) for event in query.all()]


@app.post("/api/events")
def create_event(
    data: schemas.EventCreate,
    db: Session = Depends(get_db),
    admin=Depends(admin_required)
):
    event = models.Event(**data.model_dump())
    db.add(event)

    try:
        db.commit()
        db.refresh(event)
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="Event code already exists")

    return event_data(event)


@app.put("/api/events/{event_id}")
def update_event(
    event_id: int,
    data: schemas.EventCreate,
    db: Session = Depends(get_db),
    admin=Depends(admin_required)
):
    event = db.query(models.Event).filter(
        models.Event.id == event_id
    ).first()

    if not event:
        raise HTTPException(status_code=404, detail="Event not found")

    for key, value in data.model_dump().items():
        setattr(event, key, value)

    try:
        db.commit()
        db.refresh(event)
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="Event code already exists")

    return event_data(event)


@app.delete("/api/events/{event_id}")
def delete_event(
    event_id: int,
    db: Session = Depends(get_db),
    admin=Depends(admin_required)
):
    event = db.query(models.Event).filter(
        models.Event.id == event_id
    ).first()

    if not event:
        raise HTTPException(status_code=404, detail="Event not found")

    if db.query(models.Booking).filter(
        models.Booking.event_id == event_id
    ).count():
        raise HTTPException(status_code=409, detail="Event has booking records")

    db.delete(event)
    db.commit()

    return {"message": "Event deleted"}



@app.post("/api/events/{event_id}/add-seats")

@app.post("/api/events/{event_id}/add-seats")
def add_seats(
    event_id: int,
    data: schemas.AddSeatsRequest,
    db: Session = Depends(get_db),
    admin=Depends(admin_required)
):
    event = db.query(models.Event).filter(
        models.Event.id == event_id
    ).first()

    if not event:
        raise HTTPException(status_code=404, detail="Event not found")

    event.seats_available += data.seats

    db.commit()
    db.refresh(event)

    return event_data(event)


    


# BOOKINGS

@app.post("/api/events/{event_id}/book")
def book_tickets(
    event_id: int,
    data: schemas.BookingRequest,
    db: Session = Depends(get_db),
    user=Depends(get_current_user)
):
    event = db.query(models.Event).filter(
        models.Event.id == event_id
    ).with_for_update().first()

    if not event:
        raise HTTPException(status_code=404, detail="Event not found")

    now = datetime.now(timezone.utc).replace(tzinfo=None)

    if event.date_time <= now:
        raise HTTPException(status_code=400, detail="Past events cannot be booked")

    if data.tickets > event.seats_available:
        raise HTTPException(status_code=400, detail="Not enough seats available")

    total = event.price * data.tickets

    event.seats_available -= data.tickets

    booking = models.Booking(
        user_id=user.id,
        event_id=event.id,
        tickets=data.tickets,
        total_price=total,
        status="confirmed"
    )

    db.add(booking)
    db.commit()
    db.refresh(booking)

    return {
        "message": "Booking successful",
        "booking_id": booking.id,
        "tickets": booking.tickets,
        "total_price": booking.total_price
    }


@app.get("/api/bookings/me")
def my_bookings(
    db: Session = Depends(get_db),
    user=Depends(get_current_user)
):
    bookings = db.query(models.Booking).filter(
        models.Booking.user_id == user.id
    ).all()

    return [
        {
            "id": b.id,
            "event_id": b.event_id,
            "tickets": b.tickets,
            "total_price": b.total_price,
            "status": b.status,
            "booking_date": b.booking_date
        }
        for b in bookings
    ]


@app.post("/api/bookings/{booking_id}/cancel")
def cancel_booking(
    booking_id: int,
    db: Session = Depends(get_db),
    user=Depends(get_current_user)
):
    booking = db.query(models.Booking).filter(
        models.Booking.id == booking_id,
        models.Booking.user_id == user.id
    ).first()

    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found")

    if booking.status == "cancelled":
        raise HTTPException(status_code=400, detail="Booking already cancelled")

    event = db.query(models.Event).filter(
        models.Event.id == booking.event_id
    ).first()

    now = datetime.now(timezone.utc).replace(tzinfo=None)

    if not event or event.date_time <= now:
        raise HTTPException(status_code=400, detail="Cancellation period has ended")

    event.seats_available += booking.tickets
    booking.status = "cancelled"

    db.commit()

    return {"message": "Booking cancelled and seats restored"}
