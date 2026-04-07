import React, { useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './App.css'
import './styles/legacy.css'

function AuthHandler({ children }) {
  useEffect(() => {
    function onAuthRequired() {
      // Navigate to login route in SPA
      try { window.location.href = '/login' } catch (e) { }
    }
    window.addEventListener('auth:required', onAuthRequired)
    return () => window.removeEventListener('auth:required', onAuthRequired)
  }, [])
  return children
}

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <AuthHandler>
      <App />
    </AuthHandler>
  </React.StrictMode>
)
