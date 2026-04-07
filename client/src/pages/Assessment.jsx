import React, { useEffect, useState, useRef } from 'react'
import { getAssessment, postAssessmentComplete } from '../api'

export default function Assessment() {
  const [data, setData] = useState(null)
  const [seconds, setSeconds] = useState(0)
  const [submitting, setSubmitting] = useState(false)
  const intervalRef = useRef(null)

  useEffect(() => {
    let mounted = true
    getAssessment().then((d) => mounted && setData(d)).catch(() => {})
    return () => (mounted = false)
  }, [])

  // Start simple visible-timer: only counts while document is visible
  useEffect(() => {
    function tick() {
      if (document.visibilityState === 'visible') setSeconds((s) => s + 1)
    }
    intervalRef.current = setInterval(tick, 1000)
    function onVisibility() {}
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      clearInterval(intervalRef.current)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [])

  if (!data) return <div>Loading assessment...</div>

  async function handleSubmit() {
    if (submitting) return
    setSubmitting(true)
    try {
      const res = await postAssessmentComplete(seconds)
      if (res && res.ok && res.redirect) {
        window.location.href = res.redirect
        return
      }
      if (res && !res.ok && res.error) alert(res.error)
      else alert('Assessment submitted')
    } catch (e) {
      alert('Network error')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="assessment-page">
      <h2>Reading assessment</h2>
      <div className="assessment-sample" style={{ whiteSpace: 'pre-wrap', marginBottom: 12 }}>{data.sample_text}</div>
      <div style={{ marginBottom: 12 }}>Word count: {data.word_count}</div>
      <div style={{ marginBottom: 12 }}>
        <strong>Time spent (visible):</strong> {seconds} s
      </div>
      <div>
        <button className="btn btn-primary" onClick={handleSubmit} disabled={submitting || seconds < 1}>
          {submitting ? 'Submitting...' : 'Finish Reading'}
        </button>
      </div>
    </div>
  )
}
