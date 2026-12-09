"""M070 广场话题独立实体。

- community_hashtags：#话题库，与探索题材标签（genre_tags）完全分离。
  名称唯一，支持停用/合并；post_count 记录关联动态数量。
"""

from .util import create_index, table_exists

VERSION = "M070"


def apply(conn):
    if not table_exists(conn, "community_hashtags"):
        conn.execute(
            "CREATE TABLE community_hashtags ("
            " id TEXT PRIMARY KEY,"
            " name TEXT NOT NULL,"
            " owner_user_id TEXT NOT NULL,"
            " description TEXT DEFAULT '',"
            " status TEXT NOT NULL DEFAULT 'active',"
            " post_count INTEGER NOT NULL DEFAULT 0,"
            " created_at DATETIME,"
            " updated_at DATETIME,"
            " UNIQUE (name)"
            ")"
        )
        create_index(conn, "ix_community_hashtags_name", "community_hashtags", "name")
        create_index(conn, "ix_community_hashtags_status", "community_hashtags", "status")
        create_index(conn, "ix_community_hashtags_owner", "community_hashtags", "owner_user_id")
