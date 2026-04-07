import json
import os
import sqlite3
from contextlib import contextmanager

import config


def get_connection():
    """Return a new SQLite connection to the app database."""
    os.makedirs(os.path.dirname(config.DATABASE_PATH), exist_ok=True)
    conn = sqlite3.connect(config.DATABASE_PATH)
    conn.row_factory = sqlite3.Row
    return conn


@contextmanager
def get_db():
    """Context manager for database connection."""
    conn = get_connection()
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_database():
    """Create global users table and ensure schema exists."""
    with get_db() as conn:
        conn.execute("""
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT UNIQUE,
                full_name TEXT,
                email TEXT UNIQUE NOT NULL,
                mobile TEXT,
                password_hash TEXT NOT NULL,
                created_at TEXT DEFAULT (datetime('now','localtime')),
                profile_json TEXT,
                preferences_json TEXT,
                learning_type TEXT,
                base_reading_speed REAL,
                base_focus_time REAL,
                assessment_done INTEGER DEFAULT 0
            )
        """)
        try:
            conn.execute("ALTER TABLE users ADD COLUMN learning_type TEXT")
        except Exception:
            pass
        try:
            conn.execute("ALTER TABLE users ADD COLUMN base_reading_speed REAL")
        except Exception:
            pass
        try:
            conn.execute("ALTER TABLE users ADD COLUMN base_focus_time REAL")
        except Exception:
            pass
        try:
            conn.execute("ALTER TABLE users ADD COLUMN assessment_done INTEGER DEFAULT 0")
        except Exception:
            pass
        conn.execute("""
            CREATE TABLE IF NOT EXISTS user_sessions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                started_at TEXT DEFAULT (datetime('now','localtime')),
                ended_at TEXT,
                focus_score REAL,
                adaptation_summary TEXT,
                FOREIGN KEY (user_id) REFERENCES users(id)
            )
        """)


