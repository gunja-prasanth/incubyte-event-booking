
import { useEffect, useState } from "react";
import {
  CalendarDays, Ticket, Search, LogOut, User,
  LayoutDashboard, Plus, X, RefreshCw, ShieldCheck
} from "lucide-react";
import "./App.css";

const API = "http://127.0.0.1:8000";

async function api(path, method = "GET", body = null, token = null) {
  const headers = {};
  if (body) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;

  const response = await fetch(`${API}${path}`, {
    method,
    headers,
    ...(body ? { body: JSON.stringify(body) } : {})
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(
      data.detail || data.message || `Request failed (${response.status})`
    );
  }
  return data;
}

function App() {
  const [token, setToken] = useState(
    () => localStorage.getItem("incubyte_token") || ""
  );
  const [role, setRole] = useState(
    () => localStorage.getItem("incubyte_role") || "user"
  );
  const [page, setPage] = useState("events");
  const [events, setEvents] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");
  const [quantities, setQuantities] = useState({});
  const [authMode, setAuthMode] = useState("login");
  const [authForm, setAuthForm] = useState({
    name: "", email: "", password: ""
  });
  const [eventForm, setEventForm] = useState({
    event_code: "",
    name: "",
    venue: "",
    category: "conference",
    date_time: "",
    price: "",
    seats_available: ""
  });

  const isAdmin = role === "admin";

  async function loadEvents() {
    try {
      const data = await api("/api/events");
      setEvents(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err.message);
    }
  }

  async function loadBookings() {
    if (!token) return;
    try {
      const data = await api("/api/bookings/me", "GET", null, token);
      setBookings(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    loadEvents();
  }, []);

  useEffect(() => {
    if (token) {
      loadBookings();
    }
  }, [token]);

  function showSuccess(message) {
    setError("");
    setSuccess(message);
  }

  function logout() {
    localStorage.removeItem("incubyte_token");
    localStorage.removeItem("incubyte_role");
    setToken("");
    setRole("user");
    setBookings([]);
    setPage("events");
    setSuccess("You have logged out.");
  }

  async function handleAuth(e) {
    e.preventDefault();
    setError("");
    setSuccess("");
    setLoading(true);

    try {
      if (authMode === "register") {
        await api("/api/auth/register", "POST", {
          name: authForm.name,
          email: authForm.email,
          password: authForm.password
        });
      }

      let data;

      try {
        data = await api("/api/auth/login", "POST", {
          email: authForm.email,
          password: authForm.password
        });
      } catch (firstError) {
        // Some FastAPI login endpoints use OAuth2 form fields.
        if (!firstError.message.includes("422")) throw firstError;

        const response = await fetch(`${API}/api/auth/login`, {
          method: "POST",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded"
          },
          body: new URLSearchParams({
            username: authForm.email,
            password: authForm.password
          })
        });

        data = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(data.detail || "Login failed");
        }
      }

      const accessToken =
        data.access_token || data.token || data.accessToken;

      if (!accessToken) {
        throw new Error(
          "Login succeeded but no access token was returned. Check the login API response."
        );
      }

      let detectedRole =
        data.role || data.user?.role || "user";

      try {
        const payload = JSON.parse(
          atob(accessToken.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))
        );
        detectedRole = data.role || data.user?.role || payload.role || detectedRole;
      } catch {
        // Keep the role returned by the API.
      }

      localStorage.setItem("incubyte_token", accessToken);
      localStorage.setItem("incubyte_role", detectedRole);
      setToken(accessToken);
      setRole(detectedRole);
      showSuccess(
        authMode === "register"
          ? "Account created and login successful!"
          : "Welcome back!"
      );
      setPage("events");
      await loadEvents();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function bookTickets(event) {
    if (!token) {
      setError("Please log in before booking tickets.");
      setPage("login");
      return;
    }

    const quantity = Number(quantities[event.id] || 1);

    if (!Number.isInteger(quantity) || quantity < 1) {
      setError("Enter a valid ticket quantity.");
      return;
    }

    setLoading(true);
    setError("");

    try {
      const result = await api(
        `/api/events/${event.id}/book`,
        "POST",
        { tickets: quantity },
        token
      );

      showSuccess(
        `Booking successful! Booking #${result.booking_id}. Total: ₹${result.total_price}`
      );
      await loadEvents();
      await loadBookings();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function cancelBooking(id) {
    if (!window.confirm("Are you sure you want to cancel this booking?")) return;

    setLoading(true);
    try {
      const result = await api(
        `/api/bookings/${id}/cancel`,
        "POST",
        {},
        token
      );
      showSuccess(result.message || "Booking cancelled.");
      await loadBookings();
      await loadEvents();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function createEvent(e) {
    e.preventDefault();
    setLoading(true);

    try {
      const body = {
        ...eventForm,
        price: Number(eventForm.price),
        seats_available: Number(eventForm.seats_available)
      };

      await api("/api/events", "POST", body, token);
      showSuccess("Event created successfully.");
      setEventForm({
        event_code: "",
        name: "",
        venue: "",
        category: "conference",
        date_time: "",
        price: "",
        seats_available: ""
      });
      await loadEvents();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function deleteEvent(id) {
    if (!window.confirm("Delete this event?")) return;

    try {
      await api(`/api/events/${id}`, "DELETE", null, token);
      showSuccess("Event deleted successfully.");
      await loadEvents();
    } catch (err) {
      setError(err.message);
    }
  }

  async function addSeats(id) {
    const seats = Number(window.prompt("How many seats should be added?"));
    if (!Number.isInteger(seats) || seats < 1) return;

    try {
      await api(`/api/events/${id}/add-seats`, "POST", { seats }, token);
      showSuccess("Seats added successfully.");
      await loadEvents();
    } catch (err) {
      setError(err.message);
    }
  }

  const filteredEvents = events.filter(event => {
    const query = search.toLowerCase();
    const matchesSearch =
      [event.name, event.venue, event.category, event.event_code]
        .some(value => String(value || "").toLowerCase().includes(query));

    return matchesSearch &&
      (category === "all" || event.category === category);
  });

  function renderAuth() {
    return (
      <div className="auth-page">
        <form className="auth-card" onSubmit={handleAuth}>
          <div className="brand-icon"><Ticket size={30} /></div>
          <h1>{authMode === "login" ? "Welcome back" : "Create account"}</h1>
          <p>Access your event booking account.</p>

          {authMode === "register" && (
            <label>
              Full name
              <input required value={authForm.name}
                onChange={e => setAuthForm({...authForm, name:e.target.value})}
                placeholder="Your name" />
            </label>
          )}

          <label>
            Email address
            <input type="email" required value={authForm.email}
              onChange={e => setAuthForm({...authForm, email:e.target.value})}
              placeholder="you@example.com" />
          </label>

          <label>
            Password
            <input type="password" required minLength={6}
              value={authForm.password}
              onChange={e => setAuthForm({...authForm, password:e.target.value})}
              placeholder="Enter password" />
          </label>

          <button className="primary-btn" disabled={loading}>
            {loading ? "Please wait..." :
              authMode === "login" ? "Sign in" : "Create account"}
          </button>

          <p className="switch-auth">
            {authMode === "login" ? "New here?" : "Already registered?"}
            <button type="button" className="text-btn"
              onClick={() => setAuthMode(authMode === "login" ? "register" : "login")}>
              {authMode === "login" ? "Create account" : "Sign in"}
            </button>
          </p>
        </form>
      </div>
    );
  }

  return (
    <div className="app">
      <header className="topbar">
        <a className="brand" href="#" onClick={e => {e.preventDefault(); setPage("events");}}>
          <span className="brand-icon"><Ticket size={23}/></span>
          <span>Event<span className="brand-accent">Sphere</span></span>
        </a>

        <nav>
          <button className={page === "events" ? "nav-active" : ""}
            onClick={() => setPage("events")}>
            <CalendarDays size={17}/> Events
          </button>

          {token && (
            <button className={page === "bookings" ? "nav-active" : ""}
              onClick={() => {setPage("bookings"); loadBookings();}}>
              <Ticket size={17}/> My Bookings
            </button>
          )}

          {isAdmin && (
            <button className={page === "admin" ? "nav-active" : ""}
              onClick={() => setPage("admin")}>
              <ShieldCheck size={17}/> Admin
            </button>
          )}
        </nav>

        <div className="account">
          {token ? (
            <>
              <span className="user-label"><User size={16}/> {isAdmin ? "Admin" : "Account"}</span>
              <button className="logout-btn" onClick={logout}>
                <LogOut size={16}/> Logout
              </button>
            </>
          ) : (
            <>
              <button className="login-link"
                onClick={() => {setAuthMode("login"); setPage("login");}}>
                Login
              </button>
              <button className="small-primary"
                onClick={() => {setAuthMode("register"); setPage("login");}}>
                Register
              </button>
            </>
          )}
        </div>
      </header>

      <main className="main-content">
        {error && <div className="alert error"><X size={18}/>{error}
          <button onClick={() => setError("")}>×</button></div>}
        {success && <div className="alert success">{success}
          <button onClick={() => setSuccess("")}>×</button></div>}

        {page === "login" && renderAuth()}

        {page === "events" && (
          <>
            <section className="hero">
              <div>
                <span className="eyebrow">YOUR NEXT EXPERIENCE STARTS HERE</span>
                <h1>Discover events.<br/><span>Make memories.</span></h1>
                <p>Find your next great experience and reserve your tickets.</p>
                <button className="hero-btn" onClick={() =>
                  document.getElementById("event-list")?.scrollIntoView({behavior:"smooth"})}>
                  Explore events <CalendarDays size={17}/>
                </button>
              </div>
              <div className="hero-art"><Ticket size={110}/></div>
            </section>

            <section className="events-section" id="event-list">
              <div className="section-heading">
                <div>
                  <span className="eyebrow">WHAT'S HAPPENING</span>
                  <h2>Upcoming events</h2>
                  <p>Explore and book your next experience.</p>
                </div>
                <button className="refresh-btn" onClick={loadEvents}>
                  <RefreshCw size={16}/> Refresh
                </button>
              </div>

              <div className="filters">
                <div className="search-box">
                  <Search size={18}/>
                  <input placeholder="Search events, venues..."
                    value={search} onChange={e => setSearch(e.target.value)}/>
                </div>
                <select value={category} onChange={e => setCategory(e.target.value)}>
                  <option value="all">All categories</option>
                  {[...new Set(events.map(e => e.category).filter(Boolean))].map(c =>
                    <option key={c} value={c}>{c}</option>
                  )}
                </select>
              </div>

              <div className="event-grid">
                {filteredEvents.map(event => {
                  const started = new Date(event.date_time) <= new Date();
                  const unavailable = event.seats_available <= 0 || started;

                  return (
                    <article className="event-card" key={event.id}>
                      <div className="event-cover">
                        <span className="category-tag">{event.category}</span>
                        <CalendarDays size={42}/>
                        <span className="event-code">{event.event_code}</span>
                      </div>
                      <div className="event-info">
                        <h3>{event.name}</h3>
                        <p className="venue">{event.venue}</p>
                        <p className="event-date">
                          {new Date(event.date_time).toLocaleString()}
                        </p>
                        <div className="event-meta">
                          <strong>₹{event.price}</strong>
                          <span>{event.seats_available} seats left</span>
                        </div>
                        <div className="booking-controls">
                          <input type="number" min="1"
                            max={event.seats_available || 1}
                            value={quantities[event.id] || 1}
                            onChange={e => setQuantities({
                              ...quantities, [event.id]: e.target.value
                            })}/>
                          <button disabled={loading || unavailable}
                            onClick={() => bookTickets(event)}>
                            {started ? "Event started" :
                              unavailable ? "Sold out" : "Book tickets"}
                          </button>
                        </div>
                        {isAdmin && (
                          <div className="admin-actions">
                            <button onClick={() => addSeats(event.id)}>+ Add seats</button>
                            <button className="danger-btn"
                              onClick={() => deleteEvent(event.id)}>Delete</button>
                          </div>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>

              {filteredEvents.length === 0 &&
                <div className="empty-state">
                  <CalendarDays size={40}/>
                  <h3>No events found</h3>
                  <p>Try another search or category.</p>
                </div>
              }
            </section>
          </>
        )}

        {page === "bookings" && (
          <section className="content-section">
            <span className="eyebrow">YOUR ACCOUNT</span>
            <h1>My bookings</h1>
            <p>Review your reservations and booking status.</p>

            {bookings.length === 0 ? (
              <div className="empty-state">
                <Ticket size={40}/><h3>No bookings yet</h3>
                <button className="primary-btn" onClick={() => setPage("events")}>
                  Explore events
                </button>
              </div>
            ) : (
              <div className="booking-list">
                {bookings.map(booking => (
                  <article className="booking-card" key={booking.id}>
                    <div>
                      <span className="eyebrow">BOOKING #{booking.id}</span>
                      <h3>Event ID: {booking.event_id}</h3>
                      <p>{booking.tickets} tickets · ₹{booking.total_price}</p>
                      <span className={`status ${booking.status}`}>
                        {booking.status}
                      </span>
                    </div>
                    {booking.status === "confirmed" && (
                      <button className="danger-btn"
                        disabled={loading}
                        onClick={() => cancelBooking(booking.id)}>
                        Cancel booking
                      </button>
                    )}
                  </article>
                ))}
              </div>
            )}
          </section>
        )}

        {page === "admin" && isAdmin && (
          <section className="content-section">
            <span className="eyebrow">MANAGEMENT</span>
            <h1>Admin dashboard</h1>
            <p>Create events and manage available seats.</p>

            <form className="event-form" onSubmit={createEvent}>
              <h2><Plus size={20}/> Create new event</h2>
              {[
                ["event_code", "Event code"],
                ["name", "Event name"],
                ["venue", "Venue"]
              ].map(([key, label]) => (
                <label key={key}>{label}
                  <input required value={eventForm[key]}
                    onChange={e => setEventForm({...eventForm, [key]:e.target.value})}/>
                </label>
              ))}

              <label>Category
                <select value={eventForm.category}
                  onChange={e => setEventForm({...eventForm, category:e.target.value})}>
                  <option value="conference">Conference</option>
                  <option value="concert">Concert</option>
                  <option value="sports">Sports</option>
                  <option value="theatre">Theatre</option>
                </select>
              </label>

              <label>Date and time
                <input type="datetime-local" required value={eventForm.date_time}
                  onChange={e => setEventForm({...eventForm, date_time:e.target.value})}/>
              </label>

              <div className="form-row">
                <label>Ticket price
                  <input type="number" min="0" required value={eventForm.price}
                    onChange={e => setEventForm({...eventForm, price:e.target.value})}/>
                </label>
                <label>Available seats
                  <input type="number" min="1" required value={eventForm.seats_available}
                    onChange={e => setEventForm({...eventForm, seats_available:e.target.value})}/>
                </label>
              </div>

              <button className="primary-btn" disabled={loading}>
                {loading ? "Creating..." : "Create event"}
              </button>
            </form>

            <h2 className="admin-events-title">Manage existing events</h2>
            {events.map(event => (
              <div className="booking-card" key={event.id}>
                <div>
                  <h3>{event.name}</h3>
                  <p>{event.event_code} · {event.seats_available} seats</p>
                </div>
                <div className="admin-actions">
                  <button onClick={() => addSeats(event.id)}>Add seats</button>
                  <button className="danger-btn" onClick={() => deleteEvent(event.id)}>
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </section>
        )}
      </main>

      <footer>
        <span><Ticket size={17}/> EventSphere</span>
        <p>Discover. Book. Experience.</p>
      </footer>
    </div>
  );
}

export default App;
