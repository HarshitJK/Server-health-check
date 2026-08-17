import { useState, useEffect, useCallback } from 'react'

// API base URL: read from Vite env var, fallback to localhost for local dev
const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:8000'

// ─── helpers ────────────────────────────────────────────────────────────────

async function safeFetch(url) {
  try {
    const res = await fetch(url)
    const data = await res.json()
    if (!res.ok) {
      // Backend returned a structured error (e.g. 503 with detail)
      const msg = data?.detail?.message || data?.detail || `HTTP ${res.status}`
      return { ok: false, data: null, error: msg }
    }
    return { ok: true, data, error: null }
  } catch (err) {
    return { ok: false, data: null, error: err.message }
  }
}

function formatTimestamp(iso) {
  try {
    return new Date(iso).toLocaleString(undefined, {
      dateStyle: 'medium',
      timeStyle: 'medium',
    })
  } catch {
    return iso
  }
}

// ─── StatusCard ─────────────────────────────────────────────────────────────

function StatusCard({ icon, iconColor, title, endpoint, status, children }) {
  const state = status === 'ok' ? 'ok' : status === 'loading' ? 'loading' : 'error'

  const badgeLabel =
    state === 'loading' ? 'Checking…' : state === 'ok' ? 'Healthy' : 'Error'

  return (
    <div className={`status-card fade-in ${state !== 'loading' ? state : ''}`}>
      <div className="card-header">
        <div className="card-icon-title">
          <div className={`card-icon ${iconColor}`}>{icon}</div>
          <div>
            <div className="card-title">{title}</div>
            <div className="card-endpoint">{endpoint}</div>
          </div>
        </div>
        <span className={`status-badge ${state}`}>
          <span className={`status-indicator ${state}`} />
          {badgeLabel}
        </span>
      </div>
      <div className="card-body">{children}</div>
    </div>
  )
}

// ─── App ────────────────────────────────────────────────────────────────────

