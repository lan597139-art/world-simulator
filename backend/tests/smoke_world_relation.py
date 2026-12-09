"""世界平行关系（M072）验收。

方向：世界可以与一个父世界建立 main / alternate / fanfic / derivative 关系，
用于表达主世界、平行时间线、同人世界与衍生世界。

覆盖：
- 创建主世界默认 main、无父世界。
- 创建平行/同人/衍生世界需指定合法父世界，字段正确回读。
- 非法关系类型、缺少父世界、主世界指定父世界、父世界不存在均 422。
- 不能把自身设为父世界，也不能形成父子环。
- 更新世界可切换关系，列表回读关系字段。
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
_tokens: dict[str, str] = {}


def check(name, condition, extra=None):
    global passed, failed
    if condition:
        passed += 1
        print(f"PASS {name}")
    else:
        failed += 1
        print(f"FAIL {name} extra={extra}")


def make_owner(label: str) -> models.AppUser:
    db = SessionLocal()
    user = models.AppUser(
        username=f"wr-{label}-{suffix}",
        display_name=f"关系{label}",
        password_hash=hash_password("password-123"),
        is_owner=True,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    db.close()
    return user


def auth(user: models.AppUser) -> dict:
    if user.id in _tokens:
        return {"Authorization": f"Bearer {_tokens[user.id]}"}
    r = client.post("/api/auth/login", json={"username": user.username, "password": "password-123"})
    if r.status_code != 200:
        raise RuntimeError(r.text)
    _tokens[user.id] = r.json()["token"]
    return {"Authorization": f"Bearer {_tokens[user.id]}"}


def create_world(headers: dict, name: str, **extra):
    payload = {"name": name, "description": "relation test", "type": "fiction"}
    payload.update(extra)
    return client.post("/api/worlds", headers=headers, json=payload)


def main_test():
    user = make_owner("owner")
    headers = auth(user)

    # 1) 主世界：默认 main、无父世界。
    main_resp = create_world(headers, f"主世界-{suffix}")
    check("主世界默认 main", main_resp.status_code == 200 and main_resp.json().get("relation_type") == "main", main_resp.text)
    check("主世界无父世界", main_resp.status_code == 200 and not main_resp.json().get("parent_world_id"), main_resp.text)
    main_id = main_resp.json()["id"]

    # 2) 平行世界：指定父世界，字段回读正确。
    alter_resp = create_world(headers, f"平行世界-{suffix}", relation_type="alternate", parent_world_id=main_id)
    check("平行世界创建成功", alter_resp.status_code == 200, alter_resp.text)
    alter = alter_resp.json()
    check("平行世界关系与父世界", alter.get("relation_type") == "alternate" and alter.get("parent_world_id") == main_id, alter)

    # 3) GET 详情回读关系字段。
    detail = client.get(f"/api/worlds/{alter['id']}", headers=headers)
    check("详情回读平行关系", detail.status_code == 200 and detail.json().get("relation_type") == "alternate" and detail.json().get("parent_world_id") == main_id, detail.text)

    # 4) 同人 / 衍生世界创建。
    fan_resp = create_world(headers, f"同人世界-{suffix}", relation_type="fanfic", parent_world_id=main_id)
    check("同人世界创建成功", fan_resp.status_code == 200 and fan_resp.json().get("relation_type") == "fanfic", fan_resp.text)
    der_resp = create_world(headers, f"衍生世界-{suffix}", relation_type="derivative", parent_world_id=main_id)
    check("衍生世界创建成功", der_resp.status_code == 200 and der_resp.json().get("relation_type") == "derivative", der_resp.text)

    # 5) 非法关系类型 -> 422。
    bad_rel = create_world(headers, f"非法关系-{suffix}", relation_type="nope")
    check("非法关系类型 422", bad_rel.status_code == 422, bad_rel.text)

    # 6) 非主世界缺父世界 -> 422。
    no_parent = create_world(headers, f"缺父世界-{suffix}", relation_type="alternate")
    check("非主世界缺父世界 422", no_parent.status_code == 422, no_parent.text)

    # 7) 主世界却指定父世界 -> 422。
    parent_on_main = create_world(headers, f"主世界带父-{suffix}", relation_type="main", parent_world_id=main_id)
    check("主世界指定父世界 422", parent_on_main.status_code == 422, parent_on_main.text)

    # 8) 父世界不存在 -> 422。
    missing = create_world(headers, f"父世界不存在-{suffix}", relation_type="alternate", parent_world_id="does-not-exist")
    check("父世界不存在 422", missing.status_code == 422, missing.text)

    # 9) 不能把自身设为父世界 -> 422。
    self_parent = client.patch(f"/api/worlds/{main_id}", headers=headers, json={"relation_type": "alternate", "parent_world_id": main_id})
    check("自身作父世界 422", self_parent.status_code == 422, self_parent.text)

    # 10) 更新衍生世界的关系为同人，父子关系仍生效。
    upd = client.patch(f"/api/worlds/{der_resp.json()['id']}", headers=headers, json={"relation_type": "fanfic", "parent_world_id": main_id})
    check("更新为同人关系成功", upd.status_code == 200, upd.text)
    after = client.get(f"/api/worlds/{der_resp.json()['id']}", headers=headers).json()
    check("更新后关系回读", after.get("relation_type") == "fanfic" and after.get("parent_world_id") == main_id, after)

    # 11) 不能把自身设为父世界 -> 422。
    self_parent = client.patch(f"/api/worlds/{alter['id']}", headers=headers, json={"relation_type": "derivative", "parent_world_id": alter["id"]})
    check("自身作父世界（更新）422", self_parent.status_code == 422, self_parent.text)

    # 12) 不能形成父子环：fan 的父是 main，再把 main 的父设为 fan 即成环。
    cycle = client.patch(f"/api/worlds/{main_id}", headers=headers, json={"relation_type": "derivative", "parent_world_id": fan_resp.json()["id"]})
    check("父子环 422", cycle.status_code == 422, cycle.text)

    # 13) 列表回读关系字段。
    listed = client.get("/api/worlds", headers=headers).json()
    ids = {w["id"] for w in listed}
    check("列表包含新建世界", {main_id, alter["id"]} <= ids, ids)
    listed_alter = next((w for w in listed if w["id"] == alter["id"]), {})
    check("列表回读平行关系", listed_alter.get("relation_type") == "alternate" and listed_alter.get("parent_world_id") == main_id, listed_alter)

    # 14) 世界彻底删除级联清理创作者文件夹：自引用 RESTRICT 不得导致 FK 失败。
    cascade_world = create_world(headers, f"级联世界-{suffix}").json()
    cascade_id = cascade_world["id"]
    db = SessionLocal()
    root = models.CreatorFolder(owner_id=user.id, world_id=cascade_id, name="根目录", sort_order=0)
    db.add(root)
    db.flush()
    db.add(models.CreatorFolder(owner_id=user.id, world_id=cascade_id, parent_id=root.id, name="子目录", sort_order=0))
    db.add(models.CreatorAsset(
        owner_id=user.id, world_id=cascade_id, folder_id=root.id,
        asset_type="file", title="资产",
    ))
    db.commit()
    db.close()
    trashed = client.delete(f"/api/worlds/{cascade_id}", headers=headers)
    check("级联世界进入回收站", trashed.status_code == 200, trashed.text)
    emptied = client.delete("/api/trash", headers=headers)
    check("清空回收站含文件夹不报 500", emptied.status_code == 200, emptied.text)

    print(f"\n===== {passed} passed, {failed} failed")
    return 0 if failed == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main_test())