def ensure_user_tables(conn, user_id):
    """Create per-user tables if they do not exist."""
    suffix = str(user_id)
    conn.execute(f"""
        CREATE TABLE IF NOT EXISTS content_{suffix} (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            title TEXT,
            file_path TEXT,
            chunk_count INTEGER DEFAULT 0,
            topics_json TEXT,
            created_at TEXT DEFAULT (datetime('now','localtime'))
        )
    """)
    conn.execute(f"""
        CREATE TABLE IF NOT EXISTS chunks_{suffix} (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            content_id INTEGER,
            chunk_index INTEGER,
            text_content TEXT,
            topic TEXT,
            word_count INTEGER,
            FOREIGN KEY (content_id) REFERENCES content_{suffix}(id)
        )
    """)
    try:
        conn.execute(f"ALTER TABLE chunks_{suffix} ADD COLUMN word_count INTEGER")
    except Exception:
        pass
    conn.execute(f"""
        CREATE TABLE IF NOT EXISTS sessions_{suffix} (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            started_at TEXT DEFAULT (datetime('now','localtime')),
            ended_at TEXT,
            focus_log_json TEXT,
            scroll_events_json TEXT,
            idle_seconds REAL DEFAULT 0,
            tab_switches INTEGER DEFAULT 0
        )
    """)
    conn.execute(f"""
        CREATE TABLE IF NOT EXISTS performance_{suffix} (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            session_id INTEGER,
            activity_type TEXT,
            score REAL,
            reading_wpm REAL,
            quiz_answers_json TEXT,
            created_at TEXT DEFAULT (datetime('now','localtime')),
            FOREIGN KEY (session_id) REFERENCES sessions_{suffix}(id)
        )
    """)
    conn.execute(f"""
        CREATE TABLE IF NOT EXISTS gamification_{suffix} (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            points INTEGER DEFAULT 0,
            streak_days INTEGER DEFAULT 0,
            level INTEGER DEFAULT 1,
            last_activity_date TEXT,
            updated_at TEXT DEFAULT (datetime('now','localtime'))
        )
    """)
    conn.execute(f"""
        CREATE TABLE IF NOT EXISTS adaptations_{suffix} (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            session_id INTEGER,
            trigger_type TEXT,
            adaptation_json TEXT,
            created_at TEXT DEFAULT (datetime('now','localtime')),
            FOREIGN KEY (session_id) REFERENCES sessions_{suffix}(id)
        )
    """)
    conn.execute(f"""
        CREATE TABLE IF NOT EXISTS summaries_{suffix} (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            content_id INTEGER NOT NULL,
            mode TEXT NOT NULL,
            page_number INTEGER NOT NULL,
            summary_text TEXT,
            created_at TEXT DEFAULT (datetime('now','localtime')),
            UNIQUE(content_id, mode, page_number),
            FOREIGN KEY (content_id) REFERENCES content_{suffix}(id)
        )
    """)
    conn.execute(f"""
        CREATE TABLE IF NOT EXISTS quiz_{suffix} (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            content_id INTEGER NOT NULL,
            mode TEXT NOT NULL,
            question_type TEXT NOT NULL,
            question_text TEXT NOT NULL,
            options_json TEXT,
            correct_answer TEXT NOT NULL,
            page_number INTEGER,
            created_at TEXT DEFAULT (datetime('now','localtime')),
            FOREIGN KEY (content_id) REFERENCES content_{suffix}(id)
        )
    """)
    conn.execute(f"""
        CREATE TABLE IF NOT EXISTS pdf_feedback_{suffix} (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            content_id INTEGER NOT NULL,
            understanding TEXT NOT NULL,
            difficulty TEXT NOT NULL,
            engagement TEXT NOT NULL,
            created_at TEXT DEFAULT (datetime('now','localtime')),
            UNIQUE(content_id),
            FOREIGN KEY (content_id) REFERENCES content_{suffix}(id)
        )
    """)
    conn.execute(f"""
        CREATE TABLE IF NOT EXISTS rechunk_usage_{suffix} (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            content_id INTEGER NOT NULL,
            chunk_index INTEGER NOT NULL,
            session_id INTEGER,
            created_at TEXT DEFAULT (datetime('now','localtime')),
            FOREIGN KEY (content_id) REFERENCES content_{suffix}(id)
        )
    """)
    conn.execute(f"""
        CREATE TABLE IF NOT EXISTS chunk_completion_{suffix} (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            content_id INTEGER NOT NULL,
            chunk_index INTEGER NOT NULL,
            session_id INTEGER,
            active_seconds REAL NOT NULL,
            expected_seconds REAL,
            reading_wpm REAL,
            completed_at TEXT DEFAULT (datetime('now','localtime')),
            FOREIGN KEY (content_id) REFERENCES content_{suffix}(id)
        )
    """)
    conn.execute(f"""
        CREATE TABLE IF NOT EXISTS adaptation_state_{suffix} (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            chunk_size_words INTEGER DEFAULT 250,
            suggest_tts INTEGER DEFAULT 0,
            summary_detail TEXT DEFAULT 'normal',
            last_updated TEXT DEFAULT (datetime('now','localtime'))
        )
    """)
    try:
        conn.execute(f"ALTER TABLE quiz_{suffix} ADD COLUMN chunk_index INTEGER")
    except Exception:
        pass
    try:
        conn.execute(f"ALTER TABLE performance_{suffix} ADD COLUMN quiz_time_seconds REAL")
    except Exception:
        pass
    try:
        conn.execute(f"ALTER TABLE gamification_{suffix} ADD COLUMN badges_json TEXT")
    except Exception:
        pass


def ensure_user_row_gamification(conn, user_id):
    """Ensure one gamification row exists for user."""
    suffix = str(user_id)
    cur = conn.execute(f"SELECT id FROM gamification_{suffix} LIMIT 1")
    if cur.fetchone() is None:
        conn.execute(f"INSERT INTO gamification_{suffix} (points, streak_days, level) VALUES (0, 0, 1)")


def ensure_user_folders(user_id):
    """Create per-user directories: users/{user_id}/content/, etc."""
    root = os.path.join(config.USER_DATA_ROOT, str(user_id))
    for name in ("content", "generated", "reports"):
        os.makedirs(os.path.join(root, name), exist_ok=True)


