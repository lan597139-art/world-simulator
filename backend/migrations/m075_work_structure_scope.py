"""M075 作品世界结构作用域：world_nodes 增加 work_id。

主世界结构（work_id 为 NULL）与作品独立维护的世界结构目录树（work_id 指向
creative_works.id）共用同一张表与同一套节点 CRUD，但作用域彼此隔离：

- NULL：主世界结构目录。
- 非空：某作品自己的世界结构目录树，可自由增删改；也可通过「从世界结构库添加」
  引用主世界结构节点（以 entity_ref + ref_type='world_node' 表示引用）。

这样同人作品可以拥有与主世界不同、自行组织的世界结构。

SQLite 的 ALTER TABLE 无法为新列补外键，故此处仅加列与索引；全新库由
Base.metadata.create_all 建表时会带上完整外键约束。
"""

from sqlalchemy import text

from .util import add_column, create_index, table_exists

VERSION = "M075"


def apply(conn):
    if not table_exists(conn, "world_nodes"):
        return
    add_column(conn, "world_nodes", "work_id", "VARCHAR")
    create_index(conn, "ix_world_nodes_work_id", "world_nodes", "work_id")
