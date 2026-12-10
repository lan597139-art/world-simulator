"""Vercel Python 入口：把 FastAPI 应用挂到 /api/*。

Vercel 的 Python runtime 会自动寻找本模块的 `app` 变量；
实际路由由 vercel.json 的 rewrite 指到 /api/index，FastAPI 仍按原始路径匹配。
"""
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BACKEND = os.path.join(ROOT, "backend")
if BACKEND not in sys.path:
    sys.path.insert(0, BACKEND)

os.environ.setdefault("WS_VERCEL", "1")

from main import app  # noqa: E402  (路径注入后才能导入)

__all__ = ["app"]
