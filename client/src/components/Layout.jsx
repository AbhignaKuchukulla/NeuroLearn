import React, { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'

export default function Layout({ children }) {
  const [user, setUser] = useState(null)
  const nav = useNavigate()

  useEffect(() => {
    let mounted = true
    fetch('/api/whoami', { credentials: 'include' })
      .then((r) => r.json().then((j) => ({ status: r.status, body: j })))
      .then((res) => {
        if (!mounted) return
        if (res.status === 200 && res.body && res.body.ok) setUser(res.body.user)
        else setUser(null)
      })
      .catch(() => mounted && setUser(null))
    return () => (mounted = false)
  }, [])

  function handleLogout(e) {
    e.preventDefault()
    fetch('/logout', { method: 'GET', credentials: 'include' }).finally(() => {
      setUser(null)
      nav('/login')
    })
  }

  return (
    <div className="app-layout">
      <header className="app-header">
        <div className="app-header-inner">
          <Link to="/" className="app-brand"><i className="fas fa-brain" /> Neuro<span>Learn</span></Link>
          <nav className="app-nav">
            <Link to="/dashboard" className="btn btn-ghost btn-sm">Dashboard</Link>
            <Link to="/learn" className="btn btn-ghost btn-sm">Learn</Link>
            <Link to="/content" className="btn btn-ghost btn-sm">Content</Link>
            {user ? (
              <>
                <Link to="/progress" className="btn btn-ghost btn-sm">Progress</Link>
                <a href="/logout" onClick={handleLogout} className="btn btn-ghost btn-sm">Log out</a>
              </>
            ) : (
              <>
                <Link to="/login" className="btn btn-ghost btn-sm">Log in</Link>
                <Link to="/register" className="btn btn-primary btn-sm">Get started</Link>
              </>
            )}
          </nav>
        </div>
      </header>

      <main className="app-main">
        <div className="app-container">{children}</div>
      </main>

      <footer className="app-footer">
        <div className="app-footer-inner">
          <p className="app-footer-text">© NeuroLearn</p>
        </div>
      </footer>
    </div>
  )
}
