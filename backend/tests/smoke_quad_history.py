"""一键四连个人记录与浏览历史联动。

覆盖：
- 对剧情/写作作品执行一键四连，个人中心（UserCheer）能看到点赞与收藏。
- 对公开作品执行一键四连，同时写入社区点赞/收藏，个人记录可见。
- 重复四连幂等，不产生重复记录。
- 浏览历史支持剧情目标，且可回读。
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


def main_test():
    session = SessionLocal()
    user = models.AppUser(username=f"quad-history-{suffix}", display_name="四连用户", password_hash=hash_password("password-123"))
    session.add(user)
    session.commit()
    session.refresh(user)
    username = user.username
    user_id = user.id
    session.close()

    login = client.post("/api/auth/login", json={"username": username, "password": "password-123"})
    headers = {"Authorization": f"Bearer {login.json()['token']}"}

    world = client.post("/api/worlds", json={"name": f"四连世界-{suffix}"}, headers=headers).json()
    story = client.post("/api/writings", json={
        "world_id": world["id"], "title": f"四连作品-{suffix}", "content": "正文", "plain_text": "正文",
        "mode": "explorer", "status": "published",
    }, headers=headers).json()

    # 1) 剧情/写作作品一键四连：个人记录含点赞与收藏。
    quad = client.post("/api/social/cheers/quad", json={"target_type": "storyline", "target_id": story["id"]}, headers=headers)
    check("剧情四连成功", quad.status_code == 200 and quad.json().get("actions", {}).get("like") is True, quad.text[:300])
    cheers = client.get("/api/social/me/cheers", headers=headers).json()["items"]
    kinds = {row["kind"] for row in cheers}
    check("个人记录含点赞", "like" in kinds, kinds)
    check("个人记录含收藏", "favorite" in kinds, kinds)
    check("个人记录含推荐", "recommend" in kinds, kinds)
    check("个人记录含打赏", "tip" in kinds, kinds)

    # 2) 重复四连幂等。
    client.post("/api/social/cheers/quad", json={"target_type": "storyline", "target_id": story["id"]}, headers=headers)
    cheers2 = client.get("/api/social/me/cheers", headers=headers).json()["items"]
    like_rows = [row for row in cheers2 if row["kind"] == "like" and row["target_id"] == story["id"]]
    check("重复四连不产生重复点赞", len(like_rows) == 1, like_rows)

    # 3) 公开作品四连：社区点赞/收藏 + 个人记录。
    pub = client.post("/api/community/publications", json={
        "title": f"公开作品-{suffix}", "content": "正文", "work_type": "diary_essay", "public_visible": True,
    }, headers=headers)
    check("公开作品发布", pub.status_code in (200, 201), pub.text[:300])
    pub_id = pub.json()["id"]
    quad2 = client.post("/api/social/cheers/quad", json={"target_type": "work", "target_id": pub_id}, headers=headers)
    check("公开作品四连成功", quad2.status_code == 200, quad2.text[:300])
    status = client.get(f"/api/social/cheers/status?target_type=work&target_id={pub_id}", headers=headers).json()["actions"]
    check("公开作品社区点赞生效", status.get("like") is True, status)
    check("公开作品社区收藏生效", status.get("favorite") is True, status)
    cheers3 = client.get("/api/social/me/cheers", headers=headers).json()["items"]
    pub_like = [row for row in cheers3 if row["kind"] == "like" and row["target_id"] == pub_id]
    check("公开作品个人点赞记录", len(pub_like) == 1, pub_like)

    # 4) 浏览历史支持剧情目标。
    hist = client.post("/api/social/history", json={"target_type": "storyline", "target_id": story["id"]}, headers=headers)
    check("记录剧情浏览历史", hist.status_code == 200, hist.text[:300])
    rows = client.get("/api/social/history", headers=headers).json()["items"]
    hit = next((row for row in rows if row["target_id"] == story["id"]), None)
    check("浏览历史可回读剧情", hit is not None and hit["title"] == f"四连作品-{suffix}", rows)

    # 5) 重复浏览刷新时间，不产生重复条目。
    client.post("/api/social/history", json={"target_type": "storyline", "target_id": story["id"]}, headers=headers)
    rows2 = client.get("/api/social/history", headers=headers).json()["items"]
    hit2 = [row for row in rows2 if row["target_id"] == story["id"]]
    check("重复浏览不产生重复历史", len(hit2) == 1, hit2)

    print(f"\n===== {passed} passed, {failed} failed")
    raise SystemExit(1 if failed else 0)


if __name__ == "__main__":
    main_test()