def insert_user(conn, email, password_hash, username=None, full_name=None, mobile=None, profile_json=None, preferences_json=None, learning_type=None):
    """Insert a new user; returns new user id."""
    cur = conn.execute(
        """INSERT INTO users (username, full_name, email, mobile, password_hash, profile_json, preferences_json, learning_type)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
        (
            (username or "").strip() or None,
            (full_name or "").strip() or None,
            email,
            (mobile or "").strip() or None,
            password_hash,
            profile_json or "{}",
            preferences_json or "{}",
            (learning_type or "").strip() or None,
        ),
    )
    return cur.lastrowid


def get_user_by_email(conn, email):
    """Return user row dict or None."""
    cur = conn.execute("SELECT * FROM users WHERE email = ?", (email,))
    row = cur.fetchone()
    return dict(row) if row else None


def get_user_by_username(conn, username):
    """Return user row dict or None. Lookup is case-insensitive."""
    raw = (username or "").strip()
    if not raw:
        return None
    cur = conn.execute("SELECT * FROM users WHERE LOWER(username) = LOWER(?)", (raw,))
    row = cur.fetchone()
    return dict(row) if row else None


def get_user_by_id(conn, user_id):
    """Return user row dict or None."""
    cur = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,))
    row = cur.fetchone()
    return dict(row) if row else None


def get_all_user_ids(conn):
    """Return list of all user ids (for adaptive model training)."""
    cur = conn.execute("SELECT id FROM users ORDER BY id")
    return [r[0] for r in cur.fetchall()]


def get_rechunk_count(conn, user_id):
    """Return total number of re-chunk requests for this user."""
    try:
        cur = conn.execute(f"SELECT COUNT(*) FROM rechunk_usage_{user_id}")
        return cur.fetchone()[0] or 0
    except Exception:
        return 0


def get_quiz_avg_score(conn, user_id, limit=100):
    """Return average quiz score (0-1) for recent attempts, or None if none."""
    try:
        cur = conn.execute(
            f"""SELECT AVG(score) FROM (
                SELECT score FROM performance_{user_id}
                WHERE activity_type = 'quiz' ORDER BY created_at DESC LIMIT ?
            ) AS sub""",
            (limit,),
        )
        row = cur.fetchone()
        val = row[0] if row else None
        return float(val) if val is not None else None
    except Exception:
        return None


def update_user_profile(conn, user_id, profile_json):
    """Update user profile_json."""
    conn.execute("UPDATE users SET profile_json = ? WHERE id = ?", (profile_json, user_id))


def update_user_reading_baseline(conn, user_id, base_reading_speed, base_focus_time):
    """Store initial reading speed assessment baseline."""
    conn.execute(
        "UPDATE users SET base_reading_speed = ?, base_focus_time = ?, assessment_done = 1 WHERE id = ?",
        (float(base_reading_speed), float(base_focus_time), user_id),
    )


def update_user_preferences(conn, user_id, preferences_json):
    """Update user preferences_json (e.g. learning_mode)."""
    conn.execute("UPDATE users SET preferences_json = ? WHERE id = ?", (preferences_json, user_id))


def get_user_gamification(conn, user_id):
    """Return single gamification row for user."""
    cur = conn.execute(f"SELECT * FROM gamification_{user_id} ORDER BY id DESC LIMIT 1")
    row = cur.fetchone()
    return dict(row) if row else None


def update_gamification(conn, user_id, points_delta=0, streak_days=None, level=None, last_activity_date=None):
    """Update or insert gamification row for user.
    When last_activity_date is provided (e.g. YYYY-MM-DD), it is stored for streak calculation."""
    ensure_user_row_gamification(conn, user_id)
    row = get_user_gamification(conn, user_id)
    if not row:
        return
    new_points = (row.get("points") or 0) + points_delta
    new_streak = streak_days if streak_days is not None else (row.get("streak_days") or 0)
    new_level = level if level is not None else (row.get("level") or 1)
    last_date = last_activity_date if last_activity_date is not None else row.get("last_activity_date")
    conn.execute(
        f"UPDATE gamification_{user_id} SET points = ?, streak_days = ?, level = ?, last_activity_date = ?, updated_at = datetime('now','localtime') WHERE id = ?",
        (new_points, new_streak, new_level, last_date, row["id"]),
    )


def insert_session(conn, user_id, focus_log_json=None, scroll_events_json=None, idle_seconds=0, tab_switches=0):
    """Start a session; returns session id."""
    suffix = str(user_id)
    cur = conn.execute(
        f"INSERT INTO sessions_{suffix} (focus_log_json, scroll_events_json, idle_seconds, tab_switches) VALUES (?, ?, ?, ?)",
        (focus_log_json or "[]", scroll_events_json or "[]", idle_seconds, tab_switches),
    )
    return cur.lastrowid


def end_session(conn, user_id, session_id, idle_seconds=None, tab_switches=None, focus_log_json=None):
    """Set ended_at for session and optionally update focus metrics (idle_seconds, tab_switches, focus_log_json)."""
    if idle_seconds is not None or tab_switches is not None or focus_log_json is not None:
        updates = ["ended_at = datetime('now','localtime')"]
        params = []
        if idle_seconds is not None:
            updates.append("idle_seconds = ?")
            params.append(float(idle_seconds))
        if tab_switches is not None:
            updates.append("tab_switches = ?")
            params.append(int(tab_switches))
        if focus_log_json is not None:
            updates.append("focus_log_json = ?")
            params.append(json.dumps(focus_log_json) if isinstance(focus_log_json, list) else focus_log_json)
        params.append(session_id)
        conn.execute(
            f"UPDATE sessions_{user_id} SET " + ", ".join(updates) + " WHERE id = ?",
            params,
        )
    else:
        conn.execute(f"UPDATE sessions_{user_id} SET ended_at = datetime('now','localtime') WHERE id = ?", (session_id,))


def insert_focus_log(conn, user_id, session_id, focus_log_json, idle_seconds=None, tab_switches=None):
    """Update session with latest focus log and optional focus metrics."""
    updates = ["focus_log_json = ?"]
    params = [focus_log_json]
    if idle_seconds is not None:
        updates.append("idle_seconds = ?")
        params.append(float(idle_seconds))
    if tab_switches is not None:
        updates.append("tab_switches = ?")
        params.append(int(tab_switches))
    params.append(session_id)
    conn.execute(
        f"UPDATE sessions_{user_id} SET " + ", ".join(updates) + " WHERE id = ?",
        params,
    )


def get_content_list(conn, user_id):
    """Return list of content rows for user with actual chunk_count from chunks table."""
    suffix = str(user_id)
    cur = conn.execute(
        f"""SELECT c.id, c.title, c.file_path,
            (SELECT COUNT(*) FROM chunks_{suffix} ch WHERE ch.content_id = c.id) AS chunk_count,
            c.topics_json, c.created_at
            FROM content_{suffix} c ORDER BY c.created_at DESC"""
    )
    return [dict(r) for r in cur.fetchall()]


def insert_content(conn, user_id, title, file_path, chunk_count=0, topics_json="[]"):
    """Insert content record; returns id."""
    cur = conn.execute(
        f"INSERT INTO content_{user_id} (title, file_path, chunk_count, topics_json) VALUES (?, ?, ?, ?)",
        (title, file_path, chunk_count, topics_json),
    )
    return cur.lastrowid


def get_content_by_id(conn, user_id, content_id):
    """Return single content row or None."""
    cur = conn.execute(f"SELECT * FROM content_{user_id} WHERE id = ?", (content_id,))
    row = cur.fetchone()
    return dict(row) if row else None


def get_chunks_for_content(conn, user_id, content_id):
    """Return chunks for a content id."""
    cur = conn.execute(
        f"SELECT * FROM chunks_{user_id} WHERE content_id = ? ORDER BY chunk_index",
        (content_id,),
    )
    return [dict(r) for r in cur.fetchall()]


def insert_chunk(conn, user_id, content_id, chunk_index, text_content, topic="General", word_count=None):
    """Insert one chunk for content."""
    conn.execute(
        f"INSERT INTO chunks_{user_id} (content_id, chunk_index, text_content, topic, word_count) VALUES (?, ?, ?, ?, ?)",
        (content_id, chunk_index, text_content or "", topic, word_count),
    )


def replace_chunks_from_texts(conn, user_id, content_id, page_texts):
    """Replace all chunks for this content. page_texts is list of strings or list of dicts with 'text' and optional 'word_count'."""
    conn.execute(f"DELETE FROM chunks_{user_id} WHERE content_id = ?", (content_id,))
    for i, item in enumerate(page_texts):
        if isinstance(item, dict):
            text = (item.get("text") or "").strip()
            wc = item.get("word_count")
        else:
            text = (item or "").strip()
            wc = len(text.split()) if text else None
        insert_chunk(conn, user_id, content_id, i, text, "General", word_count=wc)
    conn.execute(
        f"UPDATE content_{user_id} SET chunk_count = ? WHERE id = ?",
        (len(page_texts), content_id),
    )


def get_recent_sessions(conn, user_id, limit=10, days=None):
    """Return recent sessions. days: only sessions started in the last N days (optional)."""
    suffix = str(user_id)
    if days is not None and isinstance(days, int) and days > 0:
        modifier = f"-{days} days"
        cur = conn.execute(
            f"""SELECT * FROM sessions_{suffix}
                WHERE started_at >= datetime('now', ?, 'localtime')
                ORDER BY started_at DESC LIMIT ?""",
            (modifier, limit),
        )
    else:
        cur = conn.execute(
            f"SELECT * FROM sessions_{suffix} ORDER BY started_at DESC LIMIT ?",
            (limit,),
        )
    return [dict(r) for r in cur.fetchall()]


def get_session_by_id(conn, user_id, session_id):
    """Return one session row by id, or None."""
    cur = conn.execute(
        f"SELECT * FROM sessions_{user_id} WHERE id = ?",
        (session_id,),
    )
    row = cur.fetchone()
    return dict(row) if row else None


def get_recent_performance(conn, user_id, limit=20, days=None):
    """Return recent performance rows. days: only rows from the last N days (optional)."""
    suffix = str(user_id)
    if days is not None and isinstance(days, int) and days > 0:
        modifier = f"-{days} days"
        cur = conn.execute(
            f"""SELECT * FROM performance_{suffix}
                WHERE created_at >= datetime('now', ?, 'localtime')
                ORDER BY created_at DESC LIMIT ?""",
            (modifier, limit),
        )
    else:
        cur = conn.execute(
            f"SELECT * FROM performance_{suffix} ORDER BY created_at DESC LIMIT ?",
            (limit,),
        )
    return [dict(r) for r in cur.fetchall()]


def get_summaries_for_content_mode(conn, user_id, content_id, mode):
    """Return list of summaries for content and mode, ordered by page_number."""
    cur = conn.execute(
        f"SELECT * FROM summaries_{user_id} WHERE content_id = ? AND mode = ? ORDER BY page_number",
        (content_id, mode),
    )
    return [dict(r) for r in cur.fetchall()]


def upsert_summary_row(conn, user_id, content_id, mode, page_number, summary_text):
    """Insert or update one summary row. Uses ON CONFLICT to avoid UNIQUE violation."""
    suffix = str(user_id)
    conn.execute(
        f"""INSERT INTO summaries_{suffix} (content_id, mode, page_number, summary_text)
           VALUES (?, ?, ?, ?)
           ON CONFLICT(content_id, mode, page_number) DO UPDATE SET summary_text = excluded.summary_text""",
        (content_id, mode, page_number, summary_text),
    )


def get_quiz_for_content_mode(conn, user_id, content_id, mode):
    """Return list of quiz questions for content and mode (legacy: all questions)."""
    cur = conn.execute(
        f"SELECT * FROM quiz_{user_id} WHERE content_id = ? AND mode = ? ORDER BY id",
        (content_id, mode),
    )
    return [dict(r) for r in cur.fetchall()]


def delete_quiz_for_content_mode(conn, user_id, content_id, mode):
    """Remove all quiz questions for this content and mode (e.g. before regenerating after re-chunk)."""
    conn.execute(f"DELETE FROM quiz_{user_id} WHERE content_id = ? AND mode = ?", (content_id, mode))


def delete_summaries_for_content_mode(conn, user_id, content_id, mode):
    """Remove all summaries for this content and mode."""
    conn.execute(f"DELETE FROM summaries_{user_id} WHERE content_id = ? AND mode = ?", (content_id, mode))


def get_quiz_for_content_mode_chunk(conn, user_id, content_id, mode, chunk_index):
    """Return quiz questions for content, mode, and chunk_index. chunk_index can be None for legacy."""
    suffix = str(user_id)
    if chunk_index is None:
        cur = conn.execute(
            f"SELECT * FROM quiz_{suffix} WHERE content_id = ? AND mode = ? AND (chunk_index IS NULL OR chunk_index = 0) ORDER BY id",
            (content_id, mode),
        )
    else:
        cur = conn.execute(
            f"SELECT * FROM quiz_{suffix} WHERE content_id = ? AND mode = ? AND chunk_index = ? ORDER BY id",
            (content_id, mode, chunk_index),
        )
    return [dict(r) for r in cur.fetchall()]


def insert_quiz_question(conn, user_id, content_id, mode, question_type, question_text, options_json, correct_answer, page_number=None, chunk_index=None):
    """Insert one quiz question. chunk_index links question to a specific chunk for per-chunk quiz."""
    suffix = str(user_id)
    cur = conn.execute(
        f"""INSERT INTO quiz_{suffix} (content_id, mode, question_type, question_text, options_json, correct_answer, page_number, chunk_index)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
        (content_id, mode, question_type, question_text, options_json or "[]", correct_answer, page_number, chunk_index),
    )
    return cur.lastrowid


