"""M077 实体继承标记：为可被继承的业务实体增加来源与覆盖标记。

多级继承要求：子世界可以引用父世界的人物 / 地点 / 组织 / 事件等，但子世界
修改这些内容时必须形成**当前世界自己的差异**，不能直接改上级世界的数据。

为此在可继承实体表上增加三列（全部可空、向后兼容，历史行默认本地原创）：

- inherited_from_world_id：该行继承自哪个世界；NULL = 本世界原创。
- override_of_id：本地覆盖副本所替代的继承实体 ID；NULL = 非覆盖副本。
- is_override：是否为本地覆盖副本（1/0）。

覆盖采用**写时复制（copy-on-write）**：子世界首次修改某个继承实体时，在子世界
复制一条本地行（override_of_id 指向被覆盖的继承实体），后续只改本地行，
上级世界数据始终不被触碰。

仅对任务书要求的核心实体加列：人物、地点、组织、关系、事件、世界插画、故事线。
"""

from sqlalchemy import text

from .util import add_column, create_index, table_exists

VERSION = "M077"

ENTITY_TABLES = (
    "characters",
    "locations",
    "organizations",
    "relationships",
    "events",
    "world_illustrations",
    "story_projects",
)

COLUMNS = (
    ("inherited_from_world_id", "TEXT"),
    ("override_of_id", "TEXT"),
    ("is_override", "INTEGER NOT NULL DEFAULT 0"),
)


def apply(conn):
    for table in ENTITY_TABLES:
        if not table_exists(conn, table):
            continue
        for column, ddl in COLUMNS:
            add_column(conn, table, column, ddl)
        create_index(conn, f"ix_{table}_inherited_from", table, "inherited_from_world_id")
        create_index(conn, f"ix_{table}_override_of", table, "override_of_id")
