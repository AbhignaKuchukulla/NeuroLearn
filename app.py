import io
import os
import json
from datetime import date, timedelta

from flask import Flask, request, redirect, url_for, render_template, session, flash, jsonify, send_file
from flask_cors import CORS
from werkzeug.utils import secure_filename
from werkzeug.security import generate_password_hash, check_password_hash

import config
import db
import ml_gen
import ml_adaptive

app = Flask(__name__)
app.config["SECRET_KEY"] = config.SECRET_KEY
app.config["MAX_CONTENT_LENGTH"] = config.MAX_CONTENT_LENGTH
# Allow requests from the Vite dev server (adjust origins in production)
# Include both common dev ports in case Vite picks an alternate port.
CORS(app, supports_credentials=True, resources={r"/api/*": {"origins": ["http://localhost:5173", "http://localhost:5174", "http://localhost:5175"]}})

# Path to built React client (production). If present, serve index.html for main routes.
CLIENT_DIST = os.path.join(os.path.dirname(__file__), "client", "dist")

def _serve_client_index_if_built():
    """Return the built client index.html if it exists, else None."""
    try:
        if os.path.isdir(CLIENT_DIST):
            index_path = os.path.join(CLIENT_DIST, "index.html")
            if os.path.isfile(index_path):
                return send_file(index_path)
    except Exception:
        pass
    return None


def _apply_activity_streak(conn, user_id, points_delta):
    """Update gamification with points and day streak. Streak = consecutive calendar days with activity.
    Activity today: if last_activity was yesterday -> streak+1; if earlier or none -> streak=1; if already today -> keep streak."""
    today_iso = date.today().isoformat()
    yesterday_iso = (date.today() - timedelta(days=1)).isoformat()
    row = db.get_user_gamification(conn, user_id)
    last = (row or {}).get("last_activity_date") or ""
    streak = (row or {}).get("streak_days") or 0
    if not last or last < yesterday_iso:
        new_streak = 1
    elif last == yesterday_iso:
        new_streak = streak + 1
    else:
        new_streak = streak  # already active today
    db.update_gamification(
        conn, user_id,
        points_delta=points_delta,
        streak_days=new_streak,
        last_activity_date=today_iso,
    )


def require_login(f):
    """Decorator: redirect to login if no user in session."""
    def wrapped(*args, **kwargs):
        if "user_id" not in session:
            # If this is an API call, return JSON with 401 so SPA can handle it.
            if request.path.startswith('/api/') or request.headers.get('X-Requested-With') == 'XMLHttpRequest':
                return jsonify({"error": "login_required"}), 401
            # Otherwise redirect to login page for normal requests.
            flash("Please log in to continue.", "info")
            return redirect(url_for("login"))
        return f(*args, **kwargs)
    wrapped.__name__ = f.__name__
    return wrapped


@app.route("/api/progress")
@require_login
def api_progress():
    """Return progress data as JSON for SPA clients."""
    user_id = get_current_user_id()
    limit_sessions = _parse_int_param(request, "limit_sessions", 30, 1, 200)
    days_sessions = request.args.get("days_sessions")
    days_sessions_int = int(days_sessions) if (days_sessions and days_sessions.isdigit()) else None
    limit_performance = _parse_int_param(request, "limit_performance", 50, 1, 500)
    days_performance = request.args.get("days_performance")
    days_performance_int = int(days_performance) if (days_performance and days_performance.isdigit()) else None

    with db.get_db() as conn:
        gamification = db.get_user_gamification(conn, user_id) or {"points": 0, "streak_days": 0, "level": 1}
        recent_sessions = db.get_recent_sessions(conn, user_id, limit=limit_sessions, days=days_sessions_int)
        recent_performance = db.get_recent_performance(conn, user_id, limit=limit_performance, days=days_performance_int)
        content_list = db.get_content_list(conn, user_id)

    return jsonify({
        "ok": True,
        "gamification": gamification,
        "recent_sessions": recent_sessions,
        "recent_performance": recent_performance,
        "content_list": content_list,
    })



def get_current_user_id():
    """Return user_id from session or None."""
    return session.get("user_id")


def get_learning_mode():
    """Return current learning mode from session; default combined."""
    return session.get("learning_mode") or "combined"


def _profile_incomplete(user):
    """Return True if user has not completed ADHD/Dyslexia profile quiz (saved at least once)."""
    try:
        profile = json.loads(user.get("profile_json") or "{}")
        return "adhd_quiz" not in profile or "dyslexia_quiz" not in profile
    except (TypeError, ValueError):
        return True


# ---------- System init (run once on startup) ----------
def on_startup():
    db.init_database()
    os.makedirs(config.USER_DATA_ROOT, exist_ok=True)
    os.makedirs(os.path.dirname(config.DATABASE_PATH), exist_ok=True)


@app.before_request
def before_request():
    if not os.path.exists(config.DATABASE_PATH):
        on_startup()


@app.route('/api/whoami')
def api_whoami():
    """Return minimal user info for SPA header to determine login state."""
    user_id = get_current_user_id()
    if not user_id:
        return jsonify({'ok': False, 'error': 'not_authenticated'}), 401
    with db.get_db() as conn:
        user = db.get_user_by_id(conn, user_id)
    if not user:
        return jsonify({'ok': False, 'error': 'not_authenticated'}), 401
    return jsonify({'ok': True, 'user': {'id': user['id'], 'username': user.get('username'), 'email': user.get('email')}})


@app.route('/favicon.ico')
def favicon_redirect():
    # Redirect legacy /favicon.ico requests to the static SVG favicon
    return redirect('/static/favicon.svg')


# ---------- Routes ----------
@app.route("/")
def index():
    if get_current_user_id():
        return redirect(url_for("dashboard"))
    served = _serve_client_index_if_built()
    if served:
        return served
    return render_template("index.html")


@app.route("/login", methods=["GET", "POST"])
def login():
    if request.method == "POST":
        username = (request.form.get("username") or "").strip()
        password = request.form.get("password") or ""
        if not username or not password:
            flash("Username and password are required.", "error")
            return render_template("login.html")
        with db.get_db() as conn:
            user = db.get_user_by_username(conn, username)
            if not user:
                flash("Invalid username or password.", "error")
                return render_template("login.html")
            stored = user.get("password_hash") or ""
            if stored.startswith("scrypt:") or stored.startswith("pbkdf2:"):
                ok = check_password_hash(stored, password)
            else:
                ok = stored == password
            if not ok:
                flash("Invalid username or password.", "error")
                return render_template("login.html")
            session["user_id"] = user["id"]
            session["email"] = user.get("email") or ""
            session["learning_mode"] = (user.get("learning_type") or "combined").lower()
        flash("Welcome back!", "success")
        if user.get("assessment_done"):
            return redirect(url_for("dashboard"))
        return redirect(url_for("reading_speed_assessment"))
    # If client build exists, serve SPA index for GET so React handles routing
    served = _serve_client_index_if_built()
    if served:
        return served
    return render_template("login.html")


LEARNING_TYPE_CHOICES = ("adhd", "dyslexia", "both")