def get_quiz_question_by_id(conn, user_id, question_id):
    """Return one quiz question row by id."""
    cur = conn.execute(f"SELECT * FROM quiz_{user_id} WHERE id = ?", (question_id,))
    row = cur.fetchone()
    return dict(row) if row else None


def insert_quiz_attempt(conn, user_id, content_id, question_id, user_answer, correct, score, session_id=None, quiz_time_seconds=None):
    """Log a quiz answer for performance. session_id and quiz_time_seconds optional."""
    suffix = str(user_id)
    answers_json = json.dumps({
        "content_id": content_id,
        "question_id": question_id,
        "user_answer": user_answer,
        "correct": correct,
    })
    if quiz_time_seconds is not None:
        conn.execute(
            f"""INSERT INTO performance_{suffix} (session_id, activity_type, score, quiz_answers_json, quiz_time_seconds)
               VALUES (?, 'quiz', ?, ?, ?)""",
            (session_id, 1.0 if correct else 0.0, answers_json, quiz_time_seconds),
        )
    else:
        conn.execute(
            f"""INSERT INTO performance_{suffix} (session_id, activity_type, score, quiz_answers_json)
               VALUES (?, 'quiz', ?, ?)""",
            (session_id, 1.0 if correct else 0.0, answers_json),
        )


