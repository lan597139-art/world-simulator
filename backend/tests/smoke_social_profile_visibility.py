"""社交资料页与可见性隐私：六部分布局、内部数据不泄露、服务端名单校验、陌生人私信。

覆盖：
- 社交资料接口不下发经验数值 / 升级距离 / 用户画像分析，仅下发等级称号。
- 数量可见与名单可见分离：public / count_only / hidden 三种可见性。
- 粉丝 / 关注 / 好友名单接口在未授权时服务端直接拒绝，直接请求也拿不到名单。
- 动态 / 个人背景 / 等级信息独立可见性。
- 关系状态（未关注 / 已关注 / 已申请 / 已好友 / 对方已申请 / 已拉黑 / 被拉黑）正确反映。
- 陌生人私信：开启 allow_stranger_dm 后可解析对方并发送；关闭时后端拒绝。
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
    username = f"spv-{label}-{suffix}"
    user = models.AppUser(username=username, display_name=f"社交{label}", password_hash=hash_password("password-123"))
    db.add(user)
    db.commit()
    db.refresh(user)
    db.close()
    token = client.post("/api/auth/login", json={"username": username, "password": "password-123"}).json()["token"]
    return user, {"Authorization": f"Bearer {token}"}


def set_privacy(headers: dict, **values) -> None:
    r = client.patch("/api/settings", headers=headers, json={"privacy": values})
    assert r.status_code == 200, r.text


def add_friendship(a: models.AppUser, b: models.AppUser) -> None:
    db = SessionLocal()
    db.add(models.CommunityFriendship(user_a_id=min(a.id, b.id), user_b_id=max(a.id, b.id)))
    db.commit()
    db.close()


def add_follow(follower: models.AppUser, followee: models.AppUser) -> None:
    db = SessionLocal()
    db.add(models.CommunityFollow(follower_id=follower.id, followee_id=followee.id))
    db.commit()
    db.close()


def main_test():
    a, ah = create_user("a")
    b, bh = create_user("b")
    c, ch = create_user("c")
    # A 关注 B，C 关注 A，A 与 B 互为好友，便于构造各种关系。
    add_follow(a, b)
    add_follow(c, a)
    add_friendship(a, b)
    add_friendship(b, c)

    # 1) 社交资料接口结构：不泄露内部数值。
    r = client.get(f"/api/social/users/{b.id}/profile", headers=ah)
    body = r.json()
    check("社交资料接口可读", r.status_code == 200 and body.get("user", {}).get("id") == b.id, r.text[:300])
    check("资料不含经验数值/阈值字段", all(key not in body for key in ("score", "next_threshold", "progress", "total_reads", "total_clicks", "anti_cheat")), list(body.keys()))
    check("资料 stats_hidden 恒为真", body.get("stats", {}).get("stats_hidden") is True, body.get("stats"))
    check("资料 stats 仅含社交数量口径", set(body.get("stats", {}).keys()) == {"posts", "works", "followers", "following", "friends", "stats_hidden"}, body.get("stats"))
    check("等级只下发称号", all(set(level.keys()) == {"key", "level", "label"} for level in body.get("levels", [])), body.get("levels"))
    check("默认可见性均为公开", all(body.get("visibility", {}).get(k) is True for k in ("followers", "following", "friends", "posts", "background", "levels")), body.get("visibility"))

    # 2) 粉丝名单可见性：public -> 名单可读。
    r = client.get(f"/api/community/social/users/{a.id}/followers", headers=bh)
    check("默认粉丝名单服务端可读", r.status_code == 200 and r.json().get("can_view") and any(item["id"] == c.id for item in r.json().get("items", [])), r.text[:300])

    # 3) count_only：数量可见、名单隐藏。
    set_privacy(ah, follower_visibility="count_only")
    r = client.get(f"/api/community/social/users/{a.id}/followers", headers=bh)
    check("count_only 时名单服务端隐藏", r.status_code == 200 and r.json().get("can_view") is False and r.json().get("items") == [], r.text[:300])
    body = client.get(f"/api/social/users/{a.id}/profile", headers=bh).json()
    check("count_only 时数量仍可见", body["stats"]["followers"] is not None and body["visibility"]["followers"] is False, body.get("stats"))

    # 4) hidden：数量也隐藏。
    set_privacy(ah, follower_visibility="hidden")
    body = client.get(f"/api/social/users/{a.id}/profile", headers=bh).json()
    check("hidden 时数量为空", body["stats"]["followers"] is None, body.get("stats"))

    # 5) 关注 / 好友名单独立可见性，直接请求被拒。
    set_privacy(ah, following_visibility="hidden", friend_visibility="count_only")
    r = client.get(f"/api/community/social/users/{a.id}/following", headers=bh)
    check("关注名单 hidden 服务端拒绝", r.status_code == 200 and r.json().get("can_view") is False and r.json().get("items") == [], r.text[:300])
    r = client.get(f"/api/community/social/users/{a.id}/relations", headers=bh)
    rel = r.json()
    check("relations 跟随可见性过滤", rel.get("can_view") and rel["following"] == [] and rel["counts"]["friends"] is not None and rel["friends"] == [], rel.get("counts"))

    # 6) 动态 / 背景 / 等级独立可见性。
    set_privacy(ah, follower_visibility="public", following_visibility="public", friend_visibility="public",
                post_visibility="hidden", background_visibility="hidden", level_visibility="hidden")
    body = client.get(f"/api/social/users/{a.id}/profile", headers=bh).json()
    check("post hidden 时不返回动态", body["visibility"]["posts"] is False and body["stats"]["posts"] is None and body["posts"] == [], body.get("stats"))
    check("background hidden 时清空简介", body["visibility"]["background"] is False and body["user"]["bio"] == "", body.get("user"))
    check("levels hidden 时不返回等级", body["visibility"]["levels"] is False and body["levels"] == [], body.get("levels"))

    # 7) 等级恢复公开后，只返回称号，不含数值。
    set_privacy(ah, post_visibility="public", background_visibility="public", level_visibility="public")
    body = client.get(f"/api/social/users/{a.id}/profile", headers=bh).json()
    check("等级公开时返回称号", body["visibility"]["levels"] is True and len(body["levels"]) > 0, body.get("levels"))

    # 8) 关系状态：A 与 B 好友，C 与 B 好友；B 申请 A（复用好友）已成立；陌生人私信。
    body = client.get(f"/api/social/users/{b.id}/profile", headers=ah).json()
    check("好友状态正确", body["friend_status"] == "friends" and body["following"] is True, body.get("friend_status"))

    # 陌生人私信：A 关闭 allow_stranger_dm 时，C 不能给 A 发私信。
    set_privacy(ah, allow_stranger_dm=False, dm_permission="friends")
    r = client.post(f"/api/social/messages/{a.id}", headers=ch, json={"body": "你好"})
    check("关闭陌生人私信时后端拒绝", r.status_code == 403, r.text[:300])

    # A 开启 allow_stranger_dm 后，C 可通过最小用户卡片解析并发送第一条私信。
    set_privacy(ah, allow_stranger_dm=True, dm_permission="friends")
    r = client.get(f"/api/social/users/{a.id}/peer", headers=ch)
    check("陌生人最小卡片可解析", r.status_code == 200 and r.json().get("id") == a.id and "bio" in r.json(), r.text[:300])
    r = client.post(f"/api/social/messages/{a.id}", headers=ch, json={"body": "第一条私信"})
    check("开启陌生人私信后可发送", r.status_code == 200 and r.json().get("is_mine") is True, r.text[:300])
    # 已有私信后，陌生人不能再发送第二条。
    r = client.post(f"/api/social/messages/{a.id}", headers=ch, json={"body": "第二条私信"})
    check("陌生人第二条私信被拒绝", r.status_code == 403, r.text[:300])

    # 9) 拉黑关系：B 拉黑 C 后，C 无法读取 B 的资料或发私信。
    r = client.post(f"/api/social/users/{c.id}/block", headers=bh, json={})
    check("可拉黑用户", r.status_code == 200, r.text[:300])
    body = client.get(f"/api/social/users/{b.id}/profile", headers=ch).json()
    check("被拉黑方访问资料标记 blocked", body.get("is_blocked") is True, body.get("is_blocked"))
    r = client.post(f"/api/social/messages/{b.id}", headers=ch, json={"body": "还在吗"})
    check("被拉黑后无法私信", r.status_code == 403, r.text[:300])

    print(f"\n===== {passed} passed, {failed} failed =====")
    return 0 if failed == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main_test())