@app.route("/register", methods=["GET", "POST"])
def register():
    if request.method == "POST":
        email = (request.form.get("email") or "").strip().lower()
        password = request.form.get("password") or ""
        confirm = request.form.get("confirm_password") or ""
        learning_type = (request.form.get("learning_type") or "").strip().lower()
        full_name = (request.form.get("full_name") or "").strip()
        username = (request.form.get("username") or "").strip()
        mobile = (request.form.get("mobile") or "").strip()
        if not username:
            flash("Username is required.", "error")
            return render_template("register.html")
        if not full_name:
            flash("Full name is required.", "error")
            return render_template("register.html")
        if not email:
            flash("Email is required.", "error")
            return render_template("register.html")
        if not mobile:
            flash("Mobile number is required.", "error")
            return render_template("register.html")
        if not password:
            flash("Password is required.", "error")
            return render_template("register.html")
        if password != confirm:
            flash("Passwords do not match.", "error")
            return render_template("register.html")
        if len(password) < 8:
            flash("Password must be at least 8 characters.", "error")
            return render_template("register.html")
        if learning_type not in LEARNING_TYPE_CHOICES:
            flash("Please select a learning type (ADHD, Dyslexia, or Both).", "error")
            return render_template("register.html")
        with db.get_db() as conn:

            if username and db.get_user_by_username(conn, username):
                flash("This username is already taken.", "error")
                return render_template("register.html")
            password_hash = generate_password_hash(password, method="pbkdf2:sha256")
            user_id = db.insert_user(
                conn, email, password_hash,
                username=username or None, full_name=full_name or None, mobile=mobile or None,
                profile_json="{}", learning_type=learning_type,
            )
            db.ensure_user_tables(conn, user_id)
            db.ensure_user_row_gamification(conn, user_id)
        db.ensure_user_folders(user_id)
        flash("Account created. Please log in to continue.", "success")
        return redirect(url_for("login"))
    served = _serve_client_index_if_built()
    if served:
        return served
    return render_template("register.html", learning_type_choices=LEARNING_TYPE_CHOICES)


@app.route('/api/login', methods=['POST'])
def api_login():
    """JSON login endpoint for SPA clients. Accepts {username, password} and sets Flask session cookie."""
    data = request.get_json() or {}
    username = (data.get('username') or '').strip()
    password = data.get('password') or ''
    if not username or not password:
        return jsonify({'ok': False, 'error': 'username and password required'}), 400
    with db.get_db() as conn:
        user = db.get_user_by_username(conn, username)
        if not user:
            return jsonify({'ok': False, 'error': 'invalid username or password'}), 401
        stored = user.get('password_hash') or ''
        if stored.startswith('scrypt:') or stored.startswith('pbkdf2:'):
            ok = check_password_hash(stored, password)
        else:
            ok = stored == password
        if not ok:
            return jsonify({'ok': False, 'error': 'invalid username or password'}), 401
        session['user_id'] = user['id']
        session['email'] = user.get('email') or ''
        session['learning_mode'] = (user.get('learning_type') or 'combined').lower()
    return jsonify({'ok': True})


@app.route('/api/register', methods=['POST'])
def api_register():
    """JSON registration endpoint for SPA clients. Accepts account fields and creates a user."""
    data = request.get_json() or {}
    email = (data.get('email') or '').strip().lower()
    password = data.get('password') or ''
    confirm = data.get('confirm_password') or ''
    learning_type = (data.get('learning_type') or '').strip().lower()
    full_name = (data.get('full_name') or '').strip()
    username = (data.get('username') or '').strip()
    mobile = (data.get('mobile') or '').strip()
    if not username or not full_name or not email or not mobile or not password:
        return jsonify({'ok': False, 'error': 'missing required fields'}), 400
    if password != confirm:
        return jsonify({'ok': False, 'error': 'passwords do not match'}), 400
    if len(password) < 8:
        return jsonify({'ok': False, 'error': 'password must be at least 8 characters'}), 400
    if learning_type not in LEARNING_TYPE_CHOICES:
        return jsonify({'ok': False, 'error': 'invalid learning_type'}), 400
    with db.get_db() as conn:
        if username and db.get_user_by_username(conn, username):
            return jsonify({'ok': False, 'error': 'username taken'}), 400
        password_hash = generate_password_hash(password, method='pbkdf2:sha256')
        user_id = db.insert_user(
            conn, email, password_hash,
            username=username or None, full_name=full_name or None, mobile=mobile or None,
            profile_json='{}', learning_type=learning_type,
        )
        db.ensure_user_tables(conn, user_id)
        db.ensure_user_row_gamification(conn, user_id)
    db.ensure_user_folders(user_id)
    return jsonify({'ok': True})


@app.route('/api/logout', methods=['POST'])
def api_logout():
    session.clear()
    return jsonify({'ok': True})


@app.route("/profile", methods=["GET", "POST"])
@require_login
def profile():
    user_id = get_current_user_id()
    if request.method == "POST":
        with db.get_db() as conn:
            user = db.get_user_by_id(conn, user_id)
            try:
                existing = json.loads((user or {}).get("profile_json") or "{}")
            except (TypeError, ValueError):
                existing = {}
        profile_data = dict(existing)
        profile_data["adhd_quiz"] = {
            "focus_difficulty": request.form.get("focus_difficulty", ""),
            "prefers_short_tasks": request.form.get("prefers_short_tasks", ""),
            "needs_breaks": request.form.get("needs_breaks", ""),
        }
        profile_data["dyslexia_quiz"] = {
            "reading_speed": request.form.get("reading_speed", ""),
            "font_preference": request.form.get("font_preference", "default"),
            "tts_help": request.form.get("tts_help", ""),
        }
        profile_data["customization"] = {
            "font_size": request.form.get("font_size", "1rem"),
            "letter_spacing": request.form.get("letter_spacing", "normal"),
            "line_spacing": request.form.get("line_spacing", "1.6"),
            "tts_speed": request.form.get("tts_speed", "0.9"),
            "dark_mode": request.form.get("dark_mode", "off"),
        }
        with db.get_db() as conn:
            db.update_user_profile(conn, user_id, json.dumps(profile_data))
        flash("Profile saved.", "success")
        redirect_to = request.form.get("redirect") or url_for("dashboard")
        return redirect(redirect_to)
    return redirect(url_for("dashboard"))


@app.route("/logout")
def logout():
    session.clear()
    flash("You have been logged out.", "info")
    return redirect(url_for("index"))


# Fixed sample text for initial reading speed assessment (~350 words)
READING_SPEED_SAMPLE_TEXT = """
Learning is a continuous process that shapes how we understand the world. When you read, your brain actively builds meaning from words and sentences. Different people read at different speeds, and that is normal. What matters is that you comprehend what you read and can use the information later.

Scientists have studied reading for many years. They found that reading speed can vary based on the type of material, your familiarity with the topic, and how focused you feel. Some days you might read faster; other days you might need to go slower. Both are okay.

Many factors affect how well we learn from text. The difficulty of the vocabulary, the structure of the sentences, and the length of the paragraphs all play a role. When content is broken into smaller chunks, it often becomes easier to follow. That is why many learning platforms present information in short sections with clear headings.

Your environment also matters. A quiet space with good lighting can help you concentrate. Reducing distractions from phones or other screens can improve both your speed and your understanding. Taking short breaks when your mind feels tired can help you maintain focus over longer periods.

Everyone has unique strengths. Some people remember what they read very well. Others prefer to take notes or discuss the material. There is no single correct way to learn. The goal is to find methods that work for you and to use them consistently.

Technology can support learning in many ways. Text-to-speech can help if you prefer listening. Different fonts and sizes can make reading more comfortable. Tools that track your progress can motivate you to keep going. The key is to choose options that reduce barriers rather than add stress.

This short passage is part of a reading assessment. When you finish reading, you will click a button to record how long you spent. The system will use that information to personalize your learning experience. There are no right or wrong answers; we only want to understand your natural reading pace so we can adapt the content to you.

Thank you for taking the time to complete this step. Your results will help the platform show you content in a way that fits your pace and supports your focus.
"""


