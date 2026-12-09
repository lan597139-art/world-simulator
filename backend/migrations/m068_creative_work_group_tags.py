"""M068 世界作品管理：作品分组 + 内容标签。

- creative_works.work_group：作品管理分组（main 主作品 / side 副作品 /
  fanfic 同人文 / biography 人物传记）。显式存储，替代查询期按字符串派生的
  分组，使「新建作品选分类 / 编辑改分组 / 变更自动移动分组」成为真实数据。
- creative_works.tags：作品内容标签（JSON 数组，自由自定义、去重）。
- 存量作品按现有派生规则回填 work_group，保证原有作品不丢失、正常读取。
"""

import json

from sqlalchemy import text

from .util import add_column, table_exists

VERSION = "M068"

WORK_GROUPS = ("main", "side", "fanfic", "biography")


def _backfill_groups(conn) -> None:
    """按现有 world_creation._work_kind 的等价规则回填存量作品分组。

    分类含「同人」→ fanfic；分类含「传记」或 scene=diary → biography；
    同一世界（world_ids）内最早创建的一篇 → main，其余 → side；
    无世界的单篇作品 → main。
    """
    rows = conn.execute(
        text("SELECT id, world_ids, category, scene FROM creative_works")
    ).fetchall()
    if not rows:
        return

    per_world_first: dict[str, str] = {}
    candidates: list[tuple[str, str, str]] = []
    for row in rows:
        work_id = row[0]
        world_ids = row[1]
        category = row[2] or ""
        scene = row[3] or ""
        if "同人" in category:
            group = "fanfic"
        elif "传记" in category or scene == "diary":
            group = "biography"
        else:
            group = ""
            if isinstance(world_ids, str):
                try:
                    world_ids = json.loads(world_ids)
                except (ValueError, TypeError):
                    world_ids = []
            if world_ids:
                key = str(world_ids[0])
                if key not in per_world_first:
                    per_world_first[key] = work_id
            else:
                key = "__none__"
                per_world_first[key] = work_id
            candidates.append((work_id, key, group))

    for work_id, world_key, group in candidates:
        final = group or ("main" if per_world_first.get(world_key) == work_id else "side")
        conn.execute(
            text("UPDATE creative_works SET work_group = :g WHERE id = :id"),
            {"g": final, "id": work_id},
        )


def apply(conn):
    if not table_exists(conn, "creative_works"):
        return
    add_column(conn, "creative_works", "work_group", "TEXT")
    add_column(conn, "creative_works", "tags", "JSON DEFAULT '[]'")
    _backfill_groups(conn)
    # 兜底：仍为空的行标记为主作品，避免出现未知分组。
    conn.execute(
        text("UPDATE creative_works SET work_group = 'main' WHERE work_group IS NULL OR work_group = ''")
    )
