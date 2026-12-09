"""M076 多级世界继承：表达主世界 / 子世界 / 多级子世界的层级与继承范围。

M072 只实现了世界之间的**单层父子引用**（parent_world_id + relation_type），
没有"继承"语义：子世界创建出来是空白世界，父世界的人物 / 事件 / 地点 / 组织
不会进入子世界，也无法识别根世界与世界层级。

本迁移在不改动既有字段语义、不删除任何数据的前提下增量增加：

- worlds.root_world_id：根世界 ID；主世界为自身，子世界沿父链向上得到。
- worlds.level：世界层级；主世界 0，直接子世界 1，多级子世界逐级递增。
- worlds.inherit_scope：JSON，子世界继承范围，如
  {"seed": true, "characters": true, "events": true, ...}；
  NULL 表示沿用默认（全量继承可继承项）。

同时对**存量已带 parent_world_id 的世界**自动回填 root_world_id / level，
保证历史数据与新多级架构一致。回填采用迭代收敛，兼容多级链。
"""

from sqlalchemy import text

from .util import add_column, create_index, table_exists

VERSION = "M076"

COLUMNS = (
    ("root_world_id", "根世界 ID，主世界为自身"),
    ("level", "世界层级，主世界 0，逐级递增"),
    ("inherit_scope", "继承范围 JSON，NULL = 默认全量继承"),
)

MAX_ITERATIONS = 25


def _apply_columns(conn):
    for column, _label in COLUMNS:
        if column == "level":
            add_column(conn, "worlds", column, "INTEGER")
        elif column == "inherit_scope":
            add_column(conn, "worlds", column, "TEXT")
        else:
            add_column(conn, "worlds", column, "TEXT")
    create_index(conn, "ix_worlds_root_world_id", "worlds", "root_world_id")
    create_index(conn, "ix_worlds_level", "worlds", "level")


def _backfill(conn):
    """迭代计算 root_world_id / level，兼容任意层级深度。

    - 无父世界的主世界：level=0，root=自身。
    - 父世界已有 level：level=父.level+1，root=父.root_world_id。
    - 父世界缺失 / 尚未计算：本轮跳过，下一轮再算；最终仍无父信息的按主世界处理。
    """
    if not table_exists(conn, "worlds"):
        return

    def rows():
        return conn.execute(
            text("SELECT id, parent_world_id FROM worlds")
        ).fetchall()

    data = rows()

    # 主世界先落地。
    conn.execute(
        text(
            "UPDATE worlds SET level = 0, root_world_id = id "
            "WHERE parent_world_id IS NULL OR parent_world_id = ''"
        )
    )

    for _ in range(MAX_ITERATIONS):
        data = {row[0]: (row[1] or "") for row in rows()}
        pending = []
        for world_id, parent_id in data.items():
            if not parent_id or parent_id == world_id:
                continue
            parent_level = conn.execute(
                text("SELECT level FROM worlds WHERE id = :i"), {"i": parent_id}
            ).fetchone()
            if parent_level is None or parent_level[0] is None:
                pending.append(world_id)
                continue
            root = conn.execute(
                text("SELECT root_world_id FROM worlds WHERE id = :i"), {"i": parent_id}
            ).fetchone()
            conn.execute(
                text(
                    "UPDATE worlds SET level = :lvl, root_world_id = :root "
                    "WHERE id = :i"
                ),
                {
                    "lvl": int(parent_level[0]) + 1,
                    "root": root[0] if root and root[0] else parent_id,
                    "i": world_id,
                },
            )
        if not pending:
            break

    # 兜底：父链断裂（父世界缺失/已删除）的世界按主世界处理，避免层级永久为空。
    conn.execute(
        text(
            "UPDATE worlds SET level = 0, root_world_id = id "
            "WHERE level IS NULL"
        )
    )


def apply(conn):
    if not table_exists(conn, "worlds"):
        return
    _apply_columns(conn)
    _backfill(conn)
