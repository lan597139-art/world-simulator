"""M071 作品作用域关联：作品可从世界库挑选更多实体。

将「作品人物 / 世界人物库」的作用域逻辑推广到事件、关系、组织、故事线与插画：

- creative_works.event_ids：作品关联的事件 ID 列表。
- creative_works.relationship_ids：作品关联的关系 ID 列表。
- creative_works.organization_ids：作品关联的组织 ID 列表。
- creative_works.storyline_ids：作品关联的故事线（story_projects）ID 列表。
- creative_works.illustration_ids：作品关联的插画（world_illustrations）ID 列表。

均与既有 character_ids 同构（JSON 数组，只保存引用），保证世界数据与作品数据
之间的隔离机制不被破坏。存量作品无需回填，默认空列表。
"""

from sqlalchemy import text

from .util import add_column, table_exists

VERSION = "M071"

# (列名, 说明)
COLUMNS = (
    ("event_ids", "作品关联事件"),
    ("relationship_ids", "作品关联关系"),
    ("organization_ids", "作品关联组织"),
    ("storyline_ids", "作品关联故事线"),
    ("illustration_ids", "作品关联插画"),
)


def apply(conn):
    if not table_exists(conn, "creative_works"):
        return
    for column, _label in COLUMNS:
        add_column(conn, "creative_works", column, "JSON DEFAULT '[]'")
