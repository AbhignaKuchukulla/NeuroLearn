const DEFAULT_HEADERS = {
  'Content-Type': 'application/json',
}

async function handleResponse(res) {
  if (res.status === 401) {
    try { window.dispatchEvent(new CustomEvent('auth:required')) } catch (e) {}
    return { ok: false, error: 'login_required', status: 401 }
  }
  // Server may return 403 with a JSON payload like { ok: false, redirect: '/assessment' }
  if (res.status === 403) {
    try {
      const j = await res.json()
      if (j && j.redirect) {
        try { window.location.href = j.redirect } catch (e) {}
      }
      return { ok: false, status: 403, error: j && j.error, redirect: j && j.redirect }
    } catch (e) {
      return { ok: false, status: 403 }
    }
  }
  const ct = res.headers.get('content-type') || ''
  if (ct.includes('application/json')) {
    try {
      return await res.json()
    } catch (e) {
      return { ok: res.ok, error: 'invalid_json', status: res.status }
    }
  }
  // fallback: return text
  try {
    const text = await res.text()
    return { ok: res.ok, data: text, status: res.status }
  } catch (e) {
    return { ok: res.ok, status: res.status }
  }
}

export async function login(username, password) {
  const res = await fetch('/api/login', {
    method: 'POST',
    headers: DEFAULT_HEADERS,
    credentials: 'include',
    body: JSON.stringify({ username, password }),
  })
  return handleResponse(res)
}

export async function register(payload) {
  const res = await fetch('/api/register', {
    method: 'POST',
    headers: DEFAULT_HEADERS,
    credentials: 'include',
    body: JSON.stringify(payload),
  })
  return handleResponse(res)
}

export async function logout() {
  const res = await fetch('/api/logout', {
    method: 'POST',
    credentials: 'include',
  })
  return handleResponse(res)
}

export async function getDashboard() {
  const res = await fetch('/api/dashboard_data', { credentials: 'include' })
  return handleResponse(res)
}

export async function getContents() {
  const res = await fetch('/api/contents', { credentials: 'include' })
  return handleResponse(res)
}

export async function getContent(contentId) {
  const res = await fetch(`/api/content/${contentId}`, { credentials: 'include' })
  return handleResponse(res)
}

export async function getLearn(contentId) {
  const url = contentId ? `/api/learn?id=${contentId}` : '/api/learn'
  const res = await fetch(url, { credentials: 'include' })
  return handleResponse(res)
}

export async function getStudy(contentId, sessionId) {
  const url = sessionId ? `/api/study/${contentId}?session_id=${sessionId}` : `/api/study/${contentId}`
  const res = await fetch(url, { credentials: 'include' })
  return handleResponse(res)
}

export async function getAssessment() {
  const res = await fetch('/api/assessment', { credentials: 'include' })
  return handleResponse(res)
}

export async function postAssessmentComplete(active_seconds) {
  const res = await fetch('/api/assessment_complete', {
    method: 'POST',
    headers: DEFAULT_HEADERS,
    credentials: 'include',
    body: JSON.stringify({ active_reading_seconds: active_seconds }),
  })
  return handleResponse(res)
}

export async function postQuizAnswer(payload) {
  const res = await fetch('/api/quiz_answer', {
    method: 'POST',
    headers: DEFAULT_HEADERS,
    credentials: 'include',
    body: JSON.stringify(payload),
  })
  return handleResponse(res)
}

export async function postChunkComplete(payload) {
  const res = await fetch('/api/chunk_complete', {
    method: 'POST',
    headers: DEFAULT_HEADERS,
    credentials: 'include',
    body: JSON.stringify(payload),
  })
  return handleResponse(res)
}

export async function fetchTTS(text, lang = 'en') {
  const res = await fetch('/api/tts', {
    method: 'POST',
    headers: DEFAULT_HEADERS,
    credentials: 'include',
    body: JSON.stringify({ text, lang }),
  })
  if (res.status === 401) return { ok: false, error: 'login_required', status: 401 }
  if (!res.ok) {
    try {
      const j = await res.json()
      return { ok: false, error: j }
    } catch (e) {
      return { ok: false, error: 'TTS failed', status: res.status }
    }
  }
  const blob = await res.blob()
  return { ok: true, blob }
}

export async function postFocusLog(payload) {
  const res = await fetch('/api/focus', {
    method: 'POST',
    headers: DEFAULT_HEADERS,
    credentials: 'include',
    body: JSON.stringify(payload),
  })
  return handleResponse(res)
}

export async function postSessionEnd(payload) {
  const res = await fetch('/api/session_end', {
    method: 'POST',
    headers: DEFAULT_HEADERS,
    credentials: 'include',
    body: JSON.stringify(payload),
  })
  return handleResponse(res)
}

export default { login, register, logout }
