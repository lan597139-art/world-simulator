"""迁移辅助函数：跨 SQLite / PostgreSQL，基于原生 SQL 与 SQLAlchemy Inspector。"""

from datetime import datetime, timezone

from sqlalchemy import inspect, text


def utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def _raw(conn):
    """兼容迁移期间传入的连接包装器（_TableAwareConnection）。"""
    return getattr(conn, "_conn", conn)


def table_exists(conn, table: str) -> bool:
    return inspect(_raw(conn)).has_table(table)


def column_exists(conn, table: str, column: str) -> bool:
    if not table_exists(conn, table):
        return False
    return any(item["name"] == column for item in inspect(_raw(conn)).get_columns(table))


def add_column(conn, table: str, column: str, ddl: str):
    """ddl 形如 \"TEXT NOT NULL DEFAULT ''\"。已存在则跳过。"""
    if not column_exists(conn, table, column):
        conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {column} {ddl}"))


def view_exists(conn, name: str) -> bool:
    return name in inspect(_raw(conn)).get_view_names()


def index_exists(conn, name: str) -> bool:
    if conn.dialect.name == "postgresql":
        row = conn.execute(
            text("SELECT 1 FROM pg_indexes WHERE indexname = :n"), {"n": name}
        ).first()
    else:
        row = conn.execute(
            text("SELECT name FROM sqlite_master WHERE type='index' AND name=:n"), {"n": name}
        ).first()
    return row is not None


def create_index(conn, name: str, table: str, columns: str):
    if not index_exists(conn, name):
        conn.execute(text(f"CREATE INDEX IF NOT EXISTS {name} ON {table}({columns})"))
