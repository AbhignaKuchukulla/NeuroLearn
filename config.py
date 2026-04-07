import os

BASE_DIR = os.path.abspath(os.path.dirname(__file__))
DATABASE_PATH = os.path.join(BASE_DIR, "data", "app.db")
USER_DATA_ROOT = os.path.join(BASE_DIR, "users")
SECRET_KEY = os.environ.get("SECRET_KEY", "dev-secret-change-in-production")
MAX_CONTENT_LENGTH = 16 * 1024 * 1024  # 16MB for PDF uploads
