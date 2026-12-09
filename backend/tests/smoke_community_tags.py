"""社区作品 #keyword 标签验收。

方向：作品正文中的 #keyword 会被自动提取为标签；作者也可手动补充。
标签去重、限量（最多 8 个、单个 ≤ 24 字符），并在作者视图与公开视图中回读。
"""

import os
import uuid

os.environ.pop("WS_AUTH_DISABLED", None)

from fastapi.testclient import TestClient

import main
import models
from auth import hash_password
from database import SessionLocal

client = TestClient(main.app)
passed = failed = 0
suffix = uuid.uuid4().hex[:6]


def check(name, condition, extra=None):
    global passed, failed
    if condition:
        passed += 1
        print(f"PASS {name}")
    else:
        failed += 1
        print(f"FAIL {name} extra={extra}")


def create_user(label: str) -> dict:
    db = SessionLocal()
    username = f"tag-{label}-{suffix}"
    user = models.AppUser(username=username, display_name=f"标签{label}", password_hash=hash_password("password-123"))
    db.add(user)
    db.commit()
    db.refresh(user)
    db.close()
    response = client.post("/api/auth/login", json={"username": username, "password": "password-123"})
    if response.status_code != 200:
        raise RuntimeError(response.text)
    return {"Authorization": f"Bearer {response.json()['token']}"}


def publish(headers: dict, *, title: str, content: str, **extra) -> dict:
    payload = {"title": title, "content": content, "work_type": "diary_essay"}
    payload.update(extra)
    response = client.post("/api/community/publications", headers=headers, json=payload)
    if response.status_code != 200:
        raise RuntimeError(response.text)
    return response.json()


def main_test():
    headers = create_user("author")

    # 1) 正文中的 #keyword 自动提取，去掉前导 #，去重。
    auto = publish(headers, title=f"标签作品-{suffix}", content="这是关于 #世界 与 #原创角色 的正文，再次提到 #世界。")
    check("正文 #keyword 自动提取", auto.get("tags") == ["世界", "原创角色"], auto)

    # 2) 手动标签与自动提取合并、去重、限量。
    merged = publish(headers, title=f"合并标签-{suffix}", content="#科幻", tags=["#科幻", "手动"])
    check("手动与自动标签合并去重", merged.get("tags") == ["科幻", "手动"], merged)

    # 3) 最多 8 个标签。
    many = publish(headers, title=f"超量标签-{suffix}", content="#1 #2 #3 #4 #5 #6 #7 #8 #9 #10")
    check("标签最多 8 个", len(many.get("tags") or []) == 8, many)

    # 4) 标题中的 #keyword 也会被提取。
    titled = publish(headers, title=f"#标题标签 作品-{suffix}", content="正文无标签")
    check("标题 #keyword 提取", titled.get("tags") == ["标题标签"], titled)

    # 5) 公开详情回读标签。
    detail = client.get(f"/api/community/public/{auto['public_id']}").json()
    check("公开详情回读标签", detail.get("tags") == ["世界", "原创角色"], detail)

    # 6) 作者可更新标签。
    updated = client.patch(f"/api/community/publications/{auto['id']}", headers=headers, json={"tags": ["新标签", "另一个"]})
    check("作者可更新标签", updated.status_code == 200 and updated.json().get("tags") == ["新标签", "另一个"], updated.text)

    print(f"\n===== {passed} passed, {failed} failed")
    return 0 if failed == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main_test())