def insert_pdf_feedback(conn, user_id, content_id, understanding, difficulty, engagement):
    """Store post-PDF feedback. Replaces existing feedback for this content."""
    suffix = str(user_id)
    conn.execute(
        f"""INSERT INTO pdf_feedback_{suffix} (content_id, understanding, difficulty, engagement)
           VALUES (?, ?, ?, ?)
           ON CONFLICT(content_id) DO UPDATE SET
             understanding = excluded.understanding,
             difficulty = excluded.difficulty,
             engagement = excluded.engagement""",
        (content_id, understanding, difficulty, engagement),
    )


def get_pdf_feedback(conn, user_id, content_id):
    """Return feedback row for content or None."""
    cur = conn.execute(
        f"SELECT * FROM pdf_feedback_{user_id} WHERE content_id = ?",
        (content_id,),
    )
    row = cur.fetchone()
    return dict(row) if row else None


def insert_rechunk_usage(conn, user_id, content_id, chunk_index, session_id=None):
    """Record that user requested re-chunk / simpler version for this chunk."""
    conn.execute(
        f"""INSERT INTO rechunk_usage_{user_id} (content_id, chunk_index, session_id) VALUES (?, ?, ?)""",
        (content_id, chunk_index, session_id),
    )


def insert_chunk_completion(conn, user_id, content_id, chunk_index, session_id, active_seconds, expected_seconds=None, reading_wpm=None):
    """Record that user completed a chunk (for expected vs actual time and per-chunk quiz unlock)."""
    conn.execute(
        f"""INSERT INTO chunk_completion_{user_id} (content_id, chunk_index, session_id, active_seconds, expected_seconds, reading_wpm)
           VALUES (?, ?, ?, ?, ?, ?)""",
        (content_id, chunk_index, session_id, active_seconds, expected_seconds, reading_wpm),
    )


