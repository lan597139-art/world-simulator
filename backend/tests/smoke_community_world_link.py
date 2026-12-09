"""社区作品世界关联验收（作品/世界数据隔离与选择性互通）。

方向：社区公开作品可**选择性**归入某个世界（world_id）。归入后在探索页按世界
聚合、公共作品流可按 world_id 过滤；未归入的作品保持全站公共，历史数据不受影响。

覆盖：
- 发布时可关联世界，DTO 回读 world_id；不关联时为空。
- 作者可更新/迁移作品所属世界。
- 关联不存在或无权访问的世界被拒（404），且不写入。
- 公共作品流支持 world_id 过滤；公开详情暴露 world_id。
- 其他用户不能把作品关联到他人私有世界。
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


def create_user(label: str) -> tuple[models.AppUser, dict]:
    db = SessionLocal()
    username = f"cw-{label}-{suffix}"
    user = models.AppUser(username=username, display_name=f"作品{label}", password_hash=hash_password("password-123"))
    db.add(user)
    db.commit()
    db.refresh(user)
    db.close()
    response = client.post("/api/auth/login", json={"username": username, "password": "password-123"})
    if response.status_code != 200:
        raise RuntimeError(response.text)
    return user, {"Authorization": f"Bearer {response.json()['token']}"}


def create_world(headers: dict, name: str) -> str:
    response = client.post("/api/worlds", headers=headers, json={"name": name, "type": "fiction"})
    if response.status_code != 200:
        raise RuntimeError(response.text)
    return response.json()["id"]


def create_world_direct(owner_user_id: str, name: str) -> str:
    """直接建库第二个世界：新账户仅 1 株建界灵植，避免灵果消耗干扰。"""
    db = SessionLocal()
    world = models.World(
        name=name, type="fiction", owner_id=owner_user_id, product_scene="game",
        createdAt="2024-01-01T00:00:00", updatedAt="2024-01-01T00:00:00",
        world_scale="city", status="draft", time_status="paused", settings={},
    )
    db.add(world)
    db.commit()
    db.refresh(world)
    db.close()
    return world.id


def publish(headers: dict, *, title: str, world_id: str = "", **extra) -> dict:
    payload = {"title": title, "content": "公开正文内容", "work_type": "diary_essay"}
    if world_id:
        payload["world_id"] = world_id
    payload.update(extra)
    response = client.post("/api/community/publications", headers=headers, json=payload)
    if response.status_code != 200:
        raise RuntimeError(response.text)
    return response.json()


def main_test():
    author, ha = create_user("author")
    viewer, hv = create_user("viewer")

    world_a = create_world(ha, f"关联世界A-{suffix}")
    world_b = create_world_direct(author.id, f"关联世界B-{suffix}")

    # 1) 发布时关联世界，DTO 回读。
    linked_a = publish(ha, title=f"关联作品-{suffix}", world_id=world_a)
    check("发布关联世界成功", linked_a.get("world_id") == world_a, linked_a)
    linked = publish(ha, title=f"迁移作品-{suffix}", world_id=world_a)

    # 2) 不关联时 world_id 为空。
    free = publish(ha, title=f"全站作品-{suffix}")
    check("未关联作品 world_id 为空", free.get("world_id") in (None, ""), free)

    # 3) 作者可迁移作品所属世界。
    moved = client.patch(f"/api/community/publications/{linked['id']}", headers=ha, json={"world_id": world_b})
    check("作者可迁移所属世界", moved.status_code == 200 and moved.json().get("world_id") == world_b, moved.text)
    moved_back = client.patch(f"/api/community/publications/{linked['id']}", headers=ha, json={"world_id": ""})
    check("作者可清空所属世界", moved_back.status_code == 200 and moved_back.json().get("world_id") in (None, ""), moved_back.text)

    # 4) 关联不存在或无权访问的世界被拒。
    bad_create = client.post("/api/community/publications", headers=ha, json={
        "title": f"坏关联-{suffix}", "content": "x", "work_type": "diary_essay", "world_id": "missing-world",
    })
    check("关联不存在世界被拒", bad_create.status_code == 404, bad_create.status_code)
    bad_update = client.patch(f"/api/community/publications/{free['id']}", headers=ha, json={"world_id": "missing-world"})
    check("迁移到不存在世界被拒", bad_update.status_code == 404, bad_update.status_code)
    unchanged = client.get(f"/api/community/publications/{free['id']}", headers=ha).json()
    check("被拒后 world_id 未写入", unchanged.get("world_id") in (None, ""), unchanged)

    # 5) 其他用户不能把作品关联到他人私有世界。
    intruder = client.post("/api/community/publications", headers=hv, json={
        "title": f"越权关联-{suffix}", "content": "x", "work_type": "diary_essay", "world_id": world_a,
    })
    check("他人私有世界不可关联", intruder.status_code == 404, intruder.status_code)

    # 6) 公共作品流支持 world_id 过滤，公开详情暴露 world_id。
    feed_a = client.get(f"/api/community/public?world_id={world_a}&limit=100").json()
    check("公共流按世界过滤", any(row["public_id"] == linked_a["public_id"] for row in feed_a), feed_a)
    check("过滤结果不含未关联作品", all(row["world_id"] == world_a for row in feed_a), feed_a)
    feed_none = client.get("/api/community/public?limit=100").json()
    check("公共流默认含全站作品", any(row["public_id"] == free["public_id"] for row in feed_none), feed_none[:1])
    detail = client.get(f"/api/community/public/{linked_a['public_id']}").json()
    check("公开详情暴露所属世界", detail.get("world_id") == world_a, detail)

    print(f"\n===== {passed} passed, {failed} failed")
    return 0 if failed == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main_test())
