"""社交动态 #标签与讨论话题标签：解析、渲染与筛选。

覆盖：
- 动态正文中的 #标签 自动解析为 tags 字段，供前端渲染为可点击话题。
- 发布讨论时可携带标签；讨论列表支持按标签筛选。
- 标签不匹配时列表为空。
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
    username = f"hash-{label}-{suffix}"
    user = models.AppUser(username=username, display_name=f"话题{label}", password_hash=hash_password("password-123"))
    db.add(user)
    db.commit()
    db.refresh(user)
    db.close()
    token = client.post("/api/auth/login", json={"username": username, "password": "password-123"}).json()["token"]
    return {"Authorization": f"Bearer {token}"}


def main_test():
    headers = create_user("author")

    # 1) 动态正文 #标签 自动解析。
    r = client.post("/api/social/posts", headers=headers, json={
        "body": "今天在写 #世界构建，顺手记录 #写作 笔记，再提一次 #世界构建。",
        "channels": ["social"], "visibility": "public",
    })
    post = r.json()
    check("动态正文 #标签 自动解析", r.status_code == 200 and post.get("tags") == ["世界构建", "写作"], r.text[:300])

    # 2) 讨论创建携带标签，列表回读。
    r = client.post("/api/community/topics", headers=headers, json={
        "category": "discussion", "title": f"世界观规则讨论-{suffix}", "body": "如何让规则自洽？", "tags": ["世界观", "规则"],
    })
    check("讨论可创建标签", r.status_code == 200 and r.json().get("tags") == ["世界观", "规则"], r.text[:300])
    topic_id = r.json()["id"]

    r2 = client.post("/api/community/topics", headers=headers, json={
        "category": "discussion", "title": f"写作技巧讨论-{suffix}", "body": "如何提升文笔？", "tags": ["写作"],
    })
    check("第二个讨论创建成功", r2.status_code == 200, r2.text[:300])

    # 3) 按标签筛选讨论。
    r = client.get("/api/community/topics?tag=世界观", headers=headers)
    items = r.json()
    check("讨论标签筛选命中", r.status_code == 200 and any(item["id"] == topic_id for item in items), r.text[:300])
    check("讨论标签筛选排除不匹配项", all("写作" not in (item.get("tags") or []) for item in items), [i.get("tags") for i in items])

    r = client.get("/api/community/topics?tag=不存在的话题", headers=headers)
    check("讨论标签无匹配时为空", r.status_code == 200 and r.json() == [], r.text[:300])

    print(f"\n===== {passed} passed, {failed} failed")
    return 0 if failed == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main_test())
