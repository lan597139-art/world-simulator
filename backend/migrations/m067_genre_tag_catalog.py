"""M067 探索内容题材标签体系。

为探索页提供「一级题材分类 + 二级标签」的独立数据结构，与广场话题分离：

- genre_categories：一级题材分类（12 类，任务书初始标签库）。
- genre_tags：二级标签，隶属某个分类；支持 is_custom 自定义标签与 status 停用。
- community_publications.genre_tag_ids / worlds.genre_tag_ids /
  characters.genre_tag_ids：内容与标签的多对多引用（JSON 数组，存 genre_tags.id）。

历史内容标签为空列表，不回填虚构标签；已有 #keyword 标签（tags 列）保持不变。
"""

from sqlalchemy import text

from genre_catalog import GENRE_CATALOG

from .util import add_column, create_index, table_exists, utcnow

VERSION = "M067"

# 任务书 2.2 的初始标签库：一级题材分类 → 二级标签。


def _exec(conn, sql: str, params=None):
    return conn.execute(text(sql), params or {})


def apply(conn):
    if not table_exists(conn, "genre_categories"):
        _exec(conn, """
            CREATE TABLE genre_categories (
                id TEXT PRIMARY KEY,
                slug TEXT NOT NULL UNIQUE,
                name_zh TEXT NOT NULL,
                name_en TEXT NOT NULL,
                sort_index INTEGER NOT NULL DEFAULT 0,
                status TEXT NOT NULL DEFAULT 'active'
            )
        """)
    if not table_exists(conn, "genre_tags"):
        _exec(conn, """
            CREATE TABLE genre_tags (
                id TEXT PRIMARY KEY,
                category_id TEXT NOT NULL,
                name TEXT NOT NULL,
                is_custom INTEGER NOT NULL DEFAULT 0,
                status TEXT NOT NULL DEFAULT 'active',
                created_at TEXT,
                updated_at TEXT,
                UNIQUE (category_id, name)
            )
        """)
        create_index(conn, "ix_genre_tags_category", "genre_tags", "category_id")
        create_index(conn, "ix_genre_tags_name", "genre_tags", "name")

    # 幂等播种：仅在分类表为空时写入初始标签库，避免重复执行产生重复数据。
    existing = conn.execute(text("SELECT COUNT(*) FROM genre_categories")).scalar() or 0
    if not existing:
        now = utcnow().isoformat(sep=" ")
        for order, (name_zh, slug, tags) in enumerate(GENRE_CATALOG):
            _exec(
                conn,
                "INSERT INTO genre_categories (id, slug, name_zh, name_en, sort_index, status)"
                " VALUES (:id, :slug, :zh, :en, :idx, 'active')",
                {"id": f"gc_{slug}", "slug": slug, "zh": name_zh, "en": name_zh, "idx": order},
            )
            for tag in tags:
                _exec(
                    conn,
                    "INSERT INTO genre_tags (id, category_id, name, is_custom, status, created_at, updated_at)"
                    " VALUES (:id, :cid, :name, 0, 'active', :now, :now)",
                    {
                        "id": f"gt_{slug}_{abs(hash(tag)) % 10**10}",
                        "cid": f"gc_{slug}",
                        "name": tag,
                        "now": now,
                    },
                )

    add_column(conn, "community_publications", "genre_tag_ids", "JSON DEFAULT '[]'")
    add_column(conn, "worlds", "genre_tag_ids", "JSON DEFAULT '[]'")
    add_column(conn, "characters", "genre_tag_ids", "JSON DEFAULT '[]'")
