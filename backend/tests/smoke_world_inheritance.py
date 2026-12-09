"""主世界与子世界多级继承（M076/M077）验收。

方向：在 M072 单层父子关系之上，实现多级层级、跨世界继承读取与写时复制覆盖。

覆盖：
- 世界层级：主世界 level=0/root=自身；子世界/孙世界层级与根世界正确贯通。
- 世界树与继承概览接口。
- 写时复制：子世界下推编辑祖先世界实体时生成本地覆盖行，上级世界原数据不变。
- 本地覆盖优先：资源库只出现本世界原生行与本地覆盖行，不重复出现引用记录。
- 非祖先世界跨世界编辑被拒绝（422）。
- 世界种子（settings）继承回退与本地覆盖不污染上级世界。
- inherit_scope 字段可随世界编辑更新。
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
        username=f"inh-{label}-{suffix}",
        display_name=f"继承{label}",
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
    payload = {"name": name, "description": "inheritance test", "type": "fiction"}
    payload.update(extra)
    return client.post("/api/worlds", headers=headers, json=payload)


def create_character(headers: dict, world_id: str, name: str) -> dict:
    return client.post(
        "/api/characters", headers=headers,
        json={"world_id": world_id, "name": name},
    ).json()


def main_test():
    user = make_owner("owner")
    headers = auth(user)

    # ------------------------------------------------------------------
    # 1) 层级贯通
    # ------------------------------------------------------------------
    main_resp = create_world(headers, f"继承主世界-{suffix}")
    check("主世界创建成功", main_resp.status_code == 200, main_resp.text)
    main_id = main_resp.json()["id"]
    check("主世界 level=0", main_resp.json().get("level") == 0, main_resp.json())
    check("主世界 root=自身", main_resp.json().get("root_world_id") == main_id, main_resp.json())

    child_resp = create_world(headers, f"继承子世界-{suffix}", relation_type="alternate", parent_world_id=main_id)
    check("子世界创建成功", child_resp.status_code == 200, child_resp.text)
    child_id = child_resp.json()["id"]
    check("子世界 level=1", child_resp.json().get("level") == 1, child_resp.json())
    check("子世界 root=主世界", child_resp.json().get("root_world_id") == main_id, child_resp.json())

    grand_resp = create_world(headers, f"继承孙世界-{suffix}", relation_type="derivative", parent_world_id=child_id)
    check("孙世界创建成功", grand_resp.status_code == 200, grand_resp.text)
    grand_id = grand_resp.json()["id"]
    check("孙世界 level=2", grand_resp.json().get("level") == 2, grand_resp.json())
    check("孙世界 root=主世界", grand_resp.json().get("root_world_id") == main_id, grand_resp.json())

    # 不存在的父链不影响（孤儿世界退化为自身根）。
    orphan_resp = create_world(headers, f"继承孤儿-{suffix}")
    check("孤儿世界 level=0", orphan_resp.json().get("level") == 0 and orphan_resp.json().get("root_world_id") == orphan_resp.json()["id"], orphan_resp.json())

    # ------------------------------------------------------------------
    # 2) 世界树 / 继承概览
    # ------------------------------------------------------------------
    tree = client.get("/api/worlds/tree", headers=headers)
    check("世界树接口可用", tree.status_code == 200, tree.text)
    tree_ids = {n["id"]: n for n in tree.json()["roots"]}
    found = {main_id: None, child_id: None, grand_id: None}

    def walk(nodes):
        for node in nodes:
            if node["id"] in found and found[node["id"]] is None:
                found[node["id"]] = node
            walk(node.get("children", []))

    walk(tree.json()["roots"])
    check("世界树含主世界", found[main_id] is not None)
    check("世界树父子嵌套", found[child_id] is not None and found[child_id].get("parent_world_id") == main_id, found[child_id])
    check("世界树孙代嵌套", found[grand_id] is not None and found[grand_id].get("parent_world_id") == child_id, found[grand_id])

    summary = client.get(f"/api/worlds/{grand_id}/inheritance", headers=headers)
    check("继承概览接口可用", summary.status_code == 200, summary.text)
    sdata = summary.json()
    check("继承概览层级=2", sdata.get("level") == 2, sdata)
    check("继承概览根世界=主世界", sdata.get("root_world_id") == main_id, sdata)
    check("继承概览祖先链长度=2", len(sdata.get("ancestors", [])) == 2, sdata)

    # ------------------------------------------------------------------
    # 3) 人物写时复制（M077）
    # ------------------------------------------------------------------
    hero = create_character(headers, main_id, f"主世界人物-{suffix}")
    check("主世界人物创建", bool(hero.get("id")), hero)

    child_chars_default = client.get(f"/api/worlds/{child_id}/characters", headers=headers).json()
    check("子世界默认不含祖先人物", len(child_chars_default) == 0, child_chars_default)

    # 写时复制：在子世界下推编辑主世界人物，生成本地覆盖行。
    upd = client.patch(
        f"/api/characters/{hero['id']}", headers=headers,
        json={"world_id": child_id, "basic_profile": {"role": "本地覆盖"}},
    )
    check("子世界覆盖主世界人物成功", upd.status_code == 200, upd.text)
    local_char = upd.json()
    check("覆盖行 world_id=子世界", local_char.get("world_id") == child_id, local_char)
    check("覆盖行 override_of_id=原人物", local_char.get("override_of_id") == hero["id"], local_char)
    check("覆盖行 is_override", local_char.get("is_override") is True, local_char)

    # 上级世界原人物未被污染。
    db = SessionLocal()
    parent_row = db.query(models.Character).filter(models.Character.id == hero["id"]).first()
    check("上级世界人物未被修改", parent_row is not None and parent_row.world_id == main_id and parent_row.basic_profile.get("role") != "本地覆盖", parent_row)
    override_count = db.query(models.Character).filter(
        models.Character.world_id == child_id,
        models.Character.override_of_id == hero["id"],
        models.Character.is_override.is_(True),
    ).count()
    db.close()
    check("本地覆盖行仅一条", override_count == 1, override_count)

    # 本地覆盖优先：资源库只出现本地行。
    child_chars_after = client.get(f"/api/worlds/{child_id}/characters", headers=headers).json()
    check("覆盖后子世界仅一条人物", len(child_chars_after) == 1, child_chars_after)
    check("覆盖后为本地行", child_chars_after[0].get("is_override") is True, child_chars_after)

    # 再次编辑本地覆盖行不产生新行。
    upd2 = client.patch(
        f"/api/characters/{local_char['id']}", headers=headers,
        json={"basic_profile": {"role": "再次编辑"}},
    )
    check("本地覆盖行二次编辑成功", upd2.status_code == 200, upd2.text)
    db = SessionLocal()
    override_count2 = db.query(models.Character).filter(
        models.Character.world_id == child_id,
        models.Character.override_of_id == hero["id"],
        models.Character.is_override.is_(True),
    ).count()
    db.close()
    check("二次编辑不新增覆盖行", override_count2 == 1, override_count2)

    # 非祖先世界跨世界编辑被拒绝。
    other = create_world(headers, f"继承无关世界-{suffix}").json()
    cross = client.patch(
        f"/api/characters/{hero['id']}", headers=headers,
        json={"world_id": other["id"], "basic_profile": {"role": "越权"}},
    )
    check("非祖先世界跨世界编辑 422", cross.status_code == 422, cross.text)

    # ------------------------------------------------------------------
    # 4) 事件 / 关系 / 组织 / 地点写时复制
    # ------------------------------------------------------------------
    ev = client.post("/api/events", headers=headers, json={
        "world_id": main_id, "name": f"主世界事件-{suffix}", "description": "x",
    }).json()
    check("主世界事件创建", bool(ev.get("id")), ev)
    ev_upd = client.patch(
        f"/api/events/{ev['id']}", headers=headers,
        json={"world_id": child_id, "description": "本地覆盖事件"},
    )
    check("子世界覆盖事件成功", ev_upd.status_code == 200 and ev_upd.json().get("world_id") == child_id, ev_upd.text)

    hero2 = create_character(headers, main_id, f"主世界人物2-{suffix}")
    rel = client.post("/api/relationships", headers=headers, json={
        "world_id": main_id, "source_type": "character", "source_id": hero["id"],
        "target_type": "character", "target_id": hero2["id"], "relation_type": "friend",
    }).json()
    check("主世界关系创建", bool(rel.get("id")), rel)
    rel_upd = client.patch(
        f"/api/relationships/{rel['id']}", headers=headers,
        json={"world_id": child_id, "strength_level": 5},
    )
    check("子世界覆盖关系成功", rel_upd.status_code == 200 and rel_upd.json().get("world_id") == child_id, rel_upd.text)

    org = client.post("/api/organizations", headers=headers, json={
        "world_id": main_id, "name": f"主世界组织-{suffix}",
    }).json()
    check("主世界组织创建", bool(org.get("id")), org)
    org_upd = client.patch(
        f"/api/organizations/{org['id']}", headers=headers,
        json={"world_id": child_id, "mission": "本地使命"},
    )
    check("子世界覆盖组织成功", org_upd.status_code == 200 and org_upd.json().get("world_id") == child_id, org_upd.text)

    loc = client.post("/api/locations", headers=headers, json={
        "world_id": main_id, "name": f"主世界地点-{suffix}",
    }).json()
    check("主世界地点创建", bool(loc.get("id")), loc)
    loc_upd = client.patch(
        f"/api/locations/{loc['id']}", headers=headers,
        json={"world_id": child_id, "description": "本地描述"},
    )
    check("子世界覆盖地点成功", loc_upd.status_code == 200 and loc_upd.json().get("world_id") == child_id, loc_upd.text)

    # ------------------------------------------------------------------
    # 5) 世界种子（settings）继承与本地覆盖
    # ------------------------------------------------------------------
    client.put(f"/api/worlds/{main_id}/settings", headers=headers, json={
        "selections": {"genre": "xuanhuan"}, "parameters": {"scale": 3},
    })
    child_settings = client.get(f"/api/worlds/{child_id}/settings?include_inherited=true", headers=headers).json()
    check("子世界种子继承主世界", child_settings.get("selections", {}).get("genre") == "xuanhuan" and child_settings.get("inherited") is True, child_settings)

    child_settings_save = client.put(f"/api/worlds/{child_id}/settings", headers=headers, json={
        "selections": {"genre": "xianxia"}, "parameters": {"scale": 5},
    })
    check("子世界保存本地种子成功", child_settings_save.status_code == 200, child_settings_save.text)
    child_settings_after = client.get(f"/api/worlds/{child_id}/settings", headers=headers).json()
    check("子世界种子已本地化", child_settings_after.get("selections", {}).get("genre") == "xianxia" and child_settings_after.get("inherited") is False, child_settings_after)

    db = SessionLocal()
    main_settings = db.query(models.WorldSettings).filter(models.WorldSettings.world_id == main_id).first()
    check("上级世界种子未被污染", main_settings is not None and (main_settings.selections or {}).get("genre") == "xuanhuan", main_settings)
    db.close()

    # ------------------------------------------------------------------
    # 6) inherit_scope 随世界编辑更新
    # ------------------------------------------------------------------
    hero3 = create_character(headers, main_id, f"主世界人物3-{suffix}")
    story = client.post("/api/stories", headers=headers, json={
        "world_id": main_id, "title": f"主世界故事线-{suffix}",
    }).json()
    check("主世界故事线创建", bool(story.get("id")), story)

    scope_patch = client.patch(f"/api/worlds/{child_id}", headers=headers, json={
        "inherit_scope": {"characters": False},
    })
    check("inherit_scope 更新成功", scope_patch.status_code == 200, scope_patch.text)

    child_detail = client.get(f"/api/worlds/{child_id}", headers=headers)
    check("inherit_scope 回读生效", child_detail.json().get("inherit_scope", {}).get("characters") is False, child_detail.json().get("inherit_scope"))
    check("无关资源仍可创建", bool(hero3.get("id")) and bool(story.get("id")))

    print(f"\n===== {passed} passed, {failed} failed")
    return 0 if failed == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main_test())
