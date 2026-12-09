"""M078 作品创作类型与世界层级对齐：修正历史 work_group 冲突值。

新架构规定创作类型由所属世界的层级决定：

- 主世界（level = 0）只允许：主作品 main、副作品 side、人物传记 biography。
- 子世界（level > 0）只允许：同人文 fanfic、副作品 side、人物传记 biography。

历史数据里可能存在主世界挂同人文、子世界挂主作品等冲突。本迁移在不删除
任何作品、不改写世界归属的前提下，仅将**明确冲突**的 work_group 收敛为
主/子世界都允许的「副作品 side」，保证存量数据可继续展示与编辑。

未归属世界（world_ids 为空）的作品无法判定层级，保持原值不做改动。
"""

import json

from sqlalchemy import text

from .util import table_exists

VERSION = "M078"

MAIN_WORLD_GROUPS = {"main", "side", "biography"}
SUB_WORLD_GROUPS = {"fanfic", "side", "biography"}


def apply(conn):
    if not table_exists(conn, "creative_works") or not table_exists(conn, "worlds"):
        return

    world_levels = {
        row[0]: row[1]
        for row in conn.execute(text("SELECT id, level FROM worlds")).fetchall()
    }
    rows = conn.execute(
        text("SELECT id, world_ids, work_group FROM creative_works")
    ).fetchall()

    for work_id, world_ids_raw, work_group in rows:
        if not world_ids_raw:
            continue
        try:
            world_ids = json.loads(world_ids_raw)
        except (TypeError, ValueError):
            continue
        if not isinstance(world_ids, list) or not world_ids:
            continue
        level = world_levels.get(str(world_ids[0]))
        if level is None:
            continue
        allowed = SUB_WORLD_GROUPS if int(level) > 0 else MAIN_WORLD_GROUPS
        if work_group not in allowed:
            conn.execute(
                text("UPDATE creative_works SET work_group = 'side' WHERE id = :i"),
                {"i": work_id},
            )