@app.route("/assessment")
@require_login
def reading_speed_assessment():
    """Show initial reading speed assessment (fixed sample text, timer, Finish Reading)."""
    user_id = get_current_user_id()
    with db.get_db() as conn:
        user = db.get_user_by_id(conn, user_id)
        if user and user.get("assessment_done"):
            return redirect(url_for("dashboard"))
    sample_text = READING_SPEED_SAMPLE_TEXT.strip()
    word_count = len(sample_text.split())
    served = _serve_client_index_if_built()
    if served:
        return served
    return render_template("assessment.html", sample_text=sample_text, word_count=word_count)


@app.route("/api/assessment_complete", methods=["POST"])
@require_login
def api_assessment_complete():
    """Store baseline reading speed and focus time from initial assessment."""
    user_id = get_current_user_id()
    data = request.get_json() or {}
    active_seconds = float(data.get("active_reading_seconds") or 0)
    if active_seconds <= 0:
        return jsonify({"ok": False, "error": "active_reading_seconds required"}), 400
    sample_word_count = len(READING_SPEED_SAMPLE_TEXT.strip().split())
    # Base reading speed = words per minute
    base_reading_speed = (sample_word_count / active_seconds) * 60.0 if active_seconds else 0
    base_focus_time = active_seconds
    with db.get_db() as conn:
        db.update_user_reading_baseline(conn, user_id, base_reading_speed, base_focus_time)
    return jsonify({"ok": True, "redirect": url_for("dashboard")})


def _parse_int_param(request, key, default, min_val=None, max_val=None):
    raw = request.args.get(key)
    if raw is None:
        return default
    try:
        n = int(raw)
        if min_val is not None and n < min_val:
            return default
        if max_val is not None and n > max_val:
            return default
        return n
    except ValueError:
        return default