export default function App() {
  const [healthState,   setHealthState]   = useState({ status: 'loading', data: null, error: null })
  const [dbState,       setDbState]       = useState({ status: 'loading', data: null, error: null })
  const [visitsState,   setVisitsState]   = useState({ status: 'loading', data: null, error: null })
  const [pinging,       setPinging]       = useState(false)
  const [refreshing,    setRefreshing]    = useState(false)

  // ── fetchers ──────────────────────────────────────────────────────────────

  const fetchAll = useCallback(async () => {
    setRefreshing(true)
    setHealthState(s => ({ ...s, status: 'loading' }))
    setDbState(s => ({ ...s, status: 'loading' }))
    setVisitsState(s => ({ ...s, status: 'loading' }))

    const [health, db, visits] = await Promise.all([
      safeFetch(`${API_BASE}/health`),
      safeFetch(`${API_BASE}/health/db`),
      safeFetch(`${API_BASE}/visits`),
    ])

    setHealthState({
      status: health.ok ? 'ok' : 'error',
      data:   health.data,
      error:  health.error,
    })
    setDbState({
      status: db.ok ? 'ok' : 'error',
      data:   db.data,
      error:  db.error,
    })
    setVisitsState({
      status: visits.ok ? 'ok' : 'error',
      data:   visits.data,
      error:  visits.error,
    })
    setRefreshing(false)
  }, [])

  const handlePing = async () => {
    setPinging(true)
    try {
      const res = await fetch(`${API_BASE}/visits`, { method: 'POST' })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      // Refresh visits after successful ping
      const v = await safeFetch(`${API_BASE}/visits`)
      setVisitsState({
        status: v.ok ? 'ok' : 'error',
        data:   v.data,
        error:  v.error,
      })
    } catch (err) {
      setVisitsState(s => ({ ...s, status: 'error', error: err.message }))
    } finally {
      setPinging(false)
    }
  }

  // ── on mount ──────────────────────────────────────────────────────────────
  useEffect(() => {
    fetchAll()
  }, [fetchAll])

  // ── derived ───────────────────────────────────────────────────────────────
  const totalVisits  = visitsState.data?.total_visits ?? '—'
  const recentVisits = visitsState.data?.recent_visits ?? []

  return (
    <div className="app">
      {/* ── HEADER ── */}
      <header className="header">
        <div className="header-badge">Live Dashboard</div>
        <h1>Server Health Check</h1>
        <p className="subtitle">End-to-end verification: Docker · FastAPI · PostgreSQL</p>
        <p className="api-url">API → <span>{API_BASE}</span></p>
      </header>

      {/* ── MAIN ── */}
      <main className="main">

        {/* Refresh button */}
        <div className="actions-bar">
          <button
            id="refresh-btn"
            className="refresh-btn"
            onClick={fetchAll}
            disabled={refreshing}
            aria-label="Refresh all health checks"
          >
            <span className={refreshing ? 'spin' : ''}>↺</span>
            {refreshing ? 'Refreshing…' : 'Refresh All'}
          </button>
        </div>

        {/* Status cards */}
        <div className="cards-grid">

          {/* Backend health */}
          <StatusCard
            icon="⚡"
            iconColor="blue"
            title="Backend"
            endpoint="GET /health"
            status={healthState.status}
          >
            {healthState.status === 'loading' && 'Contacting backend…'}
            {healthState.status === 'ok' && (
              <>Service: <code>{healthState.data?.service}</code></>
            )}
            {healthState.status === 'error' && (
              <span className="error-msg">⚠ {healthState.error}</span>
            )}
          </StatusCard>

          {/* DB health */}
          <StatusCard
            icon="🗄️"
            iconColor="green"
            title="Database"
            endpoint="GET /health/db"
            status={dbState.status}
          >
            {dbState.status === 'loading' && 'Running DB query…'}
            {dbState.status === 'ok' && (
              <>DB time: <code>{dbState.data?.db_time}</code></>
            )}
            {dbState.status === 'error' && (
              <span className="error-msg">⚠ {dbState.error}</span>
            )}
          </StatusCard>

          {/* Visits API */}
          <StatusCard
            icon="📊"
            iconColor="purple"
            title="Visits API"
            endpoint="GET /visits"
            status={visitsState.status}
          >
            {visitsState.status === 'loading' && 'Fetching visit data…'}
            {visitsState.status === 'ok' && (
              <>Total visits tracked: <code>{visitsState.data?.total_visits}</code></>
            )}
            {visitsState.status === 'error' && (
              <span className="error-msg">⚠ {visitsState.error}</span>
            )}
          </StatusCard>
        </div>

        {/* Visits panel */}
        <div className="visits-panel fade-in">
          <div className="visits-header">
            <div className="visits-title-group">
              <span className="visits-title">Visit Counter</span>
              <span className="visits-subtitle">
                Persisted in PostgreSQL · survives container restarts
              </span>
            </div>

            <div className="counter-row">
              <div className="counter-box">
                <div className="counter-value">{totalVisits}</div>
                <div className="counter-label">Total Visits</div>
              </div>

              <button
                id="ping-btn"
                className="ping-btn"
                onClick={handlePing}
                disabled={pinging || visitsState.status === 'loading'}
                aria-label="Ping — record a new visit"
              >
                {pinging
                  ? <><span className="spinner" /> Pinging…</>
                  : <>📡 Ping</>
                }
              </button>
            </div>
          </div>

          {/* Recent timestamps */}
          <div className="recent-label">Last 5 visits</div>
          {recentVisits.length === 0 ? (
            <div className="no-visits">
              No visits yet — click <strong>Ping</strong> to record the first one!
            </div>
          ) : (
            <div className="visits-list">
              {recentVisits.map((ts, i) => (
                <div key={ts + i} className="visit-item">
                  <span className="visit-dot" />
                  {formatTimestamp(ts)}
                </div>
              ))}
            </div>
          )}
        </div>
      </main>

      {/* ── FOOTER ── */}
      <footer className="footer">
        Server Health Check · Docker + FastAPI + PostgreSQL + React
      </footer>
    </div>
  )
}
