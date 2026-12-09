"""内容社区互动与免费体验验收（原灵果收费体验方向修正后）。

方向：阅读他人作品、体验他人 OC 对话均不消耗灵果。社区通过点赞、收藏、
推荐、打赏、分享、评论实现互动；一键四连中的打赏为免费鼓励，不消耗灵果，
用户可在四连之外继续额外付费打赏。

覆盖：
- 默认发布为普通公开，DTO 不再包含任何灵果体验字段与收费端点。
- 未公开作品不下发快照；普通阅读不扣灵果。
- 点赞 / 取消点赞幂等，计数与个人视角标记一致。
- 收藏、评论、打赏（额外付费）与四连免费打赏分别记账。
- 一键四连：点赞 / 收藏 / 推荐 / 打赏一次完成，且不消耗灵果额度，
  收藏与四连状态可在个人收藏 / 四连状态接口查询。
- 作者可调整公开范围，且不接受灵果体验字段。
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
    username = f"ci-{label}-{suffix}"
    user = models.AppUser(username=username, display_name=f"社区{label}", password_hash=hash_password("password-123"))
    db.add(user)
    db.commit()
    db.refresh(user)
    db.close()
    response = client.post("/api/auth/login", json={"username": username, "password": "password-123"})
    if response.status_code != 200:
        raise RuntimeError(response.text)
    return user, {"Authorization": f"Bearer {response.json()['token']}"}


def publish(headers, *, title, content="公开正文内容", **extra):
    payload = {"title": title, "content": content, "work_type": "diary_essay"}
    payload.update(extra)
    r = client.post("/api/community/publications", headers=headers, json=payload)
    if r.status_code != 200:
        raise RuntimeError(r.text)
    return r.json()


def my_cheers(headers) -> list:
    r = client.get("/api/social/me/cheers", headers=headers)
    if r.status_code != 200:
        raise RuntimeError(r.text)
    return r.json()["items"]


def main_test():
    author, ha = create_user("author")
    viewer, hv = create_user("viewer")

    # 触发新账户灵果账户初始化（500 灵果）。
    r = client.get("/api/spirit/summary", headers=hv)
    check("灵果账户初始化", r.status_code == 200 and r.json()["account"]["fruit_balance"] == 500, r.text[:200])

    # 1) 默认发布：普通公开，DTO 不含灵果体验字段。
    pub_free = publish(ha, title=f"免费作品-{suffix}", public_visible=True)
    check("默认普通内容公开", pub_free["public_visible"] is True, pub_free)
    check("DTO 不含灵果体验开关", "experience_enabled" not in pub_free, pub_free)
    check("DTO 不含灵果体验定价", "experience_fruit" not in pub_free, pub_free)

    # 2) 未公开作品：快照不下发。
    pub_hidden = publish(ha, title=f"私密作品-{suffix}", public_visible=False)

    pid_free = pub_free["public_id"]
    pid_hidden = pub_hidden["public_id"]

    r = client.get(f"/api/community/public/{pid_hidden}")
    check("未公开作品快照不下发", r.status_code == 200 and r.json()["content"]["snapshot"] == {}, r.text[:200])

    r = client.get(f"/api/community/public/{pid_free}")
    body = r.json()
    check("普通作品公开详情可读", r.status_code == 200, r.text[:200])
    check("普通内容公开可见", body["content"]["snapshot"].get("kind") == "direct", body["content"])
    check("DTO 不含体验信息块", "experience" not in body, body)

    # 3) 收费体验端点已移除。
    r = client.get(f"/api/community/public/{pid_free}/experience")
    check("灵果体验信息端点不存在", r.status_code in (401, 404, 405), r.status_code)
    r = client.post(f"/api/community/public/{pid_free}/experience", headers=hv, json={"confirm": True})
    check("灵果体验扣费端点不存在", r.status_code in (401, 404, 405), r.status_code)
    r = client.get("/api/experience-center")
    check("独立体验中心路由不存在", r.status_code in (401, 404, 405), r.status_code)

    # 4) 普通阅读不扣灵果。
    r = client.get("/api/spirit/summary", headers=hv)
    check("阅读后灵果余额不变", r.json()["account"]["fruit_balance"] == 500, r.text[:200])

    # 5) 点赞 / 取消点赞，幂等。
    r = client.post(f"/api/community/public/{pid_free}/like", headers=hv)
    check("点赞成功", r.status_code == 200 and r.json()["liked"] is True, r.text[:200])
    check("点赞写入个人互动记录", any(item["kind"] == "like" for item in my_cheers(hv)), my_cheers(hv))
    r = client.get(f"/api/community/public/{pid_free}", headers=hv)
    check("点赞统计与个人标记更新", r.json()["like_count"] == 1 and r.json()["liked_by_me"] is True, r.text[:200])
    r = client.post(f"/api/community/public/{pid_free}/like", headers=hv)
    check("重复点赞幂等", r.status_code == 200, r.text[:200])
    r = client.get(f"/api/community/public/{pid_free}")
    check("重复点赞不重复计数", r.json()["like_count"] == 1, r.text[:200])
    r = client.delete(f"/api/community/public/{pid_free}/like", headers=hv)
    check("取消点赞成功", r.status_code == 200 and r.json()["liked"] is False, r.text[:200])
    r = client.get(f"/api/community/public/{pid_free}")
    check("取消后点赞数归零", r.json()["like_count"] == 0, r.text[:200])
    check("取消点赞同步移除个人记录", not any(item["kind"] == "like" for item in my_cheers(hv)), my_cheers(hv))

    # 5.5) 独立推荐：与一键四连同源，可单独切换并实时反映。
    r = client.post(f"/api/community/public/{pid_free}/recommend", headers=hv)
    check("独立推荐成功", r.status_code == 200 and r.json()["recommended"] is True, r.text[:200])
    r = client.get(f"/api/community/public/{pid_free}", headers=hv)
    check("推荐计数与视角状态更新", r.json()["recommend_count"] == 1 and r.json()["recommended_by_me"] is True, r.text[:200])
    r = client.get(f"/api/community/public/{pid_free}")
    check("未登录视角不暴露个人推荐状态", r.json()["recommended_by_me"] is False, r.text[:200])
    r = client.delete(f"/api/community/public/{pid_free}/recommend", headers=hv)
    check("取消推荐成功", r.status_code == 200 and r.json()["recommended"] is False, r.text[:200])
    r = client.get(f"/api/community/public/{pid_free}", headers=hv)
    check("取消后推荐计数归零", r.json()["recommend_count"] == 0 and r.json()["recommended_by_me"] is False, r.text[:200])

    # 6) 收藏与评论。
    r = client.post(f"/api/community/public/{pid_free}/favorite", headers=hv)
    check("收藏成功", r.status_code == 200 and r.json()["favorited"] is True, r.text[:200])
    r = client.post(f"/api/community/public/{pid_free}/comments", headers=hv, json={"body": "写得好"})
    check("评论成功", r.status_code == 200, r.text[:200])
    r = client.get(f"/api/community/public/{pid_free}")
    check("收藏统计更新", r.json()["favorite_count"] == 1, r.text[:200])
    check("收藏写入个人互动记录", any(item["kind"] == "favorite" for item in my_cheers(hv)), my_cheers(hv))
    r = client.get(f"/api/community/public/{pid_free}/comments")
    check("评论列表可读", r.status_code == 200 and any(c["body"] == "写得好" for c in r.json()), r.text[:200])
    comment_at = next((c["created_at"] for c in r.json() if c["body"] == "写得好"), None)
    check("评论时间带 UTC 时区", bool(comment_at) and comment_at.endswith("+00:00"), comment_at)

    # 7) 一键四连：一次完成，且不消耗灵果。
    balance_before = client.get("/api/spirit/summary", headers=hv).json()["account"]["fruit_balance"]
    r = client.post("/api/social/cheers/quad", headers=hv, json={"target_type": "work", "target_id": pid_free})
    check("一键四连成功", r.status_code == 200 and r.json()["actions"].get("like") and r.json()["actions"].get("favorite"), r.text[:300])
    check("四连含推荐", r.json()["actions"].get("recommend") is True, r.text[:300])
    check("四连含免费打赏", r.json()["actions"].get("tip") is True, r.text[:300])
    balance_after = client.get("/api/spirit/summary", headers=hv).json()["account"]["fruit_balance"]
    check("一键四连不消耗灵果", balance_after == balance_before, f"{balance_before}->{balance_after}")

    # 6.5) 好友私信时间序列化带 UTC 时区，前端可正确换算本地时间。
    db = SessionLocal()
    a_id, b_id = sorted((author.id, viewer.id))
    db.add(models.CommunityFriendship(user_a_id=a_id, user_b_id=b_id))
    db.commit()
    db.close()
    r = client.post(f"/api/social/messages/{author.id}", headers=hv, json={"body": "时间校验消息"})
    check("发送私信成功", r.status_code == 200, r.text[:200])
    r = client.get(f"/api/social/messages/{author.id}", headers=hv)
    dm = next((m for m in r.json() if m["body"] == "时间校验消息"), None)
    check("私信时间带 UTC 时区", bool(dm and dm["created_at"]) and dm["created_at"].endswith("+00:00"), dm)

    r = client.get("/api/social/cheers/status", headers=hv, params={"target_type": "work", "target_id": pid_free})
    actions = r.json()["actions"]
    check("四连状态四个动作均为真", all(actions.get(k) is True for k in ("like", "favorite", "recommend", "tip")), actions)

    r = client.get("/api/social/favorites", headers=hv)
    check("四连收藏写入个人收藏", any(item and item.get("target_id") == pid_free for item in r.json()["items"]), r.text[:300])
    kinds = {item["kind"] for item in my_cheers(hv)}
    check("个人互动记录含推荐与免费打赏", {"recommend", "tip"} <= kinds, kinds)

    # 8) 四连之外额外付费打赏，与免费四连分别记账。
    r = client.post("/api/spirit/gift", headers=hv, json={
        "to_user_id": author.id, "amount": 30, "kind": "tip",
        "ref_type": "publication", "ref_id": pid_free, "note": "额外打赏作品",
    })
    check("额外打赏成功", r.status_code == 200, r.text[:200])
    r = client.get("/api/spirit/summary", headers=hv)
    check("额外打赏扣减灵果", r.json()["account"]["fruit_balance"] == balance_after - 30, r.text[:200])
    check("额外打赏流水为 tip", any(t["kind"] == "tip" for t in r.json()["transactions"]), r.text[:300])

    # 9) 作者仅可调整公开范围，且不接受灵果体验字段。
    r = client.patch(f"/api/community/publications/{pub_free['id']}", headers=ha, json={
        "public_visible": False, "experience_enabled": True, "experience_fruit": 10,
    })
    check("作者可调整公开范围", r.status_code == 200 and r.json()["public_visible"] is False, r.text[:200])
    check("作者调整忽略灵果体验字段", "experience_enabled" not in r.json() and "experience_fruit" not in r.json(), r.text[:200])
    r = client.get(f"/api/community/public/{pid_free}")
    check("关闭公开后快照不下发", r.json()["content"]["snapshot"] == {} and r.json()["public_visible"] is False, r.text[:200])

    # 10) 作品流 work_type=all 必须等价于不限类型，且排序可真实改变顺序。
    client.post(f"/api/community/public/{pid_free}/like", headers=hv)
    feed_all = client.get("/api/community/public", params={"work_type": "all", "limit": 100})
    check("work_type=all 返回公开作品", feed_all.status_code == 200 and any(
        row["public_id"] == pid_free for row in feed_all.json()
    ), feed_all.text[:200])
    feed_default = client.get("/api/community/public", params={"limit": 100})
    check("work_type=all 与默认流条数一致", len(feed_all.json()) == len(feed_default.json()),
          f"{len(feed_all.json())} vs {len(feed_default.json())}")
    by_updated = client.get("/api/community/public", params={"work_type": "all", "limit": 5, "sort": "updated"}).json()
    by_like = client.get("/api/community/public", params={"work_type": "all", "limit": 5, "sort": "like"}).json()
    check("排序接口返回非空", len(by_updated) > 0 and len(by_like) > 0, f"{len(by_updated)}/{len(by_like)}")
    check("点赞排序按降序返回", all(
        by_like[i]["like_count"] >= by_like[i + 1]["like_count"] for i in range(len(by_like) - 1)
    ), [row["like_count"] for row in by_like])
    by_view = client.get("/api/community/public", params={"work_type": "all", "limit": 5, "sort": "view"}).json()
    check("浏览排序按降序返回", all(
        by_view[i]["view_count"] >= by_view[i + 1]["view_count"] for i in range(len(by_view) - 1)
    ), [row["view_count"] for row in by_view])

    print(f"\n===== {passed} passed, {failed} failed =====")
    return failed == 0


if __name__ == "__main__":
    ok = main_test()
    raise SystemExit(0 if ok else 1)
