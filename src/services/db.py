from contextlib import contextmanager
import logging
from fastapi import HTTPException
from psycopg2.pool import ThreadedConnectionPool
from src.config import get_settings

logger = logging.getLogger(__name__)

_pool = None


def get_db_pool() -> ThreadedConnectionPool:
    """Khởi tạo hoặc trả về connection pool kết nối tới Supabase Postgres."""
    global _pool
    if _pool is None:
        settings = get_settings()
        if not settings.database_url:
            logger.error("DATABASE_URL chưa được cấu hình!")
            raise ValueError("DATABASE_URL is not set in environment settings")
        
        logger.info("Đang khởi tạo database connection pool...")
        # Đảm bảo schema của connection string luôn là postgresql:// cho psycopg2
        db_url = settings.database_url
        if db_url.startswith("postgres://"):
            db_url = db_url.replace("postgres://", "postgresql://", 1)
            
        try:
            _pool = ThreadedConnectionPool(
                minconn=1,
                maxconn=20,
                dsn=db_url
            )
            logger.info("Khởi tạo database connection pool thành công.")
        except Exception as e:
            logger.error(f"Không thể khởi tạo database connection pool: {e}")
            raise e
            
    return _pool


@contextmanager
def get_db_connection():
    """Context manager để lấy và giải phóng connection từ pool."""
    pool = get_db_pool()
    conn = pool.getconn()
    try:
        yield conn
    finally:
        pool.putconn(conn)


@contextmanager
def get_db_cursor():
    """Context manager tự động quản lý cursor, commit hoặc rollback transaction."""
    with get_db_connection() as conn:
        cursor = conn.cursor()
        try:
            yield cursor
            conn.commit()
        except HTTPException:
            conn.rollback()
            raise
        except Exception as e:
            conn.rollback()
            logger.error(f"Lỗi truy vấn database, đã rollback transaction: {e}")
            raise e
        finally:
            cursor.close()


def close_db_pool():
    """Đóng toàn bộ các kết nối trong pool khi ứng dụng tắt."""
    global _pool
    if _pool is not None:
        logger.info("Đang đóng toàn bộ database connection pool...")
        try:
            _pool.closeall()
            logger.info("Đóng connection pool thành công.")
        except Exception as e:
            logger.error(f"Lỗi khi đóng connection pool: {e}")
        _pool = None
