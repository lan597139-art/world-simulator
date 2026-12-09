"""世界完善进度：分类统计、总体加权进度、快照与可展开明细。

覆盖：
- 空世界进度偏低，基础信息字段决定 basics 分数。
- 补全基础信息、新增人物后对应类别与总体进度随之提升。
- 快照端点与完整端点口径一致。
- 不存在世界返回 404；他人世界不泄露存在性。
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
_tokens = {}


def check(name, condition, extra=None):
    global passed, failed
    if condition:
        passed += 1
        print(f"PASS {name}")
    else:
        failed += 1
        print(f"FAIL {name} extra={extra}")


def make_user(label: str) -> models.AppUser:
    db = SessionLocal()
    user = models.AppUser(
        username=f"wp-{label}-{suffix}",
        display_name=f"进度{label}",
        password_hash=hash_password("password-123"),
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    db.close()
    return user


def make_world(user: models.AppUser, label: str, **fields) -> models.World:
    db = SessionLocal()
    world = models.World(
        name=f"进度世界-{label}-{suffix}",
        description=fields.get("description", ""),
        background=fields.get("background", ""),
        world_scale=fields.get("world_scale", "city"),
        status=fields.get("status", "draft"),
        map_image_url=fields.get("map_image_url", ""),
        owner_id=user.id,
    )
    db.add(world)
    db.commit()
    db.refresh(world)
    db.close()
    return world


def token_for(user: models.AppUser) -> str:
    if user.id in _tokens:
        return _tokens[user.id]
    r = client.post("/api/auth/login", json={"username": user.username, "password": "password-123"})
    if r.status_code != 200:
        raise RuntimeError(r.text)
    _tokens[user.id] = r.json()["token"]
    return _tokens[user.id]


def auth(user: models.AppUser) -> dict:
    return {"Authorization": f"Bearer {token_for(user)}"}


def main_test():
    empty_user = make_user("empty")
    full_user = make_user("full")
    other_user = make_user("other")
    world = make_world(empty_user, "empty")
    world2 = make_world(full_user, "full", description="有简介", background="有背景", status="running", map_image_url="https://example.test/map.png")

    # 1) 空世界：基础信息不完整，总体进度应偏低。
    r = client.get(f"/api/worlds/{world.id}/progress", headers=auth(empty_user))
    check("进度端点可读", r.status_code == 200, r.text[:200])
    data = r.json()
    check("总体进度为低档", data["percent"] <= 20, data)
    check("grade 为起步或待建设", data["grade"] in ("starting", "empty"), data["grade"])
    metrics = {m["key"]: m for m in data["metrics"]}
    check("包含九类指标", len(metrics) == 9, list(metrics))
    check("人物类别为空", metrics["characters"]["status"] == "empty", metrics["characters"])
    check("空世界 next 指向基础信息", data["next"] == "basics", data["next"])

    # 2) 补全基础信息后 basics 提升，总体进度上升。
    r = client.get(f"/api/worlds/{world2.id}/progress", headers=auth(full_user))
    data2 = r.json()
    metrics2 = {m["key"]: m for m in data2["metrics"]}
    check("基础信息补全后完成", metrics2["basics"]["status"] == "done", metrics2["basics"])
    check("总体进度高于空世界", data2["percent"] > data["percent"], (data["percent"], data2["percent"]))

    # 3) 新增人物后 characters 提升，总体进度进一步上升。
    db = SessionLocal()
    for i in range(3):
        db.add(models.Character(world_id=world2.id, name=f"人物{i}-{suffix}"))
    db.commit()
    db.close()
    r = client.get(f"/api/worlds/{world2.id}/progress", headers=auth(full_user))
    data3 = r.json()
    metrics3 = {m["key"]: m for m in data3["metrics"]}
    check("人物达到目标后完成", metrics3["characters"]["status"] == "done", metrics3["characters"])
    check("总体进度随人物增加", data3["percent"] > data2["percent"], (data2["percent"], data3["percent"]))

    # 4) 快照与完整端点口径一致。
    r = client.get(f"/api/worlds/{world2.id}/progress/snapshot", headers=auth(full_user))
    check("快照可读且口径一致", r.status_code == 200 and r.json()["percent"] == data3["percent"], r.text[:200])

    # 5) 不存在世界返回 404。
    r = client.get("/api/worlds/does-not-exist/progress", headers=auth(empty_user))
    check("不存在世界返回 404", r.status_code == 404, r.status_code)

    # 6) 他人世界不泄露存在性。
    r = client.get(f"/api/worlds/{world2.id}/progress", headers=auth(other_user))
    check("他人世界返回 404", r.status_code == 404, r.status_code)

    # 清理
    db = SessionLocal()
    for w in (world, world2):
        db.query(models.Character).filter(models.Character.world_id == w.id).delete()
        db.query(models.World).filter(models.World.id == w.id).delete()
    db.query(models.AppUser).filter(models.AppUser.username.like(f"wp-%{suffix}")).delete()
    db.commit()
    db.close()

    print(f"\n===== {passed} passed, {failed} failed =====")
    return failed == 0


if __name__ == "__main__":
    ok = main_test()
    raise SystemExit(0 if ok else 1)
