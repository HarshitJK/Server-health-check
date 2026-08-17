# Server Health Check

A full-stack end-to-end project that verifies **Docker orchestration**, a **FastAPI backend**, and a **PostgreSQL database** are all working correctly together on a cloud server.

## What this project tests

| Layer | Test |
|---|---|
| Docker Compose | All 3 services build and start from a single command |
| Backend | FastAPI is reachable and returns healthy status |
| Database | PostgreSQL accepts queries; data persists across restarts |
| Frontend | React app can reach the backend from the browser |
| Volume persistence | Visitor count survives `down` + `up` cycles |

---

## Prerequisites

- Docker Engine ≥ 24 (includes Compose v2)
- Git
- Ports **8000** and **3000** open on the host

---

## Quick Start

### 1. Clone & enter the project

```bash
git clone <your-repo-url>
cd Server_health_check
```

### 2. Copy the example env file and fill in your values

```bash
cp .env.example .env
```

Edit `.env`:

```dotenv
POSTGRES_DB=healthcheck
POSTGRES_USER=healthuser
POSTGRES_PASSWORD=your_secure_password_here

# Replace with your server's public IP or domain — must be reachable from the browser
VITE_API_URL=http://<your-server-ip>:8000

# The browser-facing URL of the frontend — used by the backend for CORS
FRONTEND_ORIGIN=http://<your-server-ip>:3000
```

> **Important:** Both `VITE_API_URL` and `FRONTEND_ORIGIN` must use your **server's public IP/domain**, not Docker-internal hostnames:
> - `VITE_API_URL` is baked into the React bundle at build time — it's what the browser calls
> - `FRONTEND_ORIGIN` tells the backend which origin to allow for CORS

### 3. Build and start all services

```bash
docker compose up --build -d
```

This will:
1. Pull `postgres:16-alpine` and start the DB with a healthcheck
2. Build and start the FastAPI backend (waits for DB to be healthy)
3. Build (multi-stage) and start the nginx-served React frontend

### 4. Check that all containers are running

```bash
docker compose ps
```

Expected output — all services should show **running** / **healthy**:

```
NAME                 IMAGE               STATUS
healthcheck-db-1     postgres:16-alpine  running (healthy)
healthcheck-backend  ...                 running
healthcheck-frontend ...                 running
```

### 5. Open the dashboard

| URL | What you see |
|---|---|
| `http://<server-ip>:3000` | React dashboard with status cards |
| `http://<server-ip>:8000/docs` | FastAPI interactive Swagger UI |
| `http://<server-ip>:8000/health` | JSON liveness probe |
| `http://<server-ip>:8000/health/db` | JSON DB readiness probe |
| `http://<server-ip>:8000/visits` | JSON visit count & timestamps |

---

## Verifying volume persistence

This confirms that PostgreSQL data survives container restarts — a critical production requirement.

**Step 1:** Click **Ping** a few times on the dashboard and note the visit count (e.g. **5**).

**Step 2:** Stop and remove the containers (but **not** the volume):

```bash
docker compose down
```

**Step 3:** Bring everything back up (no rebuild needed):

```bash
docker compose up -d
```

**Step 4:** Open the dashboard again — the visit count should still be **5**, not reset to 0.

This works because `postgres_data` is a named Docker volume that persists independently of the containers.

---

## Viewing logs

```bash
# All services
docker compose logs -f

# Individual service
docker compose logs -f backend
docker compose logs -f db
docker compose logs -f frontend
```

## Stopping the project

```bash
# Stop containers, keep volumes
docker compose down

# Stop containers AND delete the volume (data loss!)
docker compose down -v
```

---

## Project Structure

```
.
├── docker-compose.yml       # Orchestrates all 3 services
├── .env.example             # Template — copy to .env
├── .gitignore
├── README.md
├── backend/
│   ├── Dockerfile           # python:3.12-slim + uvicorn
│   ├── requirements.txt
│   └── main.py              # FastAPI app with /health, /health/db, /visits
└── frontend/
    ├── Dockerfile           # Multi-stage: node:20-alpine build → nginx:alpine serve
    ├── nginx.conf           # SPA fallback config
    ├── package.json
    ├── vite.config.js
    ├── index.html
    └── src/
        ├── main.jsx
        ├── App.jsx          # Dashboard UI
        └── index.css        # Design system
```

## API Reference

| Method | Path | Description |
|---|---|---|
| `GET` | `/health` | Backend liveness — no DB required |
| `GET` | `/health/db` | DB readiness — runs `SELECT NOW()` |
| `POST` | `/visits` | Insert a visit row, return new total |
| `GET` | `/visits` | Return total count + last 5 timestamps |
