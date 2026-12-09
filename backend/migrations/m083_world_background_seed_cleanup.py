"""M083 世界背景与种子配置分离。

历史保存逻辑曾把整份世界种子配置（`{"selections":…,"parameters":…}`）写进
`worlds.background`，导致「世界背景」页的「创建背景」文本框显示一大段 JSON，
也污染了写作 / 助手里读取世界背景的上下文。

本迁移把这类背景里的种子配置迁回 `world_settings`（仅在配置行缺失或为空时，
避免覆盖用户后来的编辑），随后清空被污染的 `worlds.background`。
"""

import json

from sqlalchemy import text

from .util import utcnow

VERSION = "M083"


def _is_empty(value) -> bool:
    if value is None:
        return True
    if isinstance(value, str):
        try:
            value = json.loads(value)
        except Exception:
            return True
    return not value


def apply(conn):
    rows = conn.execute(text("SELECT id, background FROM worlds")).fetchall()
    for world_id, background in rows:
        if not background or not isinstance(background, str):
            continue
        raw = background.strip()
        if not raw.startswith("{"):
            continue
        try:
            data = json.loads(raw)
        except Exception:
            continue
        if not isinstance(data, dict) or "selections" not in data:
            continue

        selections = data.get("selections") or {}
        parameters = data.get("parameters") or {}

        existing = conn.execute(
            text("SELECT selections FROM world_settings WHERE world_id = :w"),
            {"w": world_id},
        ).fetchone()
        if existing is None:
            if not _is_empty(selections):
                conn.execute(
                    text(
                        "INSERT INTO world_settings "
                        "(world_id, selections, parameters, revision, updated_at) "
                        "VALUES (:w, :s, :p, 1, :now)"
                    ),
                    {
                        "w": world_id,
                        "s": json.dumps(selections, ensure_ascii=False),
                        "p": json.dumps(parameters, ensure_ascii=False),
                        "now": utcnow(),
                    },
                )
        elif _is_empty(existing[0]) and not _is_empty(selections):
            conn.execute(
                text(
                    "UPDATE world_settings SET selections = :s, parameters = :p, "
                    "revision = revision + 1, updated_at = :now "
                    "WHERE world_id = :w"
                ),
                {
                    "w": world_id,
                    "s": json.dumps(selections, ensure_ascii=False),
                    "p": json.dumps(parameters, ensure_ascii=False),
                        "now": utcnow(),
                },
            )

        conn.execute(
            text("UPDATE worlds SET background = '' WHERE id = :w"),
            {"w": world_id},
        )
