# Adaptive learning: use pre-trained/rule-based first; when enough records exist,
# train a small classifier on DB data and use it to suggest smaller chunk size.
import os
import json

import config

# Minimum chunk completions per user to include in training
MIN_COMPLETIONS_FOR_TRAINING = 15
# Minimum users with enough data to train the global model
MIN_USERS_FOR_TRAINING = 5
# Threshold: if mean reading_wpm < base_reading_speed * this, label as prefer_smaller
READING_RATIO_THRESHOLD = 0.85

ADAPTIVE_MODEL_PATH = os.path.join(os.path.dirname(config.DATABASE_PATH), "adaptive_model.joblib")
ADAPTIVE_META_PATH = os.path.join(os.path.dirname(config.DATABASE_PATH), "adaptive_model_meta.json")


def _learning_type_encoded(learning_type):
    """Encode learning_type for model: adhd=0, dyslexia=1, both=2, else 0."""
    lt = (learning_type or "").strip().lower()
    if lt == "adhd":
        return 0
    if lt == "dyslexia":
        return 1
    if lt == "both":
        return 2
    return 0


def get_user_features_and_label(conn, user_id, db_module):
    """
    Build one training row for a user. Returns (features_list, label) or (None, None) if insufficient data.
    features: [base_reading_speed, mean_reading_wpm, rechunk_count, quiz_avg, learning_type_encoded]
    label: 1 = prefer smaller chunks, 0 = no.
    """
    try:
        completions = db_module.get_chunk_completion_stats(conn, user_id, limit=500)
        if not completions or len(completions) < MIN_COMPLETIONS_FOR_TRAINING:
            return None, None

        user = db_module.get_user_by_id(conn, user_id)
        base_wpm = float((user or {}).get("base_reading_speed") or 200)
        learning_type = (user or {}).get("learning_type") or ""
        rechunk_count = db_module.get_rechunk_count(conn, user_id)
        quiz_avg = db_module.get_quiz_avg_score(conn, user_id, limit=100)

        # mean reading_wpm over completions (ignore nulls)
        wpm_vals = [float(c.get("reading_wpm") or 0) for c in completions if c.get("reading_wpm") is not None]
        mean_reading_wpm = (sum(wpm_vals) / len(wpm_vals)) if wpm_vals else base_wpm

        ratio = (mean_reading_wpm / base_wpm) if base_wpm and base_wpm > 0 else 1.0
        # Label: prefer smaller if they rechunked or read consistently slower than baseline
        label = 1 if (rechunk_count > 0 or ratio < READING_RATIO_THRESHOLD) else 0

        quiz_val = float(quiz_avg) if quiz_avg is not None else 0.5
        features = [
            base_wpm,
            mean_reading_wpm,
            rechunk_count,
            quiz_val,
            _learning_type_encoded(learning_type),
        ]
        return features, label
    except Exception:
        return None, None


def build_training_data(conn, db_module):
    """
    Build (X, y) for all users with >= MIN_COMPLETIONS_FOR_TRAINING.
    X = list of feature lists, y = list of labels.
    """
    user_ids = db_module.get_all_user_ids(conn)
    X, y = [], []
    for uid in user_ids:
        feats, label = get_user_features_and_label(conn, uid, db_module)
        if feats is not None and label is not None:
            X.append(feats)
            y.append(label)
    return X, y


def train_adaptive_model(conn, db_module):
    """
    Train a global classifier on all users with enough data. Saves model to ADAPTIVE_MODEL_PATH.
    Returns True if model was trained and saved, False otherwise.
    """
    X, y = build_training_data(conn, db_module)
    if len(X) < MIN_USERS_FOR_TRAINING or len(set(y)) < 2:
        return False

    try:
        from sklearn.ensemble import RandomForestClassifier
        from sklearn.preprocessing import StandardScaler
        import joblib
    except ImportError:
        return False

    import numpy as np
    X_arr = np.array(X, dtype=float)
    y_arr = np.array(y, dtype=int)

    scaler = StandardScaler()
    X_scaled = scaler.fit_transform(X_arr)
    clf = RandomForestClassifier(n_estimators=50, max_depth=5, random_state=42)
    clf.fit(X_scaled, y_arr)

    os.makedirs(os.path.dirname(ADAPTIVE_MODEL_PATH), exist_ok=True)
    joblib.dump({"scaler": scaler, "clf": clf}, ADAPTIVE_MODEL_PATH)
    with open(ADAPTIVE_META_PATH, "w") as f:
        json.dump({"n_samples": len(y), "n_users": len(y)}, f)
    return True


def load_adaptive_model():
    """Load saved model and meta. Returns (scaler, clf) or (None, None)."""
    if not os.path.isfile(ADAPTIVE_MODEL_PATH):
        return None, None
    try:
        import joblib
        data = joblib.load(ADAPTIVE_MODEL_PATH)
        return data.get("scaler"), data.get("clf")
    except Exception:
        return None, None


def predict_prefer_smaller_chunks(conn, user_id, db_module):
    """
    Predict whether this user would benefit from smaller chunks.
    Uses trained model if available and user has enough data; else returns None (use rule-based).
    Returns True/False to suggest smaller, or None to keep rule-based only.
    """
    scaler, clf = load_adaptive_model()
    if scaler is None or clf is None:
        return None

    feats, _ = get_user_features_and_label(conn, user_id, db_module)
    if feats is None:
        return None

    try:
        import numpy as np
        X = np.array([feats], dtype=float)
        X_scaled = scaler.transform(X)
        pred = clf.predict(X_scaled)
        return bool(pred[0])
    except Exception:
        return None


def try_train_adaptive_model(conn, db_module):
    """
    If enough records exist across users, train the adaptive model and save.
    Call this after chunk_complete or session_end (e.g. in background or synchronously).
    """
    X, y = build_training_data(conn, db_module)
    if len(X) < MIN_USERS_FOR_TRAINING:
        return False
    return train_adaptive_model(conn, db_module)


def get_effective_chunk_size(conn, user_id, db_module):
    """
    Return chunk_size_words for upload: use rule-based adaptation_state first;
    if a trained model exists and predicts prefer_smaller, use max(150, current - 25).
    On any error or missing model, falls back to current adaptation_state only.
    """
    adapt = db_module.get_adaptation_state(conn, user_id)
    current = int(adapt.get("chunk_size_words") or 250)
    try:
        prefer_smaller = predict_prefer_smaller_chunks(conn, user_id, db_module)
        if prefer_smaller:
            return max(150, current - 25)
    except Exception:
        pass
    return current
