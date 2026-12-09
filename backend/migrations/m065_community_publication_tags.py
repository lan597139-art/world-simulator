"""M065 社区作品 #keyword 标签。

- community_publications.tags：从正文自动提取并可手动补充的标签列表。
- 历史数据保持空列表，不回填虚构标签。
"""

from .util import add_column

VERSION = "M065"


def apply(conn):
    add_column(conn, "community_publications", "tags", "JSON DEFAULT '[]'")
