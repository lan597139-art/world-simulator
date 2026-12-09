"""M064 社区作品世界关联：作品可选择性归入某个世界（选择性互通）。

- community_publications.world_id：NULL 仍为全站公共作品，非 NULL 归入该世界。
- 历史数据保持 NULL，不改变既有全站作品的可见性。
- 服务端在创建/更新时校验作者对该世界有访问权限（owner / 协作者 / 官方世界）。
"""

from sqlalchemy import text

from .util import add_column, create_index

VERSION = "M064"


def apply(conn):
    add_column(conn, "community_publications", "world_id", "VARCHAR")
    create_index(conn, "ix_community_publications_world", "community_publications", "world_id")
