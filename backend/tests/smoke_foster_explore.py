"""foster 探索与广场 / 世界作品管理后端验收。

覆盖：
- 题材标签库读取、自定义标签创建、作品题材标签写入与回读。
- 作品统计聚合（推荐/免费打赏/实际打赏灵果/繁荣度）。
- 公共作品流排序（latest/updated/hot/like/view）。
- 排行榜（作品/世界/OC × 繁荣度/点赞/浏览）。
- 作品独立打赏（真实扣减灵果、创作者到账、与免费四连分离）。
- 广场 #话题创建、搜索与聚合。
- 创意作品 work_group / tags 读写，以及世界当前工作作品持久化。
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


def create_user(label: str, owner: bool = False) -> dict:
    db = SessionLocal()
    username = f"fos-{label}-{suffix}"
    user = models.AppUser(username=username, display_name=f"验收{label}", password_hash=hash_password("password-123"), is_owner=owner)
    db.add(user)
    db.commit()
    db.refresh(user)
    db.close()
    response = client.post("/api/auth/login", json={"username": username, "password": "password-123"})
    if response.status_code != 200:
        raise RuntimeError(response.text)
    return {"Authorization": f"Bearer {response.json()['token']}"}


def publish(headers: dict, *, title: str, content: str, **extra) -> dict:
    payload = {"title": title, "content": content, "work_type": "diary_essay"}
    payload.update(extra)
    response = client.post("/api/community/publications", headers=headers, json=payload)
    if response.status_code != 200:
        raise RuntimeError(response.text)
    return response.json()


def create_work(headers: dict, *, title: str, **extra) -> dict:
    payload = {"scene": "literature", "title": title, "summary": extra.pop("summary", "简介")}
    payload.update(extra)
    response = client.post("/api/creative-works", headers=headers, json=payload)
    if response.status_code != 200:
        raise RuntimeError(response.text)
    return response.json()


def main_test():
    author = create_user("author", owner=True)
    tipper = create_user("tipper")

    # ---- 题材标签库 ----
    cat = client.get("/api/community/genre-tags", headers=author).json()
    categories = cat.get("categories") or []
    check("题材标签库返回 12 个分类", len(categories) == 12, len(categories))
    sci = next((c for c in categories if c["slug"] == "sci_future"), None)
    check("科幻分类存在且含标签", bool(sci and sci["tags"]), sci)
    tag_id = (sci or {}).get("tags", [{}])[0].get("id", "")
    check("题材标签含 id", bool(tag_id))

    created = client.post("/api/community/genre-tags", headers=author,
                          json={"category_id": sci["id"], "name": f"验收标签{suffix}"})
    check("创建自定义题材标签", created.status_code == 200 and created.json().get("created") is True, created.text)
    custom_tag_id = created.json().get("id", "")
    dup = client.post("/api/community/genre-tags", headers=author,
                      json={"category_id": sci["id"], "name": f"验收标签{suffix}"})
    check("重复题材标签不重复创建", dup.status_code == 200 and dup.json().get("created") is False, dup.text)

    # ---- 作品题材标签 ----
    work = publish(author, title=f"题材作品-{suffix}", content="正文内容", genre_tag_ids=[tag_id])
    check("发布时写入题材标签", work.get("genre_tags") and work["genre_tags"][0]["id"] == tag_id, work.get("genre_tags"))
    patched = client.patch(f"/api/community/publications/{work['id']}", headers=author,
                           json={"genre_tag_ids": [tag_id]})
    check("作者可更新题材标签", patched.status_code == 200 and len(patched.json().get("genre_tags") or []) == 1, patched.text)

    # ---- 作品统计聚合 ----
    client.post(f"/api/community/public/{work['public_id']}/like", headers=tipper)
    client.post(f"/api/community/public/{work['public_id']}/comments", headers=tipper, json={"body": "很赞"})
    stats = client.get(f"/api/community/public/{work['public_id']}", headers=author).json()
    check("统计：点赞=1", stats.get("like_count") == 1, stats.get("like_count"))
    check("统计：评论=1", stats.get("comment_count") == 1, stats.get("comment_count"))
    check("统计：推荐/打赏初始为 0", stats.get("recommend_count") == 0 and stats.get("free_tip_count") == 0)
    check("统计：繁荣度 > 0", (stats.get("prosperity") or 0) > 0, stats.get("prosperity"))

    # 一键四连：免费打赏不扣灵果
    quad = client.post("/api/social/cheers/quad", headers=tipper,
                       json={"target_type": "work", "target_id": work["public_id"]})
    check("一键四连成功", quad.status_code == 200, quad.text)
    stats2 = client.get(f"/api/community/public/{work['public_id']}", headers=author).json()
    check("四连后推荐=1 免费打赏=1", stats2.get("recommend_count") == 1 and stats2.get("free_tip_count") == 1, stats2)
    check("四连不产生实际灵果", stats2.get("tip_fruit_total") == 0, stats2.get("tip_fruit_total"))

    # ---- 独立打赏 ----
    before = client.get("/api/spirit/summary", headers=tipper).json()["account"]
    tip = client.post(f"/api/community/public/{work['public_id']}/tip", headers=tipper, json={"amount": 20})
    check("独立打赏成功", tip.status_code == 200 and tip.json().get("amount") == 20, tip.text)
    after = client.get("/api/spirit/summary", headers=tipper).json()["account"]
    check("独立打赏真实扣减灵果", after.get("fruit_balance", 0) < before.get("fruit_balance", 0),
          (before.get("fruit_balance"), after.get("fruit_balance")))
    stats3 = client.get(f"/api/community/public/{work['public_id']}", headers=author).json()
    check("独立打赏灵果累计=20", stats3.get("tip_fruit_total") == 20, stats3.get("tip_fruit_total"))

    # 不能打赏自己的作品
    self_tip = client.post(f"/api/community/public/{work['public_id']}/tip", headers=author, json={"amount": 5})
    check("不能打赏自己的作品", self_tip.status_code == 422, self_tip.status_code)

    # ---- 公共流排序 ----
    # 榜单/热度按真实数据聚合，先构造一篇高热度作品，保证排序与榜单断言稳定。
    hot_work = publish(author, title=f"热门作品-{suffix}", content="高热正文")
    for _ in range(10):
        client.post(f"/api/community/public/{hot_work['public_id']}/like", headers=tipper)
    for _ in range(6):
        client.post(f"/api/community/public/{hot_work['public_id']}/comments", headers=tipper, json={"body": "好评"})
    latest = client.get("/api/community/public?limit=50", headers=author).json()
    check("公共流返回作品", len(latest) >= 1)
    hot = client.get("/api/community/public?sort=hot&limit=50", headers=author).json()
    check("按热度排序可用", any(item["public_id"] == hot_work["public_id"] for item in hot), [i["public_id"] for i in hot])
    like_sorted = client.get("/api/community/public?sort=like&limit=50", headers=author).json()
    check("按点赞排序可用", like_sorted and like_sorted[0]["like_count"] >= (like_sorted[-1]["like_count"] if like_sorted else 0))

    # ---- 排行榜 ----
    rank = client.get("/api/community/rankings?type=work&metric=prosperity&range=all&limit=50", headers=author).json()
    check("作品榜返回条目", rank.get("items") and rank["items"][0].get("rank") == 1, rank)
    check("作品榜含目标作品", any(item.get("public_id") == hot_work["public_id"] for item in rank["items"]), [i.get("public_id") for i in rank["items"]])
    bad = client.get("/api/community/rankings?type=nope", headers=author)
    check("排行榜非法类型被拒", bad.status_code == 422, bad.status_code)

    # 回归：world/oc 榜单过去会因 World.createdAt 列名错误抛 500（浏览器表现为 CORS 失败）。
    for rank_type in ("work", "world", "oc"):
        for metric in ("prosperity", "like", "view"):
            for rng in ("all", "7d", "30d"):
                resp = client.get(
                    f"/api/community/rankings?type={rank_type}&metric={metric}&range={rng}&limit=10",
                    headers=author,
                )
                ok = resp.status_code == 200 and resp.json().get("type") == rank_type
                check(f"{rank_type}榜 {metric}/{rng} 可用", ok, resp.status_code)

    # ---- 广场话题 ----
    htag = client.post("/api/community/hashtags", headers=author,
                       json={"name": f"话题{suffix}", "description": "测试话题"})
    check("创建话题", htag.status_code == 200 and htag.json().get("created") is True, htag.text)
    dup_h = client.post("/api/community/hashtags", headers=author, json={"name": f"话题{suffix}"})
    check("重复话题不重复创建", dup_h.json().get("created") is False, dup_h.text)
    listed = client.get(f"/api/community/hashtags?q=话题{suffix}", headers=author).json()
    check("话题可搜索", any(row["name"] == f"话题{suffix}" for row in listed), listed)
    post = client.post("/api/social/posts", headers=author,
                       json={"body": f"带着 #话题{suffix} 来分享", "visibility": "public"})
    check("发布含话题动态成功", post.status_code == 200, post.text)
    detail = client.get(f"/api/community/hashtags/{f'话题{suffix}'}", headers=author).json()
    check("话题聚合返回动态", detail.get("post_count", 0) >= 1, detail.get("post_count"))

    # ---- 创意作品 work_group / tags ----
    w = create_work(author, title=f"分组作品-{suffix}", work_group="fanfic", tags=["科幻", "#同人"])
    check("创建作品保存分组", w.get("work_group") == "fanfic", w.get("work_group"))
    check("创建作品保存标签并去 #", w.get("tags") == ["科幻", "同人"], w.get("tags"))
    bad_group = client.post("/api/creative-works", headers=author,
                            json={"scene": "literature", "title": f"非法分组-{suffix}", "work_group": "nope"})
    check("非法分组被拒", bad_group.status_code == 422, bad_group.status_code)
    listed_works = client.get(f"/api/creative-works?work_group=fanfic", headers=author).json()
    check("按分组筛选作品", any(row["id"] == w["id"] for row in listed_works), listed_works)

    # ---- 世界当前工作作品 ----
    world = client.post("/api/worlds", headers=author,
                        json={"name": f"验收世界-{suffix}", "product_scene": "game"}).json()
    world_id = world["id"]
    rel = client.post("/api/creative-works", headers=author,
                      json={"scene": "game", "title": f"世界作品-{suffix}", "world_ids": [world_id]}).json()
    cur = client.get(f"/api/creative-works/current/by-world/{world_id}", headers=author).json()
    check("世界当前作品初始为空", cur.get("work_id") in (None, ""), cur)
    set_cur = client.post(f"/api/creative-works/current/by-world/{world_id}", headers=author,
                          json={"work_id": rel["id"]})
    check("设置世界当前作品", set_cur.status_code == 200 and set_cur.json().get("work_id") == rel["id"], set_cur.text)
    cur2 = client.get(f"/api/creative-works/current/by-world/{world_id}", headers=author).json()
    check("读取世界当前作品", cur2.get("work_id") == rel["id"], cur2)
    not_member = client.post(f"/api/creative-works/current/by-world/{world_id}", headers=author,
                             json={"work_id": w["id"]})
    check("拒绝不属于该世界的作品", not_member.status_code == 422, not_member.status_code)
    cleared = client.delete(f"/api/creative-works/current/by-world/{world_id}", headers=author)
    check("清除世界当前作品", cleared.status_code == 200, cleared.status_code)

    # ---- 清理本次验收创建的自定义题材标签，避免污染标签库 ----
    if custom_tag_id:
        cleanup = SessionLocal()
        try:
            cleanup.query(models.GenreTag).filter(models.GenreTag.id == custom_tag_id).delete()
            cleanup.commit()
        finally:
            cleanup.close()

    print(f"\n===== {passed} passed, {failed} failed")
    return 0 if failed == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main_test())
