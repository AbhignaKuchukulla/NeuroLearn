import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import api from '../api'

export default function Login() {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(false)
  const navigate = useNavigate()

  async function handleSubmit(e) {
    e.preventDefault()
    setError(null)
    setLoading(true)
    try {
      const res = await api.login(username, password)
      setLoading(false)
      if (res && res.status === 401) {
        setError('Login required')
        return
      }
      if (!res || res.ok === false) {
        setError((res && res.error) || 'Login failed')
        return
      }
      // success -> go to dashboard
      navigate('/dashboard')
    } catch (err) {
      setLoading(false)
      setError(err.message || 'Network error')
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-card card">
        <h2 className="card-title">Log in</h2>
        <form onSubmit={handleSubmit} className="auth-form">
          <div className="form-group">
            <label className="form-label">Username or email</label>
            <input className="form-input" value={username} onChange={(e) => setUsername(e.target.value)} />
          </div>
          <div className="form-group">
            <label className="form-label">Password</label>
            <input className="form-input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          {error && <div className="form-error">{error}</div>}
          <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
            <button className="btn btn-primary" type="submit" disabled={loading}>{loading ? 'Signing in...' : 'Sign in'}</button>
            <button type="button" className="btn btn-ghost" onClick={() => navigate('/register')}>Create account</button>
          </div>
        </form>
      </div>
    </div>
  )
}
