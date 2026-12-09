"""M063 移除灵果收费体验残留（数据模型方向修正）。

产品方向调整为「阅读他人作品、体验他人 OC 对话均不消耗灵果」，收费体验
字段与授权表不再需要。对已应用旧版 M059 的数据库，清理以下残留：

- community_publications.experience_enabled / experience_fruit
- community_publication_versions.experience_snapshot
- community_experience_grants 表及其索引

新库由重写后的 M059 直接建立正确结构，本迁移对其为空操作。SQLite 对
DROP COLUMN 的支持较新，列不存在或语句不被支持时静默跳过，保证迁移健壮。
"""

from sqlalchemy import text
from sqlalchemy.exc import OperationalError

VERSION = "M063"


def _drop_column(conn, table: str, column: str) -> None:
    try:
        conn.execute(text(f"ALTER TABLE {table} DROP COLUMN {column}"))
    except OperationalError:
        # 列不存在，或当前 SQLite 不支持 DROP COLUMN，视为已清理。
        pass


def apply(conn):
    _drop_column(conn, "community_publications", "experience_enabled")
    _drop_column(conn, "community_publications", "experience_fruit")
    _drop_column(conn, "community_publication_versions", "experience_snapshot")
    for stmt in (
        "DROP INDEX IF EXISTS ix_community_grants_publication",
        "DROP INDEX IF EXISTS ix_community_grants_user",
        "DROP TABLE IF EXISTS community_experience_grants",
    ):
        conn.execute(text(stmt))
