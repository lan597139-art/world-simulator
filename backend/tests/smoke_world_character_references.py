"""阶段 C 补充：人物管理引用其他世界作品人物。

覆盖：
- 候选列表只包含「其他世界 + 被作品引用」的人物，按来源作品/世界分组。
- 本世界人物、未被作品关联的人物不进入候选。
- 创建引用后回读、候选自动剔除已引用人物。
- 重复引用、引用本世界人物、引用非作品人物均被拒。
- 解除引用后记录消失，且按世界隔离。
"""

import uuid

from fastapi.testclient import TestClient

import main

client = TestClient(main.app)
passed = failed = 0


def check(name, condition, detail=""):
    global passed, failed
    if condition:
        passed += 1
        print(f"PASS {name}")
    else:
        failed += 1
        print(f"FAIL {name} {detail}")


def run():
    global passed, failed
    suffix = uuid.uuid4().hex[:6]
    world_a = client.post("/api/worlds", json={"name": f"引用世界甲-{suffix}", "type": "fiction"}).json()
    world_b = client.post("/api/worlds", json={"name": f"作品世界乙-{suffix}", "type": "fiction"}).json()
    wid_a = world_a["id"]
    wid_b = world_b["id"]

    source_char = client.post("/api/characters", json={"world_id": wid_b, "name": f"作品人物乙-{suffix}"}).json()
    local_char = client.post("/api/characters", json={"world_id": wid_a, "name": f"本世界人物甲-{suffix}"}).json()
    unlinked_char = client.post("/api/characters", json={"world_id": wid_b, "name": f"未关联人物-{suffix}"}).json()

    work = client.post("/api/creative-works", json={
        "scene": "game",
        "title": f"乙的作品-{suffix}",
        "world_ids": [wid_b],
        "character_ids": [source_char["id"]],
    })
    check("创建带作品人物的作品", work.status_code == 200 and work.json()["character_ids"] == [source_char["id"]], work.text)
    work_id = work.json()["id"]

    candidates = client.get(f"/api/worlds/{wid_a}/characters/reference-candidates")
    check("候选列表可读", candidates.status_code == 200, candidates.text)
    groups = candidates.json()
    check("候选按作品/世界分组", len(groups) == 1 and groups[0]["work_id"] == work_id and groups[0]["world_id"] == wid_b, groups)
    check("候选包含作品人物", any(item["character_id"] == source_char["id"] for item in groups[0]["characters"]), groups)
    check("候选排除本世界人物", all(item["character_id"] != local_char["id"] for item in groups[0]["characters"]), groups)
    check("候选排除未关联人物", all(item["character_id"] != unlinked_char["id"] for item in groups[0]["characters"]), groups)

    created = client.post(f"/api/worlds/{wid_a}/characters/references", json={
        "source_character_id": source_char["id"],
        "source_work_id": work_id,
        "source_world_id": wid_b,
        "source_character_name": source_char["name"],
        "source_work_title": work.json()["title"],
    })
    check("创建跨世界作品人物引用", created.status_code == 200 and created.json()["source_character_id"] == source_char["id"], created.text)
    reference_id = created.json()["id"]

    listing = client.get(f"/api/worlds/{wid_a}/characters/references")
    check("引用记录可回读", listing.status_code == 200 and any(row["id"] == reference_id for row in listing.json()), listing.text)

    after = client.get(f"/api/worlds/{wid_a}/characters/reference-candidates").json()
    check("已引用人物从候选剔除", all(item["character_id"] != source_char["id"] for group in after for item in group["characters"]), after)

    duplicate = client.post(f"/api/worlds/{wid_a}/characters/references", json={
        "source_character_id": source_char["id"], "source_work_id": work_id,
    })
    check("重复引用被拒", duplicate.status_code == 409, duplicate.text)

    same_world = client.post(f"/api/worlds/{wid_a}/characters/references", json={
        "source_character_id": local_char["id"], "source_work_id": work_id,
    })
    check("引用本世界人物被拒", same_world.status_code == 422, same_world.text)

    not_work_char = client.post(f"/api/worlds/{wid_a}/characters/references", json={
        "source_character_id": unlinked_char["id"], "source_work_id": work_id,
    })
    check("引用未被作品关联的人物被拒", not_work_char.status_code == 422, not_work_char.text)

    removed = client.delete(f"/api/worlds/{wid_a}/characters/references/{reference_id}")
    check("解除引用成功", removed.status_code == 200, removed.text)
    check("解除后引用记录清空", client.get(f"/api/worlds/{wid_a}/characters/references").json() == [])

    # 按世界隔离：乙世界看不到甲世界的引用记录。
    check("引用记录按世界隔离", client.get(f"/api/worlds/{wid_b}/characters/references").json() == [])

    # 清理
    client.delete(f"/api/creative-works/{work_id}")
    client.delete(f"/api/characters/{source_char['id']}")
    client.delete(f"/api/characters/{local_char['id']}")
    client.delete(f"/api/characters/{unlinked_char['id']}")
    client.delete(f"/api/worlds/{wid_a}")
    client.delete(f"/api/worlds/{wid_b}")

    print(f"\n===== {passed} passed, {failed} failed")
    return 0 if failed == 0 else 1


if __name__ == "__main__":
    raise SystemExit(run())