def get_chunks_completed_for_content(conn, user_id, content_id, session_id=None):
    """Return set of chunk_index values that have been completed for this content (optionally in this session)."""
    if session_id is not None:
        cur = conn.execute(
            f"""SELECT DISTINCT chunk_index FROM chunk_completion_{user_id}
               WHERE content_id = ? AND session_id = ? ORDER BY chunk_index""",
            (content_id, session_id),
        )
    else:
        cur = conn.execute(
            f"""SELECT DISTINCT chunk_index FROM chunk_completion_{user_id} WHERE content_id = ? ORDER BY chunk_index""",
            (content_id,),
        )
    return {r[0] for r in cur.fetchall()}


def get_chunk_completion_stats(conn, user_id, content_id=None, limit=50):
    """Return recent chunk completions for dashboard (time per chunk). content_id optional."""
    suffix = str(user_id)
    if content_id is not None:
        cur = conn.execute(
            f"""SELECT * FROM chunk_completion_{suffix} WHERE content_id = ? ORDER BY completed_at DESC LIMIT ?""",
            (content_id, limit),
        )
    else:
        cur = conn.execute(
            f"""SELECT * FROM chunk_completion_{suffix} ORDER BY completed_at DESC LIMIT ?""",
            (limit,),
        )
    return [dict(r) for r in cur.fetchall()]


