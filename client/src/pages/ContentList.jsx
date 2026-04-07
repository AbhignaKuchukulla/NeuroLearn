import React, { useEffect, useState } from 'react'
import { getContents } from '../api'
import { Link } from 'react-router-dom'

export default function ContentList() {
  const [list, setList] = useState(null)
  useEffect(() => {
    let m = true
    getContents().then((d) => m && setList(d.content_list || [])).catch(() => {})
    return () => (m = false)
  }, [])
  if (!list) return <div>Loading contents...</div>
  return (
    <div>
      <header className="page-header">
        <h1 className="page-title"><i className="fas fa-folder-open icon-inline"></i> Study materials</h1>
        <p className="page-subtitle">Your uploaded content. Open to read or start an adaptive study session.</p>
      </header>

      {list.length ? (
        <section className="card card-list">
          {list.map((c) => (
            <div className="list-item" key={c.id}>
              <div className="list-item-main">
                <span className="list-item-icon"><i className="fas fa-file-alt"></i></span>
                <strong>{c.title || 'Untitled'}</strong>
                <span className="text-muted list-item-meta"> — {c.chunk_count || 0} chunks</span>
              </div>
              <div className="list-item-actions">
                <Link to={`/content/${c.id}?tab=study`} className="btn btn-secondary btn-sm"><i className="fas fa-external-link-alt icon-left"></i> Open</Link>
                <Link to={`/study/${c.id}?new=1`} className="btn btn-primary btn-sm"><i className="fas fa-book-reader icon-left"></i> Study session</Link>
              </div>
            </div>
          ))}
        </section>
      ) : (
        <section className="card">
          <div className="card-body text-center text-muted empty-state">
            <p className="empty-state-icon"><i className="fas fa-folder-open"></i></p>
                <p>No content yet. <Link to="/learn"><i className="fas fa-upload icon-inline"></i> Upload your first PDF or TXT</Link>.</p>
          </div>
        </section>
      )}
    </div>
  )
}
