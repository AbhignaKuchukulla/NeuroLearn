import React, { useEffect, useRef, useState } from 'react'

function ensureChartJs() {
  return new Promise((resolve, reject) => {
    if (typeof window !== 'undefined' && window.Chart) return resolve(window.Chart)
    const existing = document.querySelector('script[data-chartjs]')
    if (existing) {
      existing.addEventListener('load', () => resolve(window.Chart))
      existing.addEventListener('error', () => reject(new Error('Chart.js failed to load')))
      return
    }
    const s = document.createElement('script')
    s.setAttribute('data-chartjs', 'true')
    s.src = 'https://cdn.jsdelivr.net/npm/chart.js@4.4.1/dist/chart.umd.min.js'
    s.onload = () => resolve(window.Chart)
    s.onerror = () => reject(new Error('Chart.js failed to load'))
    document.head.appendChild(s)
  })
}

export default function Progress() {
  const [data, setData] = useState(null)
  const chartQuizRef = useRef(null)
  const chartFocusRef = useRef(null)
  const chartSessionsRef = useRef(null)

  useEffect(() => {
    async function load() {
      const res = await fetch('/api/progress', { credentials: 'include' })
      const j = await res.json()
      if (j && j.ok) setData(j)
    }
    load()
  }, [])

  useEffect(() => {
    if (!data) return
    let cancelled = false
    async function draw() {
      try {
        const ChartLib = await ensureChartJs()
        if (cancelled) return
        // Quiz performance chart
        if (chartQuizRef.current) {
          const ctx = chartQuizRef.current.getContext('2d')
          const rev = (data.recent_performance || []).slice().reverse()
          new ChartLib(ctx, {
            type: 'line',
            data: {
              labels: rev.map((p, i) => `#${i + 1}`),
              datasets: [{
                label: 'Score',
                data: rev.map(p => Number(p.score) || 0),
                borderColor: 'rgb(13,148,136)',
                backgroundColor: 'rgba(13,148,136,0.1)',
                fill: true,
                tension: 0.2,
              }]
            },
            options: { responsive: true, maintainAspectRatio: true, aspectRatio: 2 }
          })
        }

        if (chartFocusRef.current) {
          const ctx = chartFocusRef.current.getContext('2d')
          const sessions = (data.recent_sessions || []).slice(0, 10)
          new ChartLib(ctx, {
            type: 'bar',
            data: {
              labels: sessions.map((s, i) => `Session ${i + 1}`),
              datasets: [
                { label: 'Idle (s)', data: sessions.map(s => Number(s.idle_seconds) || 0), backgroundColor: 'rgba(245,158,11,0.7)' },
                { label: 'Tab switches', data: sessions.map(s => Number(s.tab_switches) || 0), backgroundColor: 'rgba(13,148,136,0.7)' },
              ]
            },
            options: { responsive: true, maintainAspectRatio: true, aspectRatio: 2 }
          })
        }

        if (chartSessionsRef.current) {
          const ctx = chartSessionsRef.current.getContext('2d')
          const byDay = {}
          ;(data.recent_sessions || []).forEach(s => {
            const d = (s.started_at || '').slice(0, 10)
            if (d) byDay[d] = (byDay[d] || 0) + 1
          })
          const days = Object.keys(byDay).sort().slice(-7)
          new ChartLib(ctx, { type: 'bar', data: { labels: days.length ? days : ['No data'], datasets: [{ label: 'Sessions', data: days.map(d => byDay[d] || 0), backgroundColor: 'rgba(13,148,136,0.7)' }] }, options: { responsive: true, maintainAspectRatio: true, aspectRatio: 2 } })
        }
      } catch (e) {
        console.warn('Could not load Chart.js for progress charts', e)
      }
    }
    draw()
    return () => { cancelled = true }
  }, [data])

  return (
    <main className="app-main">
      <header className="page-header">
        <h1 className="page-title">Progress & analytics</h1>
        <p className="page-subtitle">Learning patterns, session focus, and quiz performance.</p>
      </header>

      <section className="stats-grid progress-stats" aria-label="Overview">
        <article className="stat-card stat-card-points">
          <span className="stat-value">{(data && data.gamification && data.gamification.points) || 0}</span>
          <span className="stat-label">Total points</span>
        </article>
        <article className="stat-card stat-card-streak">
          <span className="stat-value">{(data && data.gamification && data.gamification.streak_days) || 0}</span>
          <span className="stat-label">Day streak</span>
        </article>
        <article className="stat-card stat-card-level">
          <span className="stat-value">Level {(data && data.gamification && data.gamification.level) || 1}</span>
          <span className="stat-label">Level</span>
        </article>
        <article className="stat-card stat-card-materials">
          <span className="stat-value">{(data && data.content_list && data.content_list.length) || 0}</span>
          <span className="stat-label">Materials</span>
        </article>
      </section>

      <div className="progress-charts">
        <section className="card mb-2">
          <header className="card-header"><i className="fas fa-chart-area icon-left"></i> Quiz performance trend</header>
          <div className="card-body">
            <div className="chart-container chart-container-sm">
              <canvas id="chart-quiz-performance" ref={chartQuizRef} aria-label="Quiz score over time" />
            </div>
            <p className="chart-caption text-muted">Score per quiz attempt (1 = correct, 0 = incorrect). Recent attempts on the right.</p>
          </div>
        </section>

        <section className="card mb-2">
          <header className="card-header"><i className="fas fa-crosshairs icon-left"></i> Focus & attention per session</header>
          <div className="card-body">
            <div className="chart-container chart-container-sm">
              <canvas id="chart-focus" ref={chartFocusRef} aria-label="Idle time and tab switches per session" />
            </div>
            <p className="chart-caption text-muted">Idle seconds and tab switches from your last study sessions. Lower values indicate better focus.</p>
          </div>
        </section>

        <section className="card mb-2">
          <header className="card-header"><i className="fas fa-calendar-alt icon-left"></i> Sessions over time</header>
          <div className="card-body">
            <div className="chart-container chart-container-sm">
              <canvas id="chart-sessions" ref={chartSessionsRef} aria-label="Study sessions per day" />
            </div>
            <p className="chart-caption text-muted">Number of study sessions per day (last 7 days).</p>
          </div>
        </section>
      </div>

      <section className="card mb-2">
        <header className="card-header"><i className="fas fa-history icon-left"></i> Recent sessions</header>
        <div className="card-body card-body-table-wrap">
          {data && data.recent_sessions && data.recent_sessions.length ? (
            <table className="data-table" aria-label="Recent sessions">
              <thead>
                <tr>
                  <th>Session</th>
                  <th>Started</th>
                  <th>Idle (s)</th>
                  <th>Tab switches</th>
                </tr>
              </thead>
              <tbody>
                {data.recent_sessions.map(s => (
                  <tr key={s.id}>
                    <td>#{s.id}</td>
                    <td>{(s.started_at || '').slice(0,16) || '—'}</td>
                    <td>{s.idle_seconds || 0}</td>
                    <td>{s.tab_switches || 0}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="text-muted text-center py-2">No sessions yet. Start a study session from Content.</p>
          )}
        </div>
      </section>

      <section className="card mb-2">
        <header className="card-header">Recent performance (quiz attempts)</header>
        <div className="card-body card-body-table-wrap">
          {data && data.recent_performance && data.recent_performance.length ? (
            <table className="data-table" aria-label="Recent performance">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Type</th>
                  <th>Score</th>
                </tr>
              </thead>
              <tbody>
                {data.recent_performance.map((p, i) => (
                  <tr key={i}>
                    <td>{(p.created_at || '').slice(0,16) || '—'}</td>
                    <td>{p.activity_type || 'quiz'}</td>
                    <td>{`${Math.round((p.score || 0) * 100)}%`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="text-muted text-center py-2">No performance data yet. Complete quizzes on the Learn page.</p>
          )}
        </div>
      </section>

      <p className="mt-2"><a href="/dashboard" className="btn btn-primary"><i className="fas fa-th-large icon-left"></i> Back to dashboard</a></p>
    </main>
  )
}
