import React, { useEffect, useState, useRef } from 'react'
import { getLearn, postQuizAnswer, postChunkComplete, fetchTTS } from '../api'
import { useSearchParams } from 'react-router-dom'

export default function Learn() {
  const [params] = useSearchParams()
  const id = params.get('id')
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [answering, setAnswering] = useState({})
  const audioRef = useRef(null)

  useEffect(() => {
    let mounted = true
    setLoading(true)
    getLearn(id)
      .then((d) => {
        if (mounted) setData(d)
      })
      .catch(() => {})
      .finally(() => mounted && setLoading(false))
    return () => (mounted = false)
  }, [id])

  // run legacy static initializers (tabs, quiz bindings) after content loads
  useEffect(() => {
    if (!loading) {
      try {
        if (window.NLInit && typeof window.NLInit.learn === 'function') window.NLInit.learn()
      } catch (e) {}
    }
  }, [loading])

  if (loading) return <div>Loading learn...</div>
  if (!data || !data.ok) return <div>No content available.</div>

  async function handleAnswer(q, selected) {
    if (!q || answering[q.id]) return
    setAnswering((s) => ({ ...s, [q.id]: true }))
    try {
      const res = await postQuizAnswer({
        content_id: data.content.id,
        question_id: q.id,
        selected_answer: selected,
      })
      setData((prev) => ({
        ...prev,
        quiz: (prev.quiz || []).map((qq) => (qq.id === q.id ? { ...qq, last_result: res } : qq)),
      }))
    } catch (e) {
      // ignore
    } finally {
      setAnswering((s) => ({ ...s, [q.id]: false }))
    }
  }

  async function handleChunkComplete(chunk_index) {
    const seconds = prompt('Active reading seconds for this chunk (enter number):', '60')
    if (!seconds) return
    const active_seconds = parseFloat(seconds)
    if (isNaN(active_seconds) || active_seconds <= 0) return alert('Invalid number')
    try {
      const res = await postChunkComplete({ content_id: data.content.id, chunk_index, active_seconds })
      if (res && res.ok) alert('Chunk completion recorded')
      else alert('Failed: ' + (res && res.error))
    } catch (e) {
      alert('Network error')
    }
  }

  async function handlePlayText(text) {
    if (!text) return
    const res = await fetchTTS(text, 'en')
    if (!res.ok) return alert(res.error || 'TTS failed')
    const url = URL.createObjectURL(res.blob)
    if (audioRef.current) audioRef.current.src = url
    audioRef.current?.play()
  }

  return (
    <div className="app-main">
      <header className="page-header">
        <h1 className="page-title"><i className="fas fa-book-open icon-inline"></i> Learn</h1>
        <p className="page-subtitle">Select content, then read summaries and take the quiz.</p>
      </header>

      <nav className="learn-tabs" role="tablist" aria-label="Learn sections">
        <button type="button" className="learn-tab active" role="tab" aria-selected="true" data-tab="content" id="tab-content">Content</button>
        <button type="button" className="learn-tab" role="tab" aria-selected="false" data-tab="summary" id="tab-summary">Summary</button>
        <button type="button" className="learn-tab" role="tab" aria-selected="false" data-tab="quiz" id="tab-quiz">Quiz</button>
      </nav>

      <div id="learn-panel-content" className="learn-panel active" role="tabpanel" aria-labelledby="tab-content">
        <section className="card mb-2">
          <div className="card-body">
            <p className="text-muted">Select one of your uploaded files to view summaries and take the quiz.</p>
            <div className="content-selector">
              {(data.content_list || []).map((c) => (
                <a key={c.id} href={`/learn?id=${c.id}`} className={`btn btn-sm ${data.content && data.content.id === c.id ? 'btn-primary' : 'btn-secondary'}`}>{c.title || 'Untitled'}</a>
              ))}
            </div>
          </div>
        </section>
          <section className="card mb-2 upload-card">
            <header className="card-header"><i className="fas fa-cloud-upload-alt icon-left"></i> Upload PDF or TXT</header>
            <div className="card-body">
              <form method="post" action="/upload" encType="multipart/form-data" className="upload-form learn-upload-form">
                <div className="form-group">
                  <label className="form-label" htmlFor="learn-title">
                    <i className="fas fa-heading icon-inline" aria-hidden="true"></i> Title
                  </label>
                  <input type="text" id="learn-title" name="title" className="form-input" placeholder="e.g. Chapter 5 - Biology" defaultValue="" autoComplete="off" />
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="learn-file">
                    <i className="fas fa-file-alt icon-inline" aria-hidden="true"></i> File (PDF or TXT)
                  </label>
                  <div className="file-picker">
                    <input type="file" id="learn-file" name="file" className="file-picker-input" accept=".pdf,.txt" required aria-describedby="learn-file-hint" />
                    <label htmlFor="learn-file" className="file-picker-label">
                      <i className="fas fa-cloud-upload-alt file-picker-icon" aria-hidden="true"></i>
                      <span className="file-picker-text">Choose file</span>
                      <span className="file-picker-hint">or drag and drop</span>
                      <span className="file-picker-types">PDF or TXT, max 16 MB</span>
                    </label>
                  </div>
                  <p id="learn-file-hint" className="form-hint">PDF and TXT allowed. If the PDF has multiple pages, a summary is generated for each page.</p>
                  <div id="learn-file-preview" className="file-preview-box" aria-live="polite" hidden>
                    <div className="file-preview-header">
                      <i className="fas fa-file-alt file-preview-icon" aria-hidden="true"></i>
                      <div className="file-preview-meta">
                        <span className="file-preview-name"></span>
                        <span className="file-preview-size text-muted"></span>
                      </div>
                    </div>
                    <div className="file-preview-content" hidden></div>
                  </div>
                </div>
                <div className="form-actions">
                  <button type="submit" className="btn btn-primary"><i className="fas fa-upload icon-left"></i> Upload</button>
                </div>
              </form>
            </div>
          </section>
      </div>

      <div id="learn-panel-summary" className="learn-panel" role="tabpanel" aria-labelledby="tab-summary" hidden>
        <div className="layout-main">
          <section className="card">
            <header className="card-header"><i className="fas fa-compress-arrows-alt icon-left"></i> Summary ({data.mode || ''}) — easy format</header>
            <div className="card-body summary-easy">
              {(data.summaries || []).length ? (
                data.summaries.map((s, i) => (
                  <article key={i} className="summary-page-block summary-easy-block"><div className="summary-easy-text">{s.summary_text}</div></article>
                ))
              ) : (
                <p className="text-muted">No summaries available.</p>
              )}
            </div>
          </section>
        </div>
      </div>

      <div id="learn-panel-quiz" className="learn-panel" role="tabpanel" aria-labelledby="tab-quiz" hidden>
        <div className="layout-main">
          <section className="card">
            <header className="card-header"><i className="fas fa-question-circle icon-left"></i> Quiz ({data.mode || ''})</header>
            <div className="card-body">
              <p className="quiz-score-display">Score: <span id="quiz-correct">0</span> / <span id="quiz-total">{(data.quiz || []).length}</span></p>
              {(data.quiz || []).length ? (
                <form className="quiz-form">
                  {(data.quiz || []).map((q) => (
                    <div key={q.id} className="quiz-question" data-content-id={data.content?.id} data-question-id={q.id} data-correct-answer={q.correct_answer}>
                      <span className="quiz-question-type">{q.question_type}</span>
                      <p className="quiz-q-text">{q.question_text}</p>
                      <ul className="quiz-options" data-question-id={q.id} role="radiogroup">
                        {(q.options_list || []).map((opt, idx) => (
                          <li key={idx}><label><input type="radio" name={`q${q.id}`} value={opt} /> <span className="opt-text">{opt}</span></label></li>
                        ))}
                      </ul>
                      <div className="quiz-feedback" id={`feedback-${q.id}`}></div>
                    </div>
                  ))}
                  <div className="quiz-actions"><button type="submit" className="btn btn-primary" id="quiz-submit">Submit quiz</button></div>
                </form>
              ) : (
                <p className="text-muted">No quiz available.</p>
              )}
            </div>
          </section>
        </div>
      </div>

      {/* Expose quiz metadata for legacy learn.js */}
      {data.content && data.quiz && <script type="application/json" id="learn-quiz-data">{JSON.stringify({ contentId: data.content.id, quizLength: (data.quiz || []).length })}</script>}

      <audio ref={audioRef} />
    </div>
  )
}
