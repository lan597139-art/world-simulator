"""M081 本世界人物管理引用其他世界作品人物。

人物管理支持把「其他世界作品人物」作为只读引用纳入本世界人物列表：引用只保存
来源引用 ID（来源作品人物 / 来源作品 / 来源世界）与展示用名称，不复制人物档案，
来源世界与作品通过引用保留来源信息。

- world_character_references.world_id：引用所属世界。
- world_character_references.source_character_id：被引用的作品人物 ID。
- world_character_references.source_work_id / source_world_id：来源作品与来源世界。
- source_character_name / source_work_title：展示用快照，非档案副本。

全新库由 Base.metadata.create_all 建表，本迁移对存量库补齐同一张表。
"""

from sqlalchemy import text

VERSION = "M081"


def apply(conn):
    conn.execute(text("""
        CREATE TABLE IF NOT EXISTS world_character_references (
            id VARCHAR PRIMARY KEY,
            world_id VARCHAR NOT NULL,
            source_character_id VARCHAR NOT NULL,
            source_work_id VARCHAR,
            source_world_id VARCHAR,
            source_character_name VARCHAR DEFAULT '',
            source_work_title VARCHAR DEFAULT '',
            created_at DATETIME
        )
    """))
    conn.execute(text("CREATE INDEX IF NOT EXISTS ix_wcr_world ON world_character_references (world_id)"))
    conn.execute(text("CREATE INDEX IF NOT EXISTS ix_wcr_source_character ON world_character_references (source_character_id)"))
    conn.execute(text("CREATE INDEX IF NOT EXISTS ix_wcr_world_source_character ON world_character_references (world_id, source_character_id)"))
