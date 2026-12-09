"""灵果资源限制验收：世界种植物创建上限与开发者豁免隔离。

覆盖：
- 普通用户世界数量上限：达到上限后返回 409，且**不消耗**灵植库存。
- 上限为动态可配置（环境变量），提高上限后普通用户可继续创建。
- 开发者（站长）豁免数量上限与灵植消耗：不受上限约束、不扣库存、流水标记 exempt。
- 开发者豁免隔离：开发者创建不影响普通用户的上限；豁免只作用于灵植消耗，
  不改变灵果余额。
"""

import os
import uuid

os.environ.pop("WS_AUTH_DISABLED", None)

from fastapi.testclient import TestClient

import main
import models
import spirit_economy
from auth import hash_password
from database import SessionLocal

client = TestClient(main.app)
passed = failed = 0
suffix = uuid.uuid4().hex[:6]
_SAVED_CAP = os.environ.get("WS_MAX_WORLDS_PER_USER")


def check(name, condition, extra=None):
    global passed, failed
    if condition:
        passed += 1
        print(f"PASS {name}")
    else:
        failed += 1
        print(f"FAIL {name} extra={extra}")


def set_cap(value):
    if value is None:
        os.environ.pop("WS_MAX_WORLDS_PER_USER", None)
    else:
        os.environ["WS_MAX_WORLDS_PER_USER"] = str(value)


def create_user(label: str, *, is_owner: bool = False) -> tuple[models.AppUser, dict]:
    db = SessionLocal()
    username = f"cap-{label}-{suffix}"
    user = models.AppUser(
        username=username, display_name=f"限额{label}",
        password_hash=hash_password("password-123"), is_owner=is_owner,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    db.close()
    response = client.post("/api/auth/login", json={"username": username, "password": "password-123"})
    if response.status_code != 200:
        raise RuntimeError(response.text)
    return user, {"Authorization": f"Bearer {response.json()['token']}"}


def grant_world_seeds(user_id: str, quantity: int) -> None:
    db = SessionLocal()
    spirit_economy.ensure_spirit_catalog(db)
    spirit_economy._ensure_account(db, db.query(models.AppUser).filter(models.AppUser.id == user_id).first(), starter=False)
    plant = db.query(models.SpiritPlantType).filter(models.SpiritPlantType.key == "world_seed").first()
    inventory = db.query(models.SpiritInventory).filter(
        models.SpiritInventory.user_id == user_id,
        models.SpiritInventory.plant_type_id == plant.id,
    ).first()
    if inventory:
        inventory.quantity += quantity
    else:
        db.add(models.SpiritInventory(user_id=user_id, plant_type_id=plant.id, quantity=quantity))
    db.commit()
    db.close()


def inventory_of(user_id: str) -> int:
    db = SessionLocal()
    plant = db.query(models.SpiritPlantType).filter(models.SpiritPlantType.key == "world_seed").first()
    inventory = db.query(models.SpiritInventory).filter(
        models.SpiritInventory.user_id == user_id,
        models.SpiritInventory.plant_type_id == plant.id,
    ).first()
    value = inventory.quantity if inventory else 0
    db.close()
    return value


def create_world(headers: dict, name: str):
    return client.post("/api/worlds", headers=headers, json={"name": name, "type": "fiction"})


def main_test():
    try:
        user, headers = create_user("user")
        grant_world_seeds(user.id, 20)

        # 1) 上限 2：前两个可创建，第三个被拒且不扣库存。
        set_cap(2)
        check("上限内可创建第 1 个世界", create_world(headers, f"限额世界1-{suffix}").status_code == 200)
        check("上限内可创建第 2 个世界", create_world(headers, f"限额世界2-{suffix}").status_code == 200)
        third = create_world(headers, f"限额世界3-{suffix}")
        check("超上限被拒", third.status_code == 409, third.status_code)
        check("超上限提示上限", "上限" in third.text, third.text)
        check("超上限不扣库存", inventory_of(user.id) == 18, inventory_of(user.id))

        # 2) 提高上限后可继续创建（库存仍充足）。
        set_cap(5)
        check("提高上限后第 3 个可创建", create_world(headers, f"限额世界3-{suffix}").status_code == 200)
        check("提高上限后第 4 个可创建", create_world(headers, f"限额世界4-{suffix}").status_code == 200)
        check("提高上限后第 5 个可创建", create_world(headers, f"限额世界5-{suffix}").status_code == 200)
        check("再次超上限被拒", create_world(headers, f"限额世界6-{suffix}").status_code == 409)

        # 3) 开发者豁免上限：站长在同样上限下可创建超过普通用户上限。
        dev, dev_headers = create_user("dev", is_owner=True)
        # 首次 summary 会初始化账户并发放注册灵植，先建立基线再创建。
        client.get("/api/spirit/summary", headers=dev_headers)
        dev_stock_before = inventory_of(dev.id)
        set_cap(2)
        check("开发者第 1 个可创建", create_world(dev_headers, f"站长世界1-{suffix}").status_code == 200)
        check("开发者第 2 个可创建", create_world(dev_headers, f"站长世界2-{suffix}").status_code == 200)
        check("开发者超上限仍可创建", create_world(dev_headers, f"站长世界3-{suffix}").status_code == 200)
        check("开发者不扣灵植库存", inventory_of(dev.id) == dev_stock_before, f"{dev_stock_before}->{inventory_of(dev.id)}")

        # 4) 豁免隔离：开发者流水标记 exempt，且不改变灵果余额。
        fruit_before = client.get("/api/spirit/summary", headers=dev_headers).json()["account"]["fruit_balance"]
        transactions = client.get("/api/spirit/transactions", headers=dev_headers).json()
        creates = [row for row in transactions if row.get("kind") == "consume" and row.get("ref_type") == "world_create"]
        check("开发者消耗流水标记豁免", all(row["exempt"] is True for row in creates) and len(creates) >= 3, creates[:2])
        fruit_after = client.get("/api/spirit/summary", headers=dev_headers).json()["account"]["fruit_balance"]
        check("开发者创建不改灵果余额", fruit_before == fruit_after, f"{fruit_before}->{fruit_after}")

        # 5) 隔离：开发者的豁免不影响普通用户上限。
        normal_extra = create_world(headers, f"限额世界7-{suffix}")
        check("普通用户仍受上限约束", normal_extra.status_code == 409, normal_extra.status_code)
    finally:
        set_cap(_SAVED_CAP)

    print(f"\n===== {passed} passed, {failed} failed")
    return 0 if failed == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main_test())