def get_adaptation_state(conn, user_id):
    """Return current adaptation state for user (chunk_size_words, suggest_tts, summary_detail). Creates row if missing."""
    suffix = str(user_id)
    cur = conn.execute(f"SELECT * FROM adaptation_state_{suffix} ORDER BY id DESC LIMIT 1")
    row = cur.fetchone()
    if row:
        return dict(row)
    conn.execute(
        f"""INSERT INTO adaptation_state_{suffix} (chunk_size_words, suggest_tts, summary_detail)
           VALUES (250, 0, 'normal')""",
    )
    cur = conn.execute(f"SELECT * FROM adaptation_state_{suffix} ORDER BY id DESC LIMIT 1")
    row = cur.fetchone()
    return dict(row) if row else {"chunk_size_words": 250, "suggest_tts": 0, "summary_detail": "normal"}


def set_adaptation_state(conn, user_id, chunk_size_words=None, suggest_tts=None, summary_detail=None):
    """Update adaptation state. Only provided fields are updated."""
    row = get_adaptation_state(conn, user_id)
    sid = row.get("id")
    cw = chunk_size_words if chunk_size_words is not None else row.get("chunk_size_words", 250)
    st = suggest_tts if suggest_tts is not None else row.get("suggest_tts", 0)
    sd = summary_detail if summary_detail is not None else row.get("summary_detail", "normal")
    conn.execute(
        f"""UPDATE adaptation_state_{user_id} SET chunk_size_words = ?, suggest_tts = ?, summary_detail = ?, last_updated = datetime('now','localtime') WHERE id = ?""",
        (cw, st, sd, sid),
    )
