"""M059 内容社区与体验中心合并：作品公开范围与作品点赞。

- 社区作品新增作者公开范围字段 public_visible（普通公开范围）。
- 新增作品点赞表 community_likes，以 (作品, 用户) 唯一约束防重复。
- 历史作品数据保持原样，仅补列默认值，不改动任何已有互动记录。

说明：原版本曾包含灵果体验收费字段与授权表，因产品方向调整为
「阅读与 OC 体验免费、不消耗灵果」，已一并移除；已应用旧版 M059 的
数据库由 M063 清理残留列与表。
"""

from sqlalchemy import text

from .util import add_column

VERSION = "M059"


def apply(conn):
    # 作者公开范围字段（历史行取默认值：普通公开）。
    # 全新库已由模型 create_all 建列，使用 add_column 避免重复加列。
    add_column(conn, "community_publications", "public_visible", "BOOLEAN DEFAULT TRUE")

    # 作品点赞表。
    conn.execute(text("""
        CREATE TABLE IF NOT EXISTS community_likes (
            id VARCHAR PRIMARY KEY,
            publication_id VARCHAR NOT NULL,
            owner_user_id VARCHAR NOT NULL,
            created_at DATETIME,
            UNIQUE (publication_id, owner_user_id)
        )
    """))
    conn.execute(text("CREATE INDEX IF NOT EXISTS ix_community_likes_publication ON community_likes (publication_id)"))
    conn.execute(text("CREATE INDEX IF NOT EXISTS ix_community_likes_user ON community_likes (owner_user_id)"))
