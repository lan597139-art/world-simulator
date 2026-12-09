"""M072 世界平行关系：表达主世界 / 平行世界 / 同人世界 / 衍生世界。

此前世界是单一扁平容器，世界与世界之间没有语义关联：同人文世界、平行时间线
世界只能用「另一个独立世界」来表达，缺少与主世界的关系。

- worlds.parent_world_id：父世界引用，指向同 owner 的另一个世界；主世界为 NULL。
- worlds.relation_type：与父世界的关系，取值 main / alternate / fanfic / derivative。
  - main        主世界（默认，无父世界）。
  - alternate  平行世界（平行时间线，与主世界分叉）。
  - fanfic     同人世界（基于既有作品/世界的同人创作）。
  - derivative 衍生世界（同一宇宙的子语境 / 支线世界）。

关系仅为引用关系，不复制世界数据，也不改变既有实体作用域。
"""

from sqlalchemy import text

from .util import add_column, create_index, table_exists

VERSION = "M072"

COLUMNS = (
    ("parent_world_id", "父世界 ID，主世界为 NULL"),
    ("relation_type", "与父世界的关系，默认 main"),
)


def apply(conn):
    if not table_exists(conn, "worlds"):
        return
    for column, _label in COLUMNS:
        if column == "relation_type":
            add_column(conn, "worlds", column, "TEXT NOT NULL DEFAULT 'main'")
        else:
            add_column(conn, "worlds", column, "TEXT")
    create_index(conn, "ix_worlds_parent_world_id", "worlds", "parent_world_id")
