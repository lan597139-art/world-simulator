"""M080 移除作品对世界资源的显式引用（作品引用）。

作品引用机制（M071）允许作品从所属世界的资源库中挑选事件、关系、组织、
故事线与插画，仅保存引用 ID。该机制已废弃，改为由作品自身的独立结构承担，
因此删除对应的数据模型列：

- creative_works.event_ids
- creative_works.relationship_ids
- creative_works.organization_ids
- creative_works.storyline_ids
- creative_works.illustration_ids

character_ids（作品关联人物）为作品创建表单所依赖的既有字段，予以保留。

新库由重写后的模型直接建立正确结构，本迁移对其为空操作。SQLite 对
DROP COLUMN 的支持较新，列不存在或语句不被支持时静默跳过，保证迁移健壮。
"""

from sqlalchemy import text
from sqlalchemy.exc import OperationalError

from .util import table_exists

VERSION = "M080"

# 待删除的列，顺序与 M071 的建立顺序一致。
COLUMNS = (
    "event_ids",
    "relationship_ids",
    "organization_ids",
    "storyline_ids",
    "illustration_ids",
)


def _drop_column(conn, table: str, column: str) -> None:
    try:
        conn.execute(text(f"ALTER TABLE {table} DROP COLUMN {column}"))
    except OperationalError:
        # 列不存在，或当前 SQLite 不支持 DROP COLUMN，视为已清理。
        pass


def apply(conn):
    if not table_exists(conn, "creative_works"):
        return
    for column in COLUMNS:
        _drop_column(conn, "creative_works", column)