@app.route("/dashboard")
@require_login
def dashboard():
    user_id = get_current_user_id()
    limit_sessions = _parse_int_param(request, "limit_sessions", 10, 1, 100)
    days_sessions = request.args.get("days_sessions")
    days_sessions_int = int(days_sessions) if (days_sessions and days_sessions.isdigit()) else None
    limit_chunks = _parse_int_param(request, "limit_chunks", 20, 1, 100)
    content_id_chunks = request.args.get("content_id_chunks")
    content_id_chunks_int = int(content_id_chunks) if (content_id_chunks and content_id_chunks.isdigit()) else None

    with db.get_db() as conn:
        user = db.get_user_by_id(conn, user_id)
        if user and not user.get("assessment_done"):
            return redirect(url_for("reading_speed_assessment"))
        user = db.get_user_by_id(conn, user_id)
        gamification = db.get_user_gamification(conn, user_id)
        content_list = db.get_content_list(conn, user_id)
        recent_sessions = db.get_recent_sessions(conn, user_id, limit=limit_sessions, days=days_sessions_int)
        recent_performance = db.get_recent_performance(conn, user_id, limit=10)
        chunk_completions = db.get_chunk_completion_stats(conn, user_id, content_id=content_id_chunks_int, limit=limit_chunks)
    gamification = gamification or {"points": 0, "streak_days": 0, "level": 1}
    points = gamification.get("points") or 0
    gamification["level"] = max(1, 1 + (points // 100))
    badges = {}
    badges["consistency"] = (gamification.get("streak_days") or 0) >= 3
    quiz_scores = [p.get("score") or 0 for p in (recent_performance or []) if (p.get("activity_type")) == "quiz"]
    badges["improvement"] = (sum(quiz_scores) / len(quiz_scores) * 100 >= 70) if quiz_scores else False
    badges["focus"] = any((s.get("idle_seconds") or 0) < 60 for s in (recent_sessions or [])[:5])
    gamification["badges"] = badges
    base_reading_speed = (user or {}).get("base_reading_speed")
    served = _serve_client_index_if_built()
    if served:
        return served
    return render_template(
        "dashboard.html",
        gamification=gamification,
        recent_sessions=recent_sessions,
        recent_performance=recent_performance,
        content_list=content_list,
        learning_mode=get_learning_mode(),
        base_reading_speed=base_reading_speed,
        chunk_completions=chunk_completions or [],
        filter_limit_sessions=limit_sessions,
        filter_days_sessions=days_sessions_int,
        filter_limit_chunks=limit_chunks,
        filter_content_id_chunks=content_id_chunks_int,
    )


@app.route('/api/dashboard_data')
@require_login
def api_dashboard_data():
    user_id = get_current_user_id()
    limit_sessions = _parse_int_param(request, 'limit_sessions', 10, 1, 100)
    days_sessions = request.args.get('days_sessions')
    days_sessions_int = int(days_sessions) if (days_sessions and days_sessions.isdigit()) else None
    limit_chunks = _parse_int_param(request, 'limit_chunks', 20, 1, 100)
    content_id_chunks = request.args.get('content_id_chunks')
    content_id_chunks_int = int(content_id_chunks) if (content_id_chunks and content_id_chunks.isdigit()) else None
    with db.get_db() as conn:
        user = db.get_user_by_id(conn, user_id)
        if user and not user.get('assessment_done'):
            return jsonify({'ok': False, 'redirect': url_for('reading_speed_assessment')}), 403
        gamification = db.get_user_gamification(conn, user_id)
        content_list = db.get_content_list(conn, user_id)
        recent_sessions = db.get_recent_sessions(conn, user_id, limit=limit_sessions, days=days_sessions_int)
        recent_performance = db.get_recent_performance(conn, user_id, limit=10)
        chunk_completions = db.get_chunk_completion_stats(conn, user_id, content_id=content_id_chunks_int, limit=limit_chunks)
    gamification = gamification or {'points': 0, 'streak_days': 0, 'level': 1}
    points = gamification.get('points') or 0
    gamification['level'] = max(1, 1 + (points // 100))
    badges = {}
    badges['consistency'] = (gamification.get('streak_days') or 0) >= 3
    quiz_scores = [p.get('score') or 0 for p in (recent_performance or []) if (p.get('activity_type')) == 'quiz']
    badges['improvement'] = (sum(quiz_scores) / len(quiz_scores) * 100 >= 70) if quiz_scores else False
    badges['focus'] = any((s.get('idle_seconds') or 0) < 60 for s in (recent_sessions or [])[:5])
    gamification['badges'] = badges
    return jsonify({
        'ok': True,
        'gamification': gamification,
        'recent_sessions': recent_sessions,
        'recent_performance': recent_performance,
        'content_list': content_list,
        'base_reading_speed': (user or {}).get('base_reading_speed'),
        'chunk_completions': chunk_completions or [],
    })


# Development helper: return JSON tracebacks for API routes when Flask debug is enabled
if app.debug:
    import traceback as _traceback

    @app.errorhandler(Exception)
    def _dev_exception_handler(e):
        tb = _traceback.format_exc()
        print(tb)
        if request.path.startswith('/api/'):
            return jsonify({'ok': False, 'error': str(e), 'trace': tb}), 500
        raise e


@app.route('/api/contents')
@require_login
def api_contents():
    user_id = get_current_user_id()
    with db.get_db() as conn:
        content_list = db.get_content_list(conn, user_id)
    return jsonify({'ok': True, 'content_list': content_list})


@app.route('/api/content/<int:content_id>')
@require_login
def api_content_detail(content_id):
    user_id = get_current_user_id()
    tab = request.args.get('tab', 'study')
    mode = get_learning_mode()
    with db.get_db() as conn:
        db.ensure_user_tables(conn, user_id)
        content = db.get_content_by_id(conn, user_id, content_id)
        if not content:
            return jsonify({'ok': False, 'error': 'content not found'}), 404
        chunks = db.get_chunks_for_content(conn, user_id, content_id)
        summaries = db.get_summaries_for_content_mode(conn, user_id, content_id, mode)
        quiz = db.get_quiz_for_content_mode(conn, user_id, content_id, mode)
    quiz_parsed = []
    for q in (quiz or []):
        qd = dict(q)
        qd['options_list'] = json.loads(qd.get('options_json') or '[]')
        quiz_parsed.append(qd)
    return jsonify({'ok': True, 'content': content, 'chunks': chunks or [], 'summaries': summaries or [], 'quiz': quiz_parsed, 'tab': tab, 'mode': mode})


@app.route('/api/learn')
@require_login
def api_learn():
    user_id = get_current_user_id()
    content_id = request.args.get('id', type=int)
    mode = get_learning_mode()
    with db.get_db() as conn:
        db.ensure_user_tables(conn, user_id)
        content_list = db.get_content_list(conn, user_id)
        user = db.get_user_by_id(conn, user_id)
        content = None
        summaries = []
        quiz = []
        if content_id:
            content = db.get_content_by_id(conn, user_id, content_id)
            if content:
                summaries = db.get_summaries_for_content_mode(conn, user_id, content_id, mode)
                quiz = db.get_quiz_for_content_mode(conn, user_id, content_id, mode)
        if not content and content_list:
            content = content_list[0]
            content_id = content['id']
            summaries = db.get_summaries_for_content_mode(conn, user_id, content_id, mode)
            quiz = db.get_quiz_for_content_mode(conn, user_id, content_id, mode)
    quiz_parsed = []
    for q in (quiz or []):
        qd = dict(q)
        qd['options_list'] = json.loads(qd.get('options_json') or '[]')
        quiz_parsed.append(qd)
    return jsonify({'ok': True, 'content': content, 'content_list': content_list or [], 'summaries': summaries or [], 'quiz': quiz_parsed, 'mode': mode})


@app.route('/api/study/<int:content_id>')
@require_login
def api_study(content_id):
    user_id = get_current_user_id()
    mode = get_learning_mode()
    session_id_param = request.args.get('session_id', type=int)
    create_new = request.args.get('new') == '1'
    with db.get_db() as conn:
        db.ensure_user_tables(conn, user_id)
        content = db.get_content_by_id(conn, user_id, content_id)
        if not content:
            return jsonify({'ok': False, 'error': 'content not found'}), 404
        chunks = db.get_chunks_for_content(conn, user_id, content_id)
        summaries = db.get_summaries_for_content_mode(conn, user_id, content_id, mode)
    if not chunks:
        chunks = []
    # build quiz_by_chunk
    quiz_by_chunk = {}
    with db.get_db() as conn:
        chunks_completed = db.get_chunks_completed_for_content(conn, user_id, content_id)
        for ci in sorted(chunks_completed):
            quiz = db.get_quiz_for_content_mode_chunk(conn, user_id, content_id, mode, ci)
            quiz_parsed = []
            for q in (quiz or []):
                qd = dict(q)
                qd['options_list'] = json.loads(qd.get('options_json') or '[]')
                quiz_parsed.append(qd)
            quiz_by_chunk[ci] = quiz_parsed
    return jsonify({'ok': True, 'content': content, 'chunks': chunks, 'summaries': summaries or [], 'quiz_by_chunk': quiz_by_chunk})


@app.route('/api/assessment')
@require_login
def api_assessment():
    sample_text = READING_SPEED_SAMPLE_TEXT.strip()
    word_count = len(sample_text.split())
    return jsonify({'ok': True, 'sample_text': sample_text, 'word_count': word_count})


@app.route("/upload", methods=["GET", "POST"])
@require_login
def upload():
    user_id = get_current_user_id()
    if request.method == "POST":
        file = request.files.get("file")
        title = (request.form.get("title") or "").strip() or "Untitled"
        if not file or file.filename == "":
            flash("Please select a file.", "error")
            return redirect(url_for("learn"))
        if not file.filename.lower().endswith((".pdf", ".txt")):
            flash("Only PDF and TXT files are allowed.", "error")
            return redirect(url_for("learn"))
        filename = secure_filename(file.filename)
        content_dir = os.path.join(config.USER_DATA_ROOT, str(user_id), "content")
        os.makedirs(content_dir, exist_ok=True)
        base, ext = os.path.splitext(filename)
        safe_name = f"{base}_{user_id}_{hash(title) % 100000}{ext}"
        filepath = os.path.join(content_dir, safe_name)
        file.save(filepath)
        with db.get_db() as conn:
            content_id = db.insert_content(conn, user_id, title=title, file_path=safe_name, chunk_count=0, topics_json="[]")
            db.ensure_user_tables(conn, user_id)
        with db.get_db() as conn:
            chunk_size = ml_adaptive.get_effective_chunk_size(conn, user_id, db)
        chunk_items = ml_gen.extract_and_chunk_for_learning(filepath, chunk_size_words=chunk_size)
        if not chunk_items:
            page_texts = ml_gen.extract_text_per_page(filepath)
            chunk_items = [{"text": t, "word_count": len((t or "").split())} for t in page_texts] if page_texts else []
        if chunk_items:
            with db.get_db() as conn:
                db.replace_chunks_from_texts(conn, user_id, content_id, chunk_items)
        flash("File uploaded. Summaries and quiz are below.", "success")
        return redirect(url_for("learn", id=content_id))
    served = _serve_client_index_if_built()
    if served:
        return served
    # There is no standalone upload page in the React client; redirect users
    # to the Learn page which contains the upload form.
    return redirect(url_for("learn"))


@app.route("/learn")
@require_login
def learn():
    user_id = get_current_user_id()
    content_id = request.args.get("id", type=int)
    mode = get_learning_mode()
    with db.get_db() as conn:
        db.ensure_user_tables(conn, user_id)
        content_list = db.get_content_list(conn, user_id)
        user = db.get_user_by_id(conn, user_id)
        content = None
        summaries = []
        quiz = []
        if content_id:
            content = db.get_content_by_id(conn, user_id, content_id)
            if content:
                summaries = db.get_summaries_for_content_mode(conn, user_id, content_id, mode)
                quiz = db.get_quiz_for_content_mode(conn, user_id, content_id, mode)
        if not content and content_list:
            content = content_list[0]
            content_id = content["id"]
            summaries = db.get_summaries_for_content_mode(conn, user_id, content_id, mode)
            quiz = db.get_quiz_for_content_mode(conn, user_id, content_id, mode)
    file_path = ""
    if content:
        file_path = os.path.join(config.USER_DATA_ROOT, str(user_id), "content", content.get("file_path") or "")
    if content and content_id and not summaries and os.path.isfile(file_path):
        gen_summaries = ml_gen.generate_summaries_per_page(file_path)
        with db.get_db() as conn:
            for s in gen_summaries:
                db.upsert_summary_row(conn, user_id, content_id, mode, s["page_number"], s["summary_text"])
            summaries = db.get_summaries_for_content_mode(conn, user_id, content_id, mode)
    if content and content_id and not quiz:
        with db.get_db() as conn:
            summaries_for_quiz = db.get_summaries_for_content_mode(conn, user_id, content_id, mode)
        if not summaries_for_quiz and os.path.isfile(file_path):
            gen_summaries = ml_gen.generate_summaries_per_page(file_path)
            with db.get_db() as conn:
                for s in gen_summaries:
                    db.upsert_summary_row(conn, user_id, content_id, mode, s["page_number"], s["summary_text"])
                summaries_for_quiz = db.get_summaries_for_content_mode(conn, user_id, content_id, mode)
        if summaries_for_quiz:
            sum_list = [{"page_number": s.get("page_number"), "summary_text": s.get("summary_text", "")} for s in summaries_for_quiz]
            questions = ml_gen.generate_quiz_from_summaries(sum_list, num_mcq=5, num_tf=5)
            with db.get_db() as conn:
                for q in questions:
                    opts = q.get("options_json") or []
                    db.insert_quiz_question(
                        conn, user_id, content_id, mode,
                        q["question_type"], q["question_text"],
                        json.dumps(opts) if isinstance(opts, list) else opts,
                        q["correct_answer"], q.get("page_number"),
                    )
                quiz = db.get_quiz_for_content_mode(conn, user_id, content_id, mode)
    quiz_parsed = []
    for q in (quiz or []):
        qd = dict(q)
        qd["options_list"] = json.loads(qd.get("options_json") or "[]")
        quiz_parsed.append(qd)
    try:
        profile_data = json.loads((user or {}).get("profile_json") or "{}")
    except (TypeError, ValueError):
        profile_data = {}
    served = _serve_client_index_if_built()
    if served:
        return served
    return render_template(
        "learn.html",
        content=content,
        content_list=content_list or [],
        summaries=summaries or [],
        quiz=quiz_parsed,
        mode=mode,
        profile=profile_data,
    )


@app.route("/content")
@require_login
def content_list():
    user_id = get_current_user_id()
    with db.get_db() as conn:
        content_list = db.get_content_list(conn, user_id)
    served = _serve_client_index_if_built()
    if served:
        return served
    return render_template("content_list.html", content_list=content_list)


@app.route("/content/<int:content_id>/feedback", methods=["GET", "POST"])
@require_login
def content_feedback(content_id):
    """Post-PDF feedback: 3 questions (understanding, difficulty, engagement)."""
    user_id = get_current_user_id()
    with db.get_db() as conn:
        db.ensure_user_tables(conn, user_id)
        content = db.get_content_by_id(conn, user_id, content_id)
        existing = db.get_pdf_feedback(conn, user_id, content_id) if content else None
    if not content:
        flash("Content not found.", "error")
        return redirect(url_for("content_list"))
    if request.method == "POST":
        understanding = (request.form.get("understanding") or "").strip()
        difficulty = (request.form.get("difficulty") or "").strip()
        engagement = (request.form.get("engagement") or "").strip()
        if not understanding or not difficulty or not engagement:
            flash("Please answer all three questions.", "error")
            return render_template("feedback.html", content=content, existing=existing)
        with db.get_db() as conn:
            db.insert_pdf_feedback(conn, user_id, content_id, understanding, difficulty, engagement)
        flash("Thank you. Your feedback helps us adapt future content.", "success")
        return redirect(url_for("content_detail", content_id=content_id))
    served = _serve_client_index_if_built()
    if served:
        return served
    return render_template("feedback.html", content=content, existing=existing)


@app.route("/content/<int:content_id>")
@require_login
def content_detail(content_id):
    user_id = get_current_user_id()
    tab = request.args.get("tab", "study")
    mode = get_learning_mode()
    with db.get_db() as conn:
        db.ensure_user_tables(conn, user_id)
        content = db.get_content_by_id(conn, user_id, content_id)
        user = db.get_user_by_id(conn, user_id)
        if not content:
            flash("Content not found.", "error")
            return redirect(url_for("content_list"))
        chunks = db.get_chunks_for_content(conn, user_id, content_id)
        summaries = db.get_summaries_for_content_mode(conn, user_id, content_id, mode)
        quiz = db.get_quiz_for_content_mode(conn, user_id, content_id, mode)
    file_path = os.path.join(config.USER_DATA_ROOT, str(user_id), "content", content.get("file_path") or "")
    if not chunks and os.path.isfile(file_path):
        chunk_items = ml_gen.extract_and_chunk_for_learning(file_path)
        if not chunk_items:
            page_texts = ml_gen.extract_text_per_page(file_path)
            chunk_items = [{"text": t, "word_count": len((t or "").split())} for t in page_texts] if page_texts else []
        if chunk_items:
            with db.get_db() as conn:
                db.replace_chunks_from_texts(conn, user_id, content_id, chunk_items)
            with db.get_db() as conn:
                chunks = db.get_chunks_for_content(conn, user_id, content_id)
    if not chunks:
        chunks = [{"id": 1, "chunk_index": 0, "text_content": content.get("title", "No text extracted yet."), "topic": "General", "word_count": 0}]
    pdf_path = file_path
    if tab == "summaries" and not summaries and os.path.isfile(pdf_path):
        gen_summaries = ml_gen.generate_summaries_per_page(pdf_path)
        with db.get_db() as conn:
            for s in gen_summaries:
                db.upsert_summary_row(conn, user_id, content_id, mode, s["page_number"], s["summary_text"])
            summaries = db.get_summaries_for_content_mode(conn, user_id, content_id, mode)
    if tab == "quiz" and not quiz:
        with db.get_db() as conn:
            summaries_for_quiz = db.get_summaries_for_content_mode(conn, user_id, content_id, mode)
        if not summaries_for_quiz and os.path.isfile(pdf_path):
            gen_summaries = ml_gen.generate_summaries_per_page(pdf_path)
            with db.get_db() as conn:
                for s in gen_summaries:
                    db.upsert_summary_row(conn, user_id, content_id, mode, s["page_number"], s["summary_text"])
                summaries_for_quiz = db.get_summaries_for_content_mode(conn, user_id, content_id, mode)
        if summaries_for_quiz:
            sum_list = [{"page_number": s.get("page_number"), "summary_text": s.get("summary_text", "")} for s in summaries_for_quiz]
            questions = ml_gen.generate_quiz_from_summaries(sum_list, num_mcq=5, num_tf=5)
            with db.get_db() as conn:
                for q in questions:
                    opts = q.get("options_json") or []
                    db.insert_quiz_question(
                        conn, user_id, content_id, mode,
                        q["question_type"], q["question_text"],
                        json.dumps(opts) if isinstance(opts, list) else opts,
                        q["correct_answer"], q.get("page_number"),
                    )
                quiz = db.get_quiz_for_content_mode(conn, user_id, content_id, mode)
    quiz_parsed = []
    for q in (quiz or []):
        qd = dict(q)
        qd["options_list"] = json.loads(qd.get("options_json") or "[]")
        quiz_parsed.append(qd)
    try:
        profile_data = json.loads((user or {}).get("profile_json") or "{}")
    except (TypeError, ValueError):
        profile_data = {}
    served = _serve_client_index_if_built()
    if served:
        return served
    return render_template(
        "content_view.html",
        content=content,
        chunks=chunks,
        summaries=summaries or [],
        quiz=quiz_parsed,
        tab=tab,
        mode=mode,
        profile=profile_data,
    )


@app.route("/study/<int:content_id>")
@require_login
def study(content_id):
    user_id = get_current_user_id()
    mode = get_learning_mode()
    session_id_param = request.args.get("session_id", type=int)
    create_new = request.args.get("new") == "1"
    with db.get_db() as conn:
        db.ensure_user_tables(conn, user_id)
        content = db.get_content_by_id(conn, user_id, content_id)
        if not content:
            flash("Content not found.", "error")
            return redirect(url_for("content_list"))
        chunks = db.get_chunks_for_content(conn, user_id, content_id)
        summaries = db.get_summaries_for_content_mode(conn, user_id, content_id, mode)
    file_path = os.path.join(config.USER_DATA_ROOT, str(user_id), "content", content.get("file_path") or "")
    if not chunks and os.path.isfile(file_path):
        chunk_items = ml_gen.extract_and_chunk_for_learning(file_path)
        if not chunk_items:
            page_texts = ml_gen.extract_text_per_page(file_path)
            chunk_items = [{"text": t, "word_count": len((t or "").split())} for t in page_texts] if page_texts else []
        if chunk_items:
            with db.get_db() as conn:
                db.replace_chunks_from_texts(conn, user_id, content_id, chunk_items)
            with db.get_db() as conn:
                chunks = db.get_chunks_for_content(conn, user_id, content_id)
    if not chunks:
        chunks = [{"id": 1, "chunk_index": 0, "text_content": content.get("title", "No text extracted yet."), "topic": "General", "word_count": 0}]
    if not summaries and chunks and os.path.isfile(file_path):
        with db.get_db() as conn:
            for c in chunks:
                chunk_text = c.get("text_content") or ""
                if chunk_text:
                    summary = ml_gen.summarize_text(chunk_text, bullet_points=True)
                    db.upsert_summary_row(conn, user_id, content_id, mode, c.get("chunk_index", 0) + 1, summary)
            summaries = db.get_summaries_for_content_mode(conn, user_id, content_id, mode)
    if not summaries and os.path.isfile(file_path):
        gen_summaries = ml_gen.generate_summaries_per_page(file_path)
        if gen_summaries:
            with db.get_db() as conn:
                for s in gen_summaries:
                    db.upsert_summary_row(conn, user_id, content_id, mode, s["page_number"], s["summary_text"])
            with db.get_db() as conn:
                summaries = db.get_summaries_for_content_mode(conn, user_id, content_id, mode)
    with db.get_db() as conn:
        user = db.get_user_by_id(conn, user_id)
        session_id = None
        if session_id_param:
            existing = db.get_session_by_id(conn, user_id, session_id_param)
            if existing:
                session_id = session_id_param
            else:
                flash("Session not found. Start a new study session.", "info")
        if not session_id and create_new:
            session_id = db.insert_session(conn, user_id)
            return redirect(url_for("study", content_id=content_id, session_id=session_id))
        if not session_id:
            flash("Start a study session from Content to begin.", "info")
            return redirect(url_for("content_list"))
        chunks_completed = db.get_chunks_completed_for_content(conn, user_id, content_id)
        quiz_by_chunk = {}
        for ci in sorted(chunks_completed):
            quiz = db.get_quiz_for_content_mode_chunk(conn, user_id, content_id, mode, ci)
            if not quiz and summaries:
                sum_for_chunk = next((s for s in summaries if (s.get("page_number") or 0) == ci + 1), None)
                if sum_for_chunk:
                    qs = ml_gen.generate_quiz_from_summaries(
                        [{"page_number": ci + 1, "summary_text": sum_for_chunk.get("summary_text", "")}],
                        num_mcq=3, num_tf=2,
                    )
                    for q in qs:
                        opts = q.get("options_json") or []
                        db.insert_quiz_question(
                            conn, user_id, content_id, mode,
                            q["question_type"], q["question_text"],
                            json.dumps(opts) if isinstance(opts, list) else opts,
                            q["correct_answer"], q.get("page_number"), chunk_index=ci,
                        )
                    quiz = db.get_quiz_for_content_mode_chunk(conn, user_id, content_id, mode, ci)
            quiz_parsed = []
            for q in (quiz or []):
                qd = dict(q)
                qd["options_list"] = json.loads(qd.get("options_json") or "[]")
                quiz_parsed.append(qd)
            quiz_by_chunk[ci] = quiz_parsed
    original_chunk_texts = [c.get("text_content") or "" for c in chunks]
    original_summary_texts = [s.get("summary_text") or "" for s in (summaries or [])]
    try:
        profile_data = json.loads((user or {}).get("profile_json") or "{}")
    except (TypeError, ValueError):
        profile_data = {}
    served = _serve_client_index_if_built()
    if served:
        return served
    return render_template(
        "study.html",
        content=content,
        chunks=chunks,
        summaries=summaries or [],
        mode=mode,
        session_id=session_id,
        original_chunk_texts=original_chunk_texts,
        original_summary_texts=original_summary_texts,
        chunks_completed=chunks_completed,
        quiz_by_chunk=quiz_by_chunk,
        profile=profile_data,
    )


def _deep_translate_texts(texts, target_lang, source_lang="en"):
    """Translate texts using deep-translator (free, no API key). Returns list of translated strings or None on failure."""
    if not texts:
        return None
    target = target_lang if target_lang in ("en", "hi", "te") else "en"
    if target == "en":
        return list(texts)
    try:
        from deep_translator import GoogleTranslator
        translator = GoogleTranslator(source=source_lang, target=target)
        result = translator.translate_batch(texts)
        return result if isinstance(result, list) else [result]
    except Exception:
        return None


@app.route("/api/translate", methods=["POST"])
@require_login
def api_translate():
    """Translate a list of texts to target language (en, hi, te). Uses deep-translator (free, no API key)."""
    data = request.get_json() or {}
    texts = data.get("texts")
    target = (data.get("target") or "").strip().lower()
    if not isinstance(texts, list):
        return jsonify({"ok": False, "error": "texts must be an array"}), 400
    if target not in ("en", "hi", "te"):
        return jsonify({"ok": False, "error": "target must be en, hi, or te"}), 400
    texts = [str(t) for t in texts]
    if not texts:
        return jsonify({"ok": True, "translations": []})
    if target == "en":
        return jsonify({"ok": True, "translations": texts})
    translations = _deep_translate_texts(texts, target)
    if translations is None:
        return jsonify({"ok": False, "error": "Translation failed. Try again."}), 503
    return jsonify({"ok": True, "translations": translations})


def _gtts_audio(text, lang):
    """Generate speech audio with gTTS (Google TTS). Returns (BytesIO, None) on success or (None, error_msg) on failure."""
    if not text or not text.strip():
        return None, "No text to speak."
    lang = (lang or "en").strip().lower()
    if lang not in ("en", "hi", "te"):
        lang = "en"
    text = " ".join(text.split())[:2000]
    if not text:
        return None, "No text to speak."
    try:
        from gtts import gTTS
        tts = gTTS(text=text, lang=lang, slow=False, lang_check=False)
        buf = io.BytesIO()
        tts.write_to_fp(buf)
        buf.seek(0)
        return buf, None
    except Exception as e:
        err = str(e)
        if "429" in err or "Too Many" in err:
            return None, "Too many requests. Please wait a minute and try again."
        if "connection" in err.lower() or "timeout" in err.lower() or "network" in err.lower():
            return None, "Network error. Check your internet and try again."
        return None, "TTS failed. Try again."


@app.route("/api/tts", methods=["POST"])
@require_login
def api_tts():
    """Text-to-speech using gTTS (Google). Accepts JSON: { "text": "...", "lang": "te"|"hi"|"en" }. Returns audio/mpeg."""
    try:
        data = request.get_json(silent=True) or {}
        text = (data.get("text") or "").strip()
        lang = (data.get("lang") or "en").strip().lower()
        if not text:
            return jsonify({"ok": False, "error": "text required"}), 400
        if lang not in ("en", "hi", "te"):
            lang = "en"
        buf, err_msg = _gtts_audio(text, lang)
        if buf is None:
            return jsonify({"ok": False, "error": err_msg or "TTS failed."}), 503
        return send_file(buf, mimetype="audio/mpeg", as_attachment=False)
    except Exception as e:
        return jsonify({"ok": False, "error": "Server error. Try again."}), 503


@app.route("/api/focus", methods=["POST"])
@require_login
def api_focus():
    user_id = get_current_user_id()
    data = request.get_json() or {}
    session_id = data.get("session_id")
    focus_log = data.get("focus_log", [])
    idle_seconds = data.get("idle_seconds")
    tab_switches = data.get("tab_switches")
    if not session_id:
        return jsonify({"ok": False, "error": "session_id required"}), 400
    try:
        with db.get_db() as conn:
            db.insert_focus_log(
                conn, user_id, session_id, json.dumps(focus_log),
                idle_seconds=idle_seconds, tab_switches=tab_switches,
            )
        return jsonify({"ok": True})
    except Exception as e:
        return jsonify({"ok": False, "error": str(e)}), 500


@app.route("/api/quiz_answer", methods=["POST"])
@require_login
def api_quiz_answer():
    user_id = get_current_user_id()
    data = request.get_json() or {}
    content_id = data.get("content_id")
    question_id = data.get("question_id")
    selected_answer = data.get("selected_answer", "").strip()
    if not content_id or not question_id:
        return jsonify({"ok": False, "error": "content_id and question_id required"}), 400
    try:
        with db.get_db() as conn:
            q = db.get_quiz_question_by_id(conn, user_id, question_id)
            if not q or int(q.get("content_id")) != int(content_id):
                return jsonify({"ok": False, "error": "question not found"}), 404
            correct_answer = (q.get("correct_answer") or "").strip()
            correct = selected_answer == correct_answer
            quiz_time_seconds = data.get("quiz_time_seconds")
            session_id = data.get("session_id")
            db.insert_quiz_attempt(
                conn, user_id, content_id, question_id, selected_answer, correct, 1.0 if correct else 0.0,
                session_id=session_id, quiz_time_seconds=float(quiz_time_seconds) if quiz_time_seconds is not None else None,
            )
            # Streak: any quiz attempt counts as activity today; points only for correct
            _apply_activity_streak(conn, user_id, points_delta=2 if correct else 0)
        return jsonify({"ok": True, "correct": correct, "correct_answer": correct_answer})
    except Exception as e:
        return jsonify({"ok": False, "error": str(e)}), 500


@app.route("/api/chunk_complete", methods=["POST"])
@require_login
def api_chunk_complete():
    """Record chunk completion: active_seconds, expected time, reading_wpm. Award points if on time or low idle."""
    user_id = get_current_user_id()
    data = request.get_json() or {}
    content_id = data.get("content_id")
    chunk_index = data.get("chunk_index", 0)
    session_id = data.get("session_id")
    active_seconds = float(data.get("active_seconds") or 0)
    if content_id is None:
        return jsonify({"ok": False, "error": "content_id required"}), 400
    try:
        with db.get_db() as conn:
            db.ensure_user_tables(conn, user_id)
            user = db.get_user_by_id(conn, user_id)
            chunks = db.get_chunks_for_content(conn, user_id, content_id)
            chunk = next((c for c in chunks if c.get("chunk_index") == chunk_index), None)
            word_count = (chunk or {}).get("word_count") or 0
            base_wpm = (user or {}).get("base_reading_speed") or 200
            expected_seconds = (word_count / base_wpm) * 60.0 if base_wpm and word_count else None
            reading_wpm = (word_count / (active_seconds / 60.0)) if active_seconds and word_count else None
            db.insert_chunk_completion(
                conn, user_id, content_id, chunk_index, session_id,
                active_seconds, expected_seconds=expected_seconds, reading_wpm=reading_wpm,
            )
            points_delta = 0
            if expected_seconds and active_seconds <= expected_seconds * 1.2:
                points_delta = 3  # bonus for completing within expected time
            if points_delta:
                _apply_activity_streak(conn, user_id, points_delta=points_delta)
            try:
                ml_adaptive.try_train_adaptive_model(conn, db)
            except Exception:
                pass
        return jsonify({"ok": True, "expected_seconds": expected_seconds})
    except Exception as e:
        return jsonify({"ok": False, "error": str(e)}), 500


@app.route("/api/rechunk", methods=["POST"])
@require_login
def api_rechunk():
    """Re-chunk: split current chunk into 100-150 word sub-chunks, regenerate simplified summaries and easier quiz."""
    user_id = get_current_user_id()
    data = request.get_json() or {}
    content_id = data.get("content_id")
    chunk_index = data.get("chunk_index", 0)
    session_id = data.get("session_id")
    if content_id is None:
        return jsonify({"ok": False, "error": "content_id required"}), 400
    content_id = int(content_id)
    chunk_index = int(chunk_index)
    mode = get_learning_mode()
    try:
        with db.get_db() as conn:
            db.ensure_user_tables(conn, user_id)
            chunks = db.get_chunks_for_content(conn, user_id, content_id)
            if chunk_index < 0 or chunk_index >= len(chunks):
                return jsonify({"ok": False, "error": "Invalid chunk index"}), 400
            chunk = chunks[chunk_index]
            chunk_text = (chunk.get("text_content") or "").strip()
            if not chunk_text:
                return jsonify({"ok": False, "error": "Chunk has no text"}), 400
            subchunks = ml_gen.subchunk_text(chunk_text)
            if not subchunks or len(subchunks) <= 1:
                return jsonify({"ok": True, "message": "Chunk is already short. We've noted your preference for simpler content."})
            new_chunk_list = (
                [{"text": c.get("text_content", ""), "word_count": c.get("word_count")} for c in chunks[:chunk_index]]
                + [{"text": sc.get("text", ""), "word_count": sc.get("word_count")} for sc in subchunks]
                + [{"text": c.get("text_content", ""), "word_count": c.get("word_count")} for c in chunks[chunk_index + 1:]]
            )
            db.replace_chunks_from_texts(conn, user_id, content_id, new_chunk_list)
            db.insert_rechunk_usage(conn, user_id, content_id, chunk_index, session_id)
            adapt = db.get_adaptation_state(conn, user_id)
            new_size = max(150, (adapt.get("chunk_size_words") or 250) - 25)
            db.set_adaptation_state(conn, user_id, chunk_size_words=new_size)
            db.delete_summaries_for_content_mode(conn, user_id, content_id, mode)
            new_chunks = db.get_chunks_for_content(conn, user_id, content_id)
            for c in new_chunks:
                txt = c.get("text_content") or ""
                if txt:
                    summary = ml_gen.summarize_text(txt, bullet_points=True)
                    db.upsert_summary_row(conn, user_id, content_id, mode, c.get("chunk_index", 0) + 1, summary)
            db.delete_quiz_for_content_mode(conn, user_id, content_id, mode)
            summaries = db.get_summaries_for_content_mode(conn, user_id, content_id, mode)
            for s in summaries:
                ci = (s.get("page_number") or 1) - 1
                qs = ml_gen.generate_quiz_from_summaries(
                    [{"page_number": s.get("page_number"), "summary_text": s.get("summary_text", "")}],
                    num_mcq=3, num_tf=2,
                )
                for q in qs:
                    opts = q.get("options_json") or []
                    db.insert_quiz_question(
                        conn, user_id, content_id, mode,
                        q["question_type"], q["question_text"],
                        json.dumps(opts) if isinstance(opts, list) else opts,
                        q["correct_answer"], q.get("page_number"), chunk_index=ci,
                    )
        return jsonify({"ok": True, "message": "Chunk split into smaller parts with simpler summary and quiz. Refresh the page to continue."})
    except Exception as e:
        return jsonify({"ok": False, "error": str(e)}), 500


@app.route("/api/session_end", methods=["POST"])
@require_login
def api_session_end():
    user_id = get_current_user_id()
    data = request.get_json() or {}
    session_id = data.get("session_id")
    focus_log = data.get("focus_log", [])
    idle_seconds = data.get("idle_seconds", 0)
    tab_switches = data.get("tab_switches", 0)
    if not session_id:
        return jsonify({"ok": False, "error": "session_id required"}), 400
    try:
        with db.get_db() as conn:
            db.end_session(
                conn, user_id, session_id,
                idle_seconds=idle_seconds,
                tab_switches=tab_switches,
                focus_log_json=focus_log if focus_log else None,
            )
            points_delta = 10
            if isinstance(idle_seconds, (int, float)) and idle_seconds < 60:
                points_delta += 2  # bonus for low idle (good focus)
            _apply_activity_streak(conn, user_id, points_delta=points_delta)
            try:
                ml_adaptive.try_train_adaptive_model(conn, db)
            except Exception:
                pass
        return jsonify({"ok": True, "redirect": url_for("session_report", session_id=session_id)})
    except Exception as e:
        return jsonify({"ok": False, "error": str(e)}), 500


@app.route("/session/<int:session_id>/report")
@require_login
def session_report(session_id):
    user_id = get_current_user_id()
    with db.get_db() as conn:
        gamification = db.get_user_gamification(conn, user_id)
        session_data = db.get_session_by_id(conn, user_id, session_id)
    gamification = gamification or {"points": 0, "streak_days": 0, "level": 1}
    if not session_data:
        flash("Session not found.", "error")
        return redirect(url_for("dashboard"))
    try:
        focus_log_entries = json.loads(session_data.get("focus_log_json") or "[]")
    except (TypeError, ValueError):
        focus_log_entries = []
    if not isinstance(focus_log_entries, list):
        focus_log_entries = []
    served = _serve_client_index_if_built()
    if served:
        return served
    return render_template(
        "session_report.html",
        session_id=session_id,
        gamification=gamification,
        session_data=session_data,
        focus_log_entries=focus_log_entries,
    )


def _generate_progress_pdf(user_id):
    """Build a PDF progress report for the user. Returns BytesIO buffer."""
    from reportlab.lib import colors
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
    from reportlab.lib.units import inch
    from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle
    from reportlab.lib.enums import TA_CENTER

    buf = io.BytesIO()
    with db.get_db() as conn:
        gamification = db.get_user_gamification(conn, user_id)
        recent_sessions = db.get_recent_sessions(conn, user_id, limit=30)
        recent_performance = db.get_recent_performance(conn, user_id, limit=50)
        content_list = db.get_content_list(conn, user_id)
    gamification = gamification or {"points": 0, "streak_days": 0, "level": 1}

    doc = SimpleDocTemplate(buf, pagesize=A4, rightMargin=inch, leftMargin=inch, topMargin=inch, bottomMargin=inch)
    styles = getSampleStyleSheet()
    story = []

    title_style = ParagraphStyle(name="Title", parent=styles["Heading1"], fontSize=18, spaceAfter=12, alignment=TA_CENTER)
    story.append(Paragraph("NeuroLearn Progress Report", title_style))
    story.append(Paragraph(f"Generated on {date.today().isoformat()}", styles["Normal"]))
    story.append(Spacer(1, 0.3 * inch))

    story.append(Paragraph("Summary", styles["Heading2"]))
    story.append(Paragraph(
        f"Points: {gamification.get('points') or 0} &nbsp;&nbsp; "
        f"Day streak: {gamification.get('streak_days') or 0} &nbsp;&nbsp; "
        f"Level: {gamification.get('level') or 1} &nbsp;&nbsp; "
        f"Materials: {len(content_list) if content_list else 0}",
        styles["Normal"]
    ))
    story.append(Spacer(1, 0.25 * inch))

    if recent_sessions:
        story.append(Paragraph("Recent sessions", styles["Heading2"]))
        data = [["Session", "Started", "Idle (s)", "Tab switches"]]
        for s in recent_sessions:
            started = (s.get("started_at") or "")[:16] if s.get("started_at") else "—"
            data.append([f"#{s.get('id', '')}", started, str(s.get("idle_seconds") or 0), str(s.get("tab_switches") or 0)])
        t = Table(data)
        t.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#6d28d9")),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.whitesmoke),
            ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
            ("FONTSIZE", (0, 0), (-1, -1), 9),
            ("BOTTOMPADDING", (0, 0), (-1, 0), 8),
            ("BACKGROUND", (0, 1), (-1, -1), colors.beige),
            ("GRID", (0, 0), (-1, -1), 0.5, colors.grey),
        ]))
        story.append(t)
        story.append(Spacer(1, 0.25 * inch))

    if recent_performance:
        story.append(Paragraph("Recent performance (quiz attempts)", styles["Heading2"]))
        data = [["Date", "Type", "Score"]]
        for p in recent_performance:
            created = (p.get("created_at") or "")[:16] if p.get("created_at") else "—"
            score_pct = int((p.get("score") or 0) * 100)
            data.append([created, p.get("activity_type") or "quiz", f"{score_pct}%"])
        t = Table(data)
        t.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#6d28d9")),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.whitesmoke),
            ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
            ("FONTSIZE", (0, 0), (-1, -1), 9),
            ("BOTTOMPADDING", (0, 0), (-1, 0), 8),
            ("BACKGROUND", (0, 1), (-1, -1), colors.beige),
            ("GRID", (0, 0), (-1, -1), 0.5, colors.grey),
        ]))
        story.append(t)

    doc.build(story)
    buf.seek(0)
    return buf


