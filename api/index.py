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
# Vercel 函数文件系统只读，上传与临时文件只能落 /tmp；本地存储仅用于过渡。
os.environ.setdefault("WS_UPLOAD_DIR", "/tmp/uploads")
os.environ.setdefault("WS_STORAGE_BACKEND", "local")
# 生产环境绝不启用服务端共享 Key：AI 一律 BYOK。
os.environ.setdefault("AI_SERVER_KEY_ENABLED", "false")

from main import app  # noqa: E402  (路径注入后才能导入)

__all__ = ["app"]
