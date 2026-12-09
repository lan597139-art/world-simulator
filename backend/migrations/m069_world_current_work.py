"""M069 世界当前工作作品。

为「世界编辑器 → 作品」页面提供与世界绑定的当前工作作品持久化，
替代仅存于 sessionStorage 的前端临时状态。

- world_current_works：owner_user_id + world_id 唯一，work_id 指向作品。
"""

from sqlalchemy import text

from .util import create_index, table_exists

VERSION = "M069"


def apply(conn):
    if not table_exists(conn, "world_current_works"):
        conn.execute(text("""
            CREATE TABLE world_current_works (
                id TEXT PRIMARY KEY,
                owner_user_id TEXT NOT NULL,
                world_id TEXT NOT NULL,
                work_id TEXT NOT NULL,
                updated_at DATETIME,
                UNIQUE (owner_user_id, world_id)
            )
        """))
        create_index(conn, "ix_world_current_works_owner", "world_current_works", "owner_user_id")
