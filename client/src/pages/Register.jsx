import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import api from '../api'

export default function Register() {
  const [form, setForm] = useState({
    username: '',
    full_name: '',
    email: '',
    mobile: '',
    learning_type: 'both',
    password: '',
    confirm_password: '',
  })
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(false)
  const navigate = useNavigate()

  function setField(k, v) {
    setForm((s) => ({ ...s, [k]: v }))
  }

  async function handleSubmit(e) {
    e.preventDefault()
    setError(null)
    setLoading(true)
    try {
      const res = await api.register(form)
      setLoading(false)
      if (!res.ok) {
        setError(res.error || 'Registration failed')
        return
      }
      navigate('/login')
    } catch (err) {
      setLoading(false)
      setError(err.message || 'Network error')
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-card card">
        <h2 className="card-title">Create account</h2>
        <form onSubmit={handleSubmit} className="auth-form">
          <div className="form-grid">
            <div className="form-group">
              <label className="form-label">Username</label>
              <input className="form-input" value={form.username} onChange={(e) => setField('username', e.target.value)} />
            </div>
            <div className="form-group">
              <label className="form-label">Full name</label>
              <input className="form-input" value={form.full_name} onChange={(e) => setField('full_name', e.target.value)} />
            </div>
            <div className="form-group">
              <label className="form-label">Email</label>
              <input className="form-input" type="email" value={form.email} onChange={(e) => setField('email', e.target.value)} />
            </div>
            <div className="form-group">
              <label className="form-label">Mobile</label>
              <input className="form-input" value={form.mobile} onChange={(e) => setField('mobile', e.target.value)} />
            </div>
            <div className="form-group">
              <label className="form-label">Learning type</label>
              <select className="form-input" value={form.learning_type} onChange={(e) => setField('learning_type', e.target.value)}>
                <option value="adhd">ADHD</option>
                <option value="dyslexia">Dyslexia</option>
                <option value="both">Both</option>
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Password</label>
              <input className="form-input" type="password" value={form.password} onChange={(e) => setField('password', e.target.value)} />
            </div>
            <div className="form-group">
              <label className="form-label">Confirm password</label>
              <input className="form-input" type="password" value={form.confirm_password} onChange={(e) => setField('confirm_password', e.target.value)} />
            </div>
          </div>
          {error && <div className="form-error">{error}</div>}
          <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
            <button className="btn btn-primary" type="submit" disabled={loading}>{loading ? 'Creating...' : 'Create account'}</button>
            <button type="button" className="btn btn-ghost" onClick={() => navigate('/login')}>Already have account</button>
          </div>
        </form>
      </div>
    </div>
  )
}
