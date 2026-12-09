"""M066 作品书结构：作品章节与写作互通。

- work_chapters：作品（书）的目录章节，按 order_index 排序。
- story_id 关联写作章节（stories.id），写作产出的内容可以选择进入作品，
  作品章节也能反向打开写作继续编辑。删除作品时章节级联删除。
- 历史数据无章节，保持空表。
"""

from sqlalchemy import text

VERSION = "M066"


def apply(conn):
    conn.execute(text("""
        CREATE TABLE IF NOT EXISTS work_chapters (
            id VARCHAR PRIMARY KEY,
            work_id VARCHAR NOT NULL,
            owner_user_id VARCHAR NOT NULL,
            title VARCHAR NOT NULL DEFAULT '未命名章节',
            summary TEXT DEFAULT '',
            order_index INTEGER NOT NULL DEFAULT 0,
            story_id VARCHAR,
            source VARCHAR NOT NULL DEFAULT 'manual',
            status VARCHAR NOT NULL DEFAULT 'draft',
            word_count INTEGER NOT NULL DEFAULT 0,
            created_at DATETIME,
            updated_at DATETIME
        )
    """))
    for statement in (
        "CREATE INDEX IF NOT EXISTS ix_work_chapters_work_order ON work_chapters (work_id, order_index)",
        "CREATE INDEX IF NOT EXISTS ix_work_chapters_work ON work_chapters (work_id)",
        "CREATE INDEX IF NOT EXISTS ix_work_chapters_owner ON work_chapters (owner_user_id)",
        "CREATE INDEX IF NOT EXISTS ix_work_chapters_story ON work_chapters (story_id)",
    ):
        conn.execute(text(statement))
