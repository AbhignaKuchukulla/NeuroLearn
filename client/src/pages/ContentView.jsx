import React, { useEffect, useState } from 'react'
import { getContent } from '../api'
import { useParams } from 'react-router-dom'

export default function ContentView() {
  const { id } = useParams()
  const [data, setData] = useState(null)
  useEffect(() => {
    let m = true
    getContent(id).then((d) => m && setData(d)).catch(() => {})
    return () => (m = false)
  }, [id])
  // initialize legacy content-view handlers after data is available
  useEffect(() => {
    if (data) {
      try {
        if (window.NLInit && typeof window.NLInit.contentView === 'function') window.NLInit.contentView()
      } catch (e) {}
    }
  }, [data])
  if (!data) return <div>Loading content...</div>

  const content = data.content || {}
  const chunks = data.chunks || []
  const summaries = data.summaries || []
  const quiz = data.quiz || []
  // handle tab query param (client-side mimic of server tab behavior)
  const urlParams = new URLSearchParams(window.location.search)
  const tab = urlParams.get('tab') || 'study'
  return (
    <div className="app-main">
      <header className="page-header">
        <h1 className="page-title"><i className="fas fa-file-alt icon-inline"></i> {content.title || 'Untitled'}</h1>
        <nav className="breadcrumb">
          <a href="/content" className="breadcrumb-link"><i className="fas fa-arrow-left"></i> Back to content</a>
        </nav>
      </header>

      <div className="layout-with-sidebar">
        <aside className="app-sidebar">
          <p className="sidebar-title sidebar-title-section">Learning Profile</p>
          <form method="post" action="/profile" className="sidebar-profile-form">
            <input type="hidden" name="redirect" value={`/content/${content.id}?tab=${tab}`} />
            <input type="hidden" id="content-id" name="content_id" value={content.id} />

            <div className="sidebar-field">
              <label className="sidebar-label" htmlFor="focus_difficulty">Focus difficulty</label>
              <select id="focus_difficulty" name="focus_difficulty" className="form-select form-select-sm">
                <option value="">—</option>
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
              </select>
            </div>

            <div className="sidebar-field">
              <label className="sidebar-label" htmlFor="prefers_short_tasks">Short tasks</label>
              <select id="prefers_short_tasks" name="prefers_short_tasks" className="form-select form-select-sm">
                <option value="">—</option>
                <option value="yes">Yes</option>
                <option value="no">No</option>
              </select>
            </div>

            <div className="sidebar-field">
              <label className="sidebar-label" htmlFor="needs_breaks">Regular breaks</label>
              <select id="needs_breaks" name="needs_breaks" className="form-select form-select-sm">
                <option value="">—</option>
                <option value="yes">Yes</option>
                <option value="no">No</option>
              </select>
            </div>

            <div className="sidebar-field">
              <label className="sidebar-label" htmlFor="reading_speed">Reading speed</label>
              <select id="reading_speed" name="reading_speed" className="form-select form-select-sm">
                <option value="">—</option>
                <option value="slow">Slower</option>
                <option value="average">Average</option>
                <option value="fast">Faster</option>
              </select>
            </div>

            <div className="sidebar-field">
              <label className="sidebar-label" htmlFor="font_preference">Font</label>
              <select id="font_preference" name="font_preference" className="form-select form-select-sm">
                <option value="default">Default (DM Sans)</option>
                <option value="georgia">Georgia</option>
                <option value="verdana">Verdana</option>
                <option value="arial">Arial</option>
                <option value="comic-sans">Comic Sans</option>
                <option value="lexend">Lexend</option>
                <option value="opendyslexic">OpenDyslexic</option>
              </select>
            </div>

            <div className="sidebar-field">
              <label className="sidebar-label" htmlFor="tts_help">Text-to-speech</label>
              <select id="tts_help" name="tts_help" className="form-select form-select-sm">
                <option value="">—</option>
                <option value="yes">Yes</option>
                <option value="no">No</option>
              </select>
            </div>

            <p className="sidebar-title" style={{ marginTop: '1rem' }}>Accessibility</p>
            <div className="sidebar-field">
              <label className="sidebar-label" htmlFor="font_size">Font size</label>
              <select id="font_size" name="font_size" className="form-select form-select-sm">
                <option value="0.875rem">Small</option>
                <option value="1rem">Medium</option>
                <option value="1.125rem">Large</option>
                <option value="1.25rem">X-Large</option>
              </select>
            </div>
            <div className="sidebar-field">
              <label className="sidebar-label" htmlFor="letter_spacing">Letter spacing</label>
              <select id="letter_spacing" name="letter_spacing" className="form-select form-select-sm">
                <option value="normal">Normal</option>
                <option value="0.05em">Wide</option>
                <option value="0.1em">Wider</option>
              </select>
            </div>
            <div className="sidebar-field">
              <label className="sidebar-label" htmlFor="line_spacing">Line spacing</label>
              <select id="line_spacing" name="line_spacing" className="form-select form-select-sm">
                <option value="1.5">1.5</option>
                <option value="1.6">1.6</option>
                <option value="1.8">1.8</option>
                <option value="2">2</option>
              </select>
            </div>
            <div className="sidebar-field">
              <label className="sidebar-label" htmlFor="tts_speed">Read-aloud speed</label>
              <select id="tts_speed" name="tts_speed" className="form-select form-select-sm">
                <option value="0.75">Slower</option>
                <option value="0.9">Normal</option>
                <option value="1">Faster</option>
                <option value="1.1">Fast</option>
              </select>
            </div>
            <div className="sidebar-field">
              <label className="sidebar-label" htmlFor="dark_mode">Theme</label>
              <select id="dark_mode" name="dark_mode" className="form-select form-select-sm">
                <option value="off">Light</option>
                <option value="on">Dark</option>
              </select>
            </div>

            <button type="submit" className="btn btn-primary btn-sm" style={{ width: '100%', marginTop: '0.5rem' }}>Save profile</button>
            <div style={{ marginTop: 12 }}>
              <a className="btn btn-sm" href={`/study/${content.id}`}>Start Study</a>
              <a className="btn btn-ghost btn-sm" href={`#/learn?id=${content.id}`} style={{ marginLeft: 8 }}>Open Learn</a>
            </div>
          </form>
        </aside>

        <main className="layout-main">
          <div className="card">
            <div className="card-header">
              <strong>{content.title}</strong>
            </div>
            <div className="card-body">
              <p className="text-muted">{content.description || ''}</p>
              <nav className="tabs" role="tablist">
                <a href={`/content/${content.id}?tab=study`} className={`tab ${tab === 'study' ? 'active' : ''}`}>Study</a>
                <a href={`/content/${content.id}?tab=summaries`} className={`tab ${tab === 'summaries' ? 'active' : ''}`}>Summaries</a>
                <a href={`/content/${content.id}?tab=quiz`} className={`tab ${tab === 'quiz' ? 'active' : ''}`}>Quiz</a>
              </nav>
              {tab === 'study' && (
                <div className="reading-panel" id="reading-panel">
                  {chunks.map((c, i) => (
                    <article key={c.id || i} className="chunk"><p className="chunk-text" style={{ whiteSpace: 'pre-wrap' }}>{c.text_content || ''}</p></article>
                  ))}
                </div>
              )}
              {tab === 'summaries' && (
                <div className="reading-panel">
                  {summaries.map((s, i) => <article key={i} className="summary-page-block"><p className="chunk-text">{s.summary_text || s}</p></article>)}
                </div>
              )}
              {tab === 'quiz' && (
                <div className="reading-panel">
                  {quiz && quiz.length ? (
                    <div>
                      <p className="quiz-score-display" id="content-quiz-score">Score: <span id="content-quiz-correct">0</span> / <span id="content-quiz-total">{quiz.length}</span></p>
                      <form id="content-quiz-form" className="quiz-form">
                        {quiz.map((q) => (
                          <div key={q.id} className="quiz-question" data-content-id={content.id} data-question-id={q.id} data-correct-answer={q.correct_answer}>
                            <span className="quiz-question-type">{(q.question_type || '').toUpperCase()}</span>
                            <p className="quiz-q-text">{q.question_text}</p>
                            <ul className="quiz-options" data-question-id={q.id} role="radiogroup" aria-required="true" aria-label={`Question ${q.id} — select one answer`}>
                              {(q.options_list || []).map((opt, idx) => (
                                <li key={idx}>
                                  <label>
                                    <input type="radio" name={`q${q.id}`} value={opt} />
                                    <span className="opt-text">{opt}</span>
                                  </label>
                                </li>
                              ))}
                            </ul>
                            <div className="quiz-feedback" id={`content-feedback-${q.id}`} aria-live="polite"></div>
                          </div>
                        ))}
                        <div className="quiz-actions">
                          <button type="submit" className="btn btn-primary" id="content-quiz-submit">Submit quiz</button>
                          <span id="content-quiz-submit-status" className="quiz-submit-status" aria-live="polite"></span>
                        </div>
                      </form>
                    </div>
                  ) : (
                    <p className="text-muted">No quiz yet. Summaries are generated first; then the quiz is built from them. Try opening the Summaries tab first, then return here.</p>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Expose JSON used by legacy static JS (if present) */}
          <script type="application/json" id="content-data">{JSON.stringify({ contentId: content.id, chunks: chunks.map(c => ({ id: c.id, text: c.text_content })) })}</script>
          {quiz && quiz.length > 0 && (
            <script type="application/json" id="content-quiz-data">{JSON.stringify({ contentId: content.id, quiz })}</script>
          )}
        </main>
      </div>
      {/* Quiz results modal for legacy content-view.js */}
      <div id="content-quiz-results-modal" className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="content-quiz-results-title" aria-hidden="true" hidden>
        <div className="modal-backdrop" id="content-quiz-results-backdrop"></div>
        <div className="modal-box modal-quiz-results">
          <div className="modal-quiz-results-header">
            <button type="button" className="modal-close modal-close-top" id="content-quiz-results-close" aria-label="Close"><i className="fas fa-times"></i></button>
            <div className="modal-quiz-results-badge-wrap">
              <div className="modal-quiz-results-badge" id="content-quiz-results-badge">
                <span className="modal-quiz-results-percent" id="content-quiz-results-percent">0%</span>
              </div>
            </div>
            <h2 id="content-quiz-results-title" className="modal-quiz-results-title">Quiz complete</h2>
            <p className="modal-quiz-results-score-text" id="content-quiz-results-score">0 / 0 correct</p>
          </div>
          <div className="modal-body modal-quiz-results-body">
            <p className="quiz-results-message" id="content-quiz-results-message">—</p>
            <div className="quiz-results-summary-heading"><i className="fas fa-list-check icon-inline"></i> Question breakdown</div>
            <div className="quiz-results-summary" id="content-quiz-results-summary"></div>
          </div>
          <div className="modal-footer modal-quiz-results-footer">
            <button type="button" className="btn btn-primary btn-block" id="content-quiz-results-dismiss"><i className="fas fa-check icon-left"></i> Close</button>
          </div>
        </div>
      </div>
    </div>
  )
}
