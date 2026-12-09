"""阶段 J：作品（书）结构与写作互通。

覆盖作品章节目录的增删改排序，以及写作产出章节进入作品的双向互通：
- 作品章节 CRUD 与排序；
- 写作章节通过 from-story 进入作品（来源、字数、关联）；
- 章节直接以 story_id 关联写作章节；
- 越权与用户隔离；删除作品级联删除章节。
"""

import uuid

from fastapi.testclient import TestClient

import main
import models
from database import SessionLocal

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
    world = client.post("/api/worlds", json={"name": f"书结构世界-{suffix}", "type": "fiction"}).json()
    wid = world["id"]

    work = client.post("/api/creative-works", json={
        "scene": "literature", "title": f"书海-{suffix}", "summary": "验证作品书结构与写作互通。",
        "category": "长篇小说", "status": "in_progress", "world_ids": [wid],
    }).json()
    work_id = work["id"]
    check("创建作品", work.get("id") == work_id, work)

    # --- 手动章节 CRUD 与排序 ---
    empty_chapters = client.get(f"/api/creative-works/{work_id}/chapters")
    check("空作品目录可读", empty_chapters.status_code == 200 and empty_chapters.json() == [], empty_chapters.text)

    c1 = client.post(f"/api/creative-works/{work_id}/chapters", json={"title": "第一章 起航"}).json()
    c2 = client.post(f"/api/creative-works/{work_id}/chapters", json={"title": "第二章 远航"}).json()
    c3 = client.post(f"/api/creative-works/{work_id}/chapters", json={"title": "第三章 归来"}).json()
    check("新增手动章节", len({c1["id"], c2["id"], c3["id"]}) == 3, (c1, c2, c3))
    check("章节默认状态草稿", c1["status"] == "draft" and c1["source"] == "manual", c1)
    check("章节顺序递增", [c1["order_index"], c2["order_index"], c3["order_index"]] == [0, 1, 2], (c1, c2, c3))

    renamed = client.patch(f"/api/creative-works/{work_id}/chapters/{c1['id']}", json={"title": "第一章 启程", "status": "completed"})
    check("章节重命名与状态", renamed.status_code == 200 and renamed.json()["title"] == "第一章 启程" and renamed.json()["status"] == "completed", renamed.text)

    reordered = client.post(f"/api/creative-works/{work_id}/chapters/reorder", json={"chapter_ids": [c3["id"], c1["id"], c2["id"]]})
    check("章节重排成功", reordered.status_code == 200, reordered.text)
    listed = client.get(f"/api/creative-works/{work_id}/chapters").json()
    check("重排后顺序正确", [row["id"] for row in listed] == [c3["id"], c1["id"], c2["id"]], listed)

    deleted = client.delete(f"/api/creative-works/{work_id}/chapters/{c2['id']}")
    check("删除章节", deleted.status_code == 200, deleted.text)
    check("删除后仅剩两章", len(client.get(f"/api/creative-works/{work_id}/chapters").json()) == 2)

    # --- 写作互通：写作章节进入作品 ---
    story = client.post("/api/writings", json={
        "world_id": wid, "title": f"写作章节-{suffix}", "content": "<p>这是写作产出的正文，共几百字。</p>",
    }).json()
    check("创建写作章节", story.get("id") and story.get("word_count", 0) > 0, story)

    added = client.post(f"/api/creative-works/{work_id}/chapters/from-story", json={"story_id": story["id"]})
    check("写作章节加入作品", added.status_code == 200, added.text)
    chapter = added.json()
    check("关联章节来源为写作", chapter["source"] == "writing" and chapter["story_id"] == story["id"], chapter)
    check("关联章节带写作字数", chapter["word_count"] == story["word_count"], chapter)
    check("关联章节带写作标题", chapter["story_title"] == story["title"], chapter)

    created_with_story = client.post(f"/api/creative-works/{work_id}/chapters", json={"story_id": story["id"], "title": "外传"})
    check("创建章节可直接关联写作", created_with_story.status_code == 200 and created_with_story.json()["story_id"] == story["id"], created_with_story.text)
    linked_id = created_with_story.json()["id"]

    unlinked = client.patch(f"/api/creative-works/{work_id}/chapters/{linked_id}", json={"story_id": None})
    check("可解除写作关联", unlinked.status_code == 200 and unlinked.json()["story_id"] is None and unlinked.json()["source"] == "manual", unlinked.text)

    # --- 校验与隔离 ---
    other_story_id = None
    db = SessionLocal()
    other_story = models.Story(
        owner_user_id="other-user", world_id=wid, title="他人章节",
        content="<p>x</p>", plain_text="x", word_count=1, mode="explorer", status="draft",
    )
    db.add(other_story)
    db.commit()
    db.refresh(other_story)
    other_story_id = other_story.id
    db.close()
    forbidden = client.post(f"/api/creative-works/{work_id}/chapters/from-story", json={"story_id": other_story_id})
    check("他人写作章节不可加入", forbidden.status_code == 404, forbidden.text)

    missing = client.post(f"/api/creative-works/{work_id}/chapters/from-story", json={"story_id": "missing-story"})
    check("不存在写作章节被拒", missing.status_code == 404, missing.text)

    db = SessionLocal()
    other_work = models.CreativeWork(
        owner_user_id="other-user", scene="game", title="他人作品",
        status="draft", category="世界观", world_ids=[], character_ids=[], settings={},
    )
    db.add(other_work)
    db.commit()
    other_work_id = other_work.id
    db.close()
    check("他人作品目录不可读", client.get(f"/api/creative-works/{other_work_id}/chapters").status_code == 404)
    check("他人作品章节不可写", client.post(f"/api/creative-works/{other_work_id}/chapters", json={"title": "偷"}).status_code == 404)

    # --- 删除作品级联删除章节 ---
    before = len(client.get(f"/api/creative-works/{work_id}/chapters").json())
    client.delete(f"/api/creative-works/{work_id}")
    db = SessionLocal()
    remaining = db.query(models.WorkChapter).filter(models.WorkChapter.work_id == work_id).count()
    db.close()
    check("删除作品级联删除章节", before > 0 and remaining == 0, f"before={before} remaining={remaining}")

    # 清理
    client.delete(f"/api/creative-works/{other_work_id}")
    client.delete(f"/api/writings/{story['id']}")
    db = SessionLocal()
    db.query(models.Story).filter(models.Story.id == other_story_id).delete()
    db.commit()
    db.close()
    client.delete(f"/api/worlds/{wid}")

    print(f"\n===== {passed} passed, {failed} failed")
    return 0 if failed == 0 else 1


if __name__ == "__main__":
    raise SystemExit(run())