@app.route("/report/export/pdf")
@require_login
def report_export_pdf():
    """Download progress report as PDF."""
    user_id = get_current_user_id()
    try:
        buf = _generate_progress_pdf(user_id)
        filename = f"neurolearn-progress-{date.today().isoformat()}.pdf"
        return send_file(buf, mimetype="application/pdf", as_attachment=True, attachment_filename=filename)
    except Exception as e:
        flash(f"Export failed: {e}", "error")
        return redirect(url_for("report_export"))


@app.route("/report/export")
@require_login
def report_export():
    user_id = get_current_user_id()
    served = _serve_client_index_if_built()
    if served:
        return served
    return render_template("report_export.html", user_id=user_id)


@app.route("/progress")
@require_login
def progress():
    user_id = get_current_user_id()
    limit_sessions = _parse_int_param(request, "limit_sessions", 30, 1, 100)
    days_sessions = request.args.get("days_sessions")
    days_sessions_int = int(days_sessions) if (days_sessions and days_sessions.isdigit()) else None
    limit_performance = _parse_int_param(request, "limit_performance", 50, 1, 200)
    days_performance = request.args.get("days_performance")
    days_performance_int = int(days_performance) if (days_performance and days_performance.isdigit()) else None

    with db.get_db() as conn:
        gamification = db.get_user_gamification(conn, user_id)
        recent_sessions = db.get_recent_sessions(conn, user_id, limit=limit_sessions, days=days_sessions_int)
        recent_performance = db.get_recent_performance(conn, user_id, limit=limit_performance, days=days_performance_int)
        content_list = db.get_content_list(conn, user_id)
    gamification = gamification or {"points": 0, "streak_days": 0, "level": 1}
    served = _serve_client_index_if_built()
    if served:
        return served
    # In SPA mode, let the client handle the Progress page. If no client build exists,
    # redirect to the SPA root so the dev server can render the route.
    return redirect(url_for('index'))


if __name__ == "__main__":
    on_startup()
    app.run(debug=False, port=5000)
