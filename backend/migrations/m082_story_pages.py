"""M082 写作章节支持离散页面管理。

写作工作台正文从「单份文档流式分栏分页」改为「离散页面模型」：一个章节可包含
多张页面，支持新建空白页、在当前页前后插入、上移/下移排序、删除页面，并在每页
显示「第 N 页 / 共 M 页」页码。

- stories.pages：JSON 数组，按顺序保存章节内所有页面，元素为 {id, html}。
  content 仍为所有页面 HTML 的拼接，供旧版正文消费方继续使用。

全新库由 Base.metadata.create_all 建表，本迁移对存量库补齐同名列。
"""

from migrations.util import add_column

VERSION = "M082"


def apply(conn):
    add_column(conn, "stories", "pages", "JSON DEFAULT '[]'")
