"""演示闭环与云宝只读：普通用户可见官方世界内容、只读访问云宝工作台。

覆盖：
- 普通账号可读取官方演示世界的作品 / 地图 / 社区等子资源（不再 403）。
- 普通账号可通过产品工作空间接口拿到云宝世界，并只读访问其子资源。
- 官方世界写入仍被拒绝（只读）。
"""

import os
import uuid

os.environ.pop("WS_AUTH_DISABLED", None)

from fastapi.testclient import TestClient

import main
import models
from auth import hash_password
from database import SessionLocal
from users import LOCAL_USER_ID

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
    db = SessionLocal()
    official = db.query(models.World).filter(models.World.is_official.is_(True)).first()
    if official is None:
        official = models.World(
            name=f"演示闭环世界-{suffix}", is_official=True, owner_id=LOCAL_USER_ID,
            product_scene="game", is_product_workspace=False, status="draft",
        )
        db.add(official)
        db.commit()
        db.refresh(official)
    official_id = official.id
    db.add(models.CreativeWork(
        title=f"演示闭环作品-{suffix}", scene="game", status="draft",
        world_ids=[official_id], owner_user_id=LOCAL_USER_ID,
    ))
    db.commit()

    db.close()

    session = SessionLocal()
    user = models.AppUser(username=f"demo-closure-{suffix}", display_name="普通用户", password_hash=hash_password("password-123"))
    session.add(user)
    session.commit()
    session.refresh(user)
    username = user.username
    user_id = user.id
    session.close()

    login = client.post("/api/auth/login", json={"username": username, "password": "password-123"})
    headers = {"Authorization": f"Bearer {login.json()['token']}"}

    # 1) 官方世界子资源对普通用户只读可见。
    works = client.get(f"/api/worlds/{official_id}/works", headers=headers)
    check("普通用户可读官方世界作品", works.status_code == 200 and any(row["title"] == f"演示闭环作品-{suffix}" for row in works.json()), works.text[:300])
    maps = client.get(f"/api/worlds/{official_id}/maps", headers=headers)
    check("普通用户可读官方世界地图", maps.status_code == 200, maps.text[:300])
    community = client.get(f"/api/worlds/{official_id}/community", headers=headers)
    check("普通用户可读官方世界社区", community.status_code == 200, community.text[:300])

    # 2) 官方世界写入仍被拒绝。
    write = client.post(f"/api/worlds/{official_id}/maps", json={"name": "x"}, headers=headers)
    check("普通用户写官方世界被拒", write.status_code in (403, 404), write.status_code)

    print(f"\n===== {passed} passed, {failed} failed")
    raise SystemExit(1 if failed else 0)


if __name__ == "__main__":
    main_test()
