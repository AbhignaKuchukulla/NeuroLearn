import React, { useEffect, useState, useRef } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { getStudy, postFocusLog, postSessionEnd, fetchTTS } from '../api'

export default function Study() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const sessionId = params.get('session_id')
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [pomodoroMinutes, setPomodoroMinutes] = useState(25)
  const [pomodoroSeconds, setPomodoroSeconds] = useState(0)
  const [pomodoroRunning, setPomodoroRunning] = useState(true)
  const pomodoroRef = useRef(null)
  const audioRef = useRef(null)

  // focus indicator state
  const [focusLabel, setFocusLabel] = useState('Tracking focus')
  const [focusLost, setFocusLost] = useState(false)

  // Focus tracking state
  const focusLogRef = useRef([])
  const lastActivityRef = useRef(Date.now())
  const tabSwitchesRef = useRef(0)
  const scrollEventsRef = useRef([])

  useEffect(() => {
    let mounted = true
    setLoading(true)
    getStudy(id, sessionId)
      .then((d) => {
        if (mounted) setData(d)
      })
      .catch(() => {})
      .finally(() => (mounted && setLoading(false)))
    return () => (mounted = false)
  }, [id, sessionId])

  // Pomodoro ticker: runs only when pomodoroRunning is true
  useEffect(() => {
    function tick() {
      setPomodoroSeconds((s) => {
        if (pomodoroMinutes === 0 && s === 0) {
          setPomodoroRunning(false)
          return 0
        }
        if (s === 0) {
          setPomodoroMinutes((m) => (m > 0 ? m - 1 : 0))
          return 59
        }
        return s - 1
      })
    }
    if (pomodoroRunning) {
      pomodoroRef.current = setInterval(tick, 1000)
    }
    return () => clearInterval(pomodoroRef.current)
    // note: we intentionally don't include pomodoroMinutes in deps to avoid resetting during tick
  }, [pomodoroRunning])

  // Focus tracking handlers
  useEffect(() => {
    function recordFocus(visible, label) {
      const entry = { ts: new Date().toISOString(), visible, label }
      focusLogRef.current.push(entry)
      if (focusLogRef.current.length > 200) focusLogRef.current = focusLogRef.current.slice(-150)
    }

    function onVisibilityChange() {
      const visible = document.visibilityState === 'visible'
      if (!visible) {
        tabSwitchesRef.current += 1
        recordFocus(false, 'tab_switch')
      } else {
        lastActivityRef.current = Date.now()
        recordFocus(true, 'tab_focus')
      }
      sendFocusLog()
    }

    function onScroll() {
      const now = Date.now()
      const scrollTop = window.pageYOffset || document.documentElement.scrollTop
      const last = scrollEventsRef.current.length ? scrollEventsRef.current[scrollEventsRef.current.length - 1] : { scrollTop: 0, ts: now }
      const delta = scrollTop - (last.scrollTop || 0)
      const timeDelta = (now - (last.ts || now)) / 1000
      scrollEventsRef.current.push({ ts: new Date().toISOString(), scrollTop, delta, timeDelta })
      if (scrollEventsRef.current.length > 100) scrollEventsRef.current = scrollEventsRef.current.slice(-80)
      lastActivityRef.current = now
    }

    function onActivity() {
      lastActivityRef.current = Date.now()
    }

    function sendFocusLog() {
      const activeSessionId = sessionId || (data && data.session_id)
      if (!activeSessionId) return
      const payload = {
        session_id: parseInt(activeSessionId, 10),
        focus_log: focusLogRef.current.slice(-100),
        idle_seconds: (Date.now() - lastActivityRef.current) / 1000,
        tab_switches: tabSwitchesRef.current,
      }
      // fire-and-forget
      postFocusLog(payload).catch(() => {})
    }

    document.addEventListener('visibilitychange', onVisibilityChange)
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('mousemove', onActivity)
    window.addEventListener('keydown', onActivity)
    window.addEventListener('click', onActivity)

    // initial record
    recordFocus(document.visibilityState === 'visible', 'session_start')
    const intervalId = setInterval(() => {
      if (document.visibilityState === 'visible') sendFocusLog()
    }, 15000)

    // focus indicator updater
    const focusInterval = setInterval(() => {
      const idle = (Date.now() - lastActivityRef.current) / 1000
      let label = 'Tracking focus'
      if (document.visibilityState !== 'visible') label = 'Tab in background'
      else if (idle > 60) label = `Idle ${Math.floor(idle)}s`
      setFocusLabel(label)
      setFocusLost(idle > 60 || document.visibilityState !== 'visible')
    }, 2000)

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('mousemove', onActivity)
      window.removeEventListener('keydown', onActivity)
      window.removeEventListener('click', onActivity)
      clearInterval(intervalId)
      clearInterval(focusInterval)
    }
  }, [sessionId, data])

  // Persist pomodoro state per session
  useEffect(() => {
    const key = sessionId ? `neurolearn_session_${sessionId}_state` : null
    if (key) {
      try {
        const saved = localStorage.getItem(key)
        if (saved) {
          const obj = JSON.parse(saved)
          if (obj && typeof obj.pomodoroMinutes === 'number') {
            setPomodoroMinutes(obj.pomodoroMinutes)
            setPomodoroSeconds(obj.pomodoroSeconds)
            setPomodoroRunning(!!obj.pomodoroRunning)
          }
        }
      } catch (e) {}
    }

    const persist = () => {
      if (!sessionId) return
      const key2 = `neurolearn_session_${sessionId}_state`
      const obj = { pomodoroMinutes, pomodoroSeconds, pomodoroRunning, savedAt: Date.now() }
      try { localStorage.setItem(key2, JSON.stringify(obj)) } catch (e) {}
    }
    const intervalId = setInterval(persist, 5000)
    window.addEventListener('beforeunload', persist)
    return () => {
      persist()
      clearInterval(intervalId)
      window.removeEventListener('beforeunload', persist)
    }
  }, [sessionId, pomodoroMinutes, pomodoroSeconds, pomodoroRunning])

  // After mounting and when data is available, inject legacy static scripts so they can attach to DOM
  useEffect(() => {
    if (!data) return
    const scripts = [
      '/static/js/study-page.js',
      '/static/js/focus-tracking.js',
      '/static/js/study.js',
    ]
    const created = []
    scripts.forEach((src) => {
      try {
        // avoid loading duplicate
        if (document.querySelector('script[data-src="' + src + '"]')) return
        const s = document.createElement('script')
        s.setAttribute('data-src', src)
        s.src = src
        s.async = false
        document.body.appendChild(s)
        created.push(s)
      } catch (e) {}
    })
    // if the static script exposed an init, run it (SPA navigation)
    try {
      if (window.NLInit && typeof window.NLInit.studyPage === 'function') window.NLInit.studyPage()
    } catch (e) {}
    return () => {
      // remove injected scripts to avoid duplicate handlers when unmounting
      created.forEach((s) => s.parentNode && s.parentNode.removeChild(s))
    }
  }, [data])

  async function endSession() {
    const activeSessionId = sessionId || (data && data.session_id)
    const payload = {
      session_id: activeSessionId ? parseInt(activeSessionId, 10) : null,
      focus_log: focusLogRef.current,
      idle_seconds: (Date.now() - lastActivityRef.current) / 1000,
      tab_switches: tabSwitchesRef.current,
    }
    try {
      const res = await postSessionEnd(payload)
      if (res && res.redirect) window.location.href = res.redirect
      else alert('Session ended')
    } catch (e) {
      alert('Failed to end session')
    }
  }

  async function handlePlayVisible() {
    // get visible text
    const panel = document.querySelector('.reading-panel')
    const text = panel ? panel.innerText : ''
    if (!text) return alert('No text visible')
    const res = await fetchTTS(text.slice(0, 5000), 'en')
    if (!res.ok) return alert(res.error || 'TTS failed')
    const url = URL.createObjectURL(res.blob)
    if (audioRef.current) audioRef.current.src = url
    audioRef.current?.play()
  }

  function resetPomodoro(minutes = 25) {
    setPomodoroMinutes(minutes)
    setPomodoroSeconds(0)
    setPomodoroRunning(true)
  }

  if (loading) return <div>Loading study...</div>

  const chunks = data.chunks || []
  const summaries = data.summaries || []

  return (
    <div className="app-main study-page">
      <header className="page-header">
        <h1 className="page-title">Study: {data.content?.title}</h1>
        <div className="page-actions">
          <button className="btn btn-ghost" onClick={() => window.history.back()}>Back</button>
        </div>
      </header>

      <section className="study-toolbar" aria-label="Session controls">
        <div className="toolbar-group">
          <span className="pomodoro-display" id="pomodoro">{String(pomodoroMinutes).padStart(2, '0')}:{String(pomodoroSeconds).padStart(2, '0')}</span>
          <span className="text-muted toolbar-label">Pomodoro</span>
        </div>
        <div className="focus-indicator">
          <span className="focus-dot" id="focus-dot" aria-hidden="true" style={{ background: focusLost ? '#f56565' : '#48bb78' }}></span>
          <span id="focus-label">{focusLabel}</span>
        </div>
        <div className="toolbar-group">
          <label htmlFor="font-style" className="toolbar-label">Font style</label>
          <select id="font-style" name="font_style" className="font-style-select" aria-label="Choose reading font">
            <option value="default">Default (DM Sans)</option>
            <option value="georgia">Georgia</option>
            <option value="verdana">Verdana</option>
            <option value="arial">Arial</option>
            <option value="comic-sans">Comic Sans</option>
            <option value="lexend">Lexend</option>
            <option value="opendyslexic">OpenDyslexic</option>
          </select>
        </div>
        <div className="toolbar-group">
          <label htmlFor="lang-select" className="toolbar-label">Language</label>
          <select id="lang-select" name="lang" className="font-style-select lang-select" aria-label="Choose language for text and read aloud">
            <option value="en-US">English</option>
            <option value="hi-IN">हिंदी (Hindi)</option>
            <option value="te-IN">తెలుగు  (Telugu)</option>
          </select>
          <span id="translate-status" className="text-muted" style={{ fontSize: '0.85rem', marginLeft: '0.25rem' }} aria-live="polite"></span>
        </div>
        <div className="toolbar-actions toolbar-actions-tts">
          <label className="toolbar-label" htmlFor="focus-audio">Focus sound</label>
          <select id="focus-audio" className="font-style-select" aria-label="Optional background focus audio">
            <option value="off">Off</option>
            <option value="white">White noise</option>
            <option value="rain">Rain</option>
            <option value="ambient">Ambient</option>
          </select>
          <button type="button" className="btn btn-ghost btn-sm" id="btn-focus-play" aria-label="Play focus sound" title="Play focus sound"><i className="fas fa-play"></i></button>
          <button type="button" className="btn btn-ghost btn-sm" id="btn-focus-pause" aria-label="Pause focus sound" title="Pause focus sound"><i className="fas fa-pause"></i></button>
          <label className="toolbar-label" htmlFor="focus-audio-volume">Volume</label>
          <input type="range" id="focus-audio-volume" min="0" max="100" defaultValue="50" aria-label="Focus audio volume" />
          <button type="button" className="btn btn-secondary btn-sm" id="btn-tts" aria-label="Start read aloud" onClick={handlePlayVisible}><i className="fas fa-play icon-left"></i> Start</button>
          <button type="button" className="btn btn-primary" id="btn-end-session" onClick={endSession}>End session</button>
        </div>
      </section>

      <nav className="study-tabs" role="tablist" aria-label="Reading, summary, or quiz">
        <button type="button" className="study-tab active" role="tab" aria-selected="true" data-tab="reading" id="study-tab-reading">Reading</button>
        <button type="button" className="study-tab" role="tab" aria-selected="false" data-tab="summary" id="study-tab-summary">Summary</button>
        <button type="button" className="study-tab" role="tab" aria-selected="false" data-tab="quiz" id="study-tab-quiz">Quiz</button>
      </nav>

      <div className="layout-with-sidebar">
        <aside className="app-sidebar">
          <p className="sidebar-title">Session</p>
          <p className="text-muted">Session ID: {sessionId || 'new'}</p>
          <div style={{ marginTop: 8 }}>
            <a className="btn btn-sm" href={`/dashboard`}>Dashboard</a>
          </div>
        </aside>

        <main className="layout-main">
          <section className="card">
            <div className="card-header">{data.content?.title || 'Reading'}</div>
            <div className="card-body" id="study-reading-wrap">
              <div id="study-panel-reading" className="study-content-panel active" role="tabpanel" aria-labelledby="study-tab-reading">
                <div className="reading-panel" id="reading-panel">
                  {(chunks || []).map((c, i) => (
                    <article key={c.id || i} className="chunk" data-chunk-index={i} data-word-count={c.word_count || 0} {...(i !== 0 ? { hidden: true } : {})}>
                      <p className="chunk-text" style={{ whiteSpace: 'pre-wrap' }}>{c.text_content}</p>
                    </article>
                  ))}
                </div>
                <div className="study-chunk-actions" style={{ marginTop: '1rem' }}>
                  <button type="button" className="btn btn-secondary" id="btn-prev-chunk" style={{ display: 'none' }}><i className="fas fa-arrow-left icon-left"></i> Previous</button>
                  <button type="button" className="btn btn-primary" id="btn-next-chunk"><i className="fas fa-arrow-right icon-left"></i> Next chunk</button>
                  <button type="button" className="btn btn-ghost btn-sm" id="btn-rechunk" title="Get a simpler version of this chunk"><i className="fas fa-compress-arrows-alt icon-left"></i> Need simpler version</button>
                </div>
              </div>

              <div id="study-panel-summary" className="study-content-panel" role="tabpanel" aria-labelledby="study-tab-summary" hidden>
                <div className="reading-panel study-summary-panel">
                  {(summaries || []).length ? (
                    summaries.map((s, idx) => (
                      <article key={idx} className="summary-page-block"><p className="chunk-text">{s}</p></article>
                    ))
                  ) : (
                    <p className="text-muted">No summaries yet for this content.</p>
                  )}
                </div>
              </div>

              <div id="study-panel-quiz" className="study-content-panel" role="tabpanel" aria-labelledby="study-tab-quiz" hidden>
                <div className="reading-panel">
                  <p className="text-muted">Quizzes are available after completing chunks.</p>
                </div>
              </div>
            </div>
          </section>

          <section className="card" style={{ marginTop: 12 }}>
            <div className="card-header">Summaries</div>
            <div className="card-body">
              {(summaries || []).map((s, i) => (
                <div key={i} className="summary" style={{ marginBottom: 10 }}>{s}</div>
              ))}
            </div>
          </section>
        </main>
      </div>

      {/* Expose legacy hooks for static JS */}
      <input type="hidden" id="session-id" value={sessionId || ''} />
      <input type="hidden" id="content-id" value={data.content?.id || ''} />
      <script type="application/json" id="original-chunk-texts">{JSON.stringify((chunks || []).map(c => c.text_content || ''))}</script>
      <script type="application/json" id="original-summary-texts">{JSON.stringify(summaries || [])}</script>

      <audio ref={audioRef} />
    </div>
  )
}
