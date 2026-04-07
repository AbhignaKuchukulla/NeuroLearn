import React, { useEffect, useState } from 'react'
import { getDashboard } from '../api'

export default function Dashboard() {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let mounted = true
    getDashboard()
      .then((d) => {
        if (mounted) setData(d)
      })
      .catch(() => {})
      .finally(() => mounted && setLoading(false))
    return () => (mounted = false)
  }, [])

  if (loading) return <div>Loading dashboard...</div>

  const recentSessions = data?.recent_sessions || []
  const contentList = data?.content_list || []

  return (
    <div className="app-main">
      <header className="page-header">
        <h1 className="page-title"><i className="fas fa-th-large icon-inline"></i> Your learning dashboard</h1>
        <p className="page-subtitle">Track focus patterns and recommendations. <a href="/progress"><i className="fas fa-chart-line icon-inline"></i> View detailed progress →</a></p>
      </header>

      <section className="stats-grid" aria-label="Overview stats">
        <article className="stat-card">
          <span className="stat-icon"><i className="fas fa-tachometer-alt"></i></span>
          <span className="stat-value">{data?.base_reading_speed ? Math.round(data.base_reading_speed) : '—'}</span>
          <span className="stat-label">Reading speed (wpm)</span>
        </article>
        <article className="stat-card">
          <span className="stat-icon"><i className="fas fa-star"></i></span>
          <span className="stat-value">{data?.gamification?.points || 0}</span>
          <span className="stat-label">Points</span>
        </article>
        <article className="stat-card">
          <span className="stat-icon"><i className="fas fa-fire"></i></span>
          <span className="stat-value">{data?.gamification?.streak_days || 0}</span>
          <span className="stat-label">Day streak</span>
        </article>
        <article className="stat-card">
          <span className="stat-icon"><i className="fas fa-level-up-alt"></i></span>
          <span className="stat-value">Level {data?.gamification?.level || 1}</span>
          <span className="stat-label">Level</span>
        </article>
        <article className="stat-card">
          <span className="stat-icon"><i className="fas fa-book"></i></span>
          <span className="stat-value">{contentList.length}</span>
          <span className="stat-label">Study materials</span>
        </article>
      </section>

      <section className="card mb-2">
        <header className="card-header"><i className="fas fa-clock icon-left"></i> Time spent per session</header>
        <div className="card-body">
          <div className="chart-container chart-container-sm">
            <canvas id="dashboard-focus-chart" aria-label="Time spent per study session"></canvas>
          </div>
          <p id="dashboard-focus-caption" className="chart-caption text-muted">Duration of each study session in minutes. End a session from the study page to record time.</p>
          <div id="dashboard-focus-empty" className="chart-empty text-muted text-center py-3" hidden>
            No session data yet. Start a study session from <a href="/content">Content</a> and end it to see time here.
          </div>
        </div>
      </section>

      <section className="card">
        <header className="card-header"><i className="fas fa-book-reader icon-left"></i> Recent study sessions</header>
        <div className="card-body">
          <div className="card-body-list">
            {recentSessions.length ? (
              recentSessions.map((s) => (
                <div key={s.id} className="list-item">
                  <span>Session #{s.id}</span>
                  <span className="text-muted">{(s.started_at || '').slice(0, 19)}</span>
                  <span className="text-muted" style={{ fontSize: '0.85rem' }}>Idle {Math.round(s.idle_seconds || 0)}s · {s.tab_switches || 0} tab switch{s.tab_switches === 1 ? '' : 'es'}</span>
                </div>
              ))
            ) : (
              <div className="list-item list-item-empty text-muted text-center">No sessions yet. Start studying from <a href="/content">Content</a>.</div>
            )}
          </div>
        </div>
      </section>

      {/* Expose sessions JSON for legacy dashboard.js to consume */}
      <script type="application/json" id="dashboard-sessions-data">{JSON.stringify(recentSessions)}</script>
    </div>
  )
}
