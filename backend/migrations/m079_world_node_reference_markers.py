"""M079 世界结构节点显式引用标记。

世界结构库的引用此前只是把世界节点复制成作品自己树里的目录节点，
没有保留来源。按统一所有权 / 引用 / 来源规则，结构引用应与人物 / 地点 /
组织 / 关系 / 事件 / 故事线一致：引用只建立指向来源世界结构节点的引用记录，
来源世界通过 inherited_from_world_id 保留，引用记录只读。

为 world_nodes 增加与其它实体一致的三列（全部可空、向后兼容）：

- inherited_from_world_id：该节点引用自哪个世界；NULL = 本世界原创。
- override_of_id：本地覆盖副本所替代的来源节点 ID；NULL = 非覆盖副本。
- is_override：是否为本地覆盖副本（1/0）。
"""

from sqlalchemy import text

from .util import add_column, create_index, table_exists

VERSION = "M079"

COLUMNS = (
    ("inherited_from_world_id", "TEXT"),
    ("override_of_id", "TEXT"),
    ("is_override", "INTEGER NOT NULL DEFAULT 0"),
)


def apply(conn):
    if not table_exists(conn, "world_nodes"):
        return
    for column, ddl in COLUMNS:
        add_column(conn, "world_nodes", column, ddl)
    create_index(conn, "ix_world_nodes_inherited_from", "world_nodes", "inherited_from_world_id")
    create_index(conn, "ix_world_nodes_override_of", "world_nodes", "override_of_id")
