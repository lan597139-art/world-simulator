"""个人中心与隐私：关注 / 好友 / 收藏布局、公开字段、列表权限、本人全量数据。

覆盖：
- 关系布局接口返回关注 / 被关注 / 好友及计数。
- 列表权限：列表条目仅保留对当前查看者可见的用户（本人、好友、或对方公开资料）。
- 目标关系布局对非好友且关闭公开资料的用户隐藏。
- 本人始终可见全量数据，不受隐私开关限制。
- 公开字段只暴露 id / 用户名 / 昵称 / 头像 / 简介等公开口径。
- 收藏接口只返回本人收藏，不泄漏他人数据。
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


def create_user(label: str, *, public: bool = True) -> tuple[models.AppUser, dict]:
    db = SessionLocal()
    username = f"pc-{label}-{suffix}"
    user = models.AppUser(username=username, display_name=f"个人{label}", password_hash=hash_password("password-123"))
    db.add(user)
    db.commit()
    db.refresh(user)
    db.close()
    headers = {"Authorization": f"Bearer {client.post('/api/auth/login', json={'username': username, 'password': 'password-123'}).json()['token']}"}
    # 显式设置公开资料开关，避免依赖默认值被其他用例改动。
    client.patch("/api/settings", headers=headers, json={"privacy": {"public_profile": public}})
    return user, headers


def add_friendship(a: models.AppUser, b: models.AppUser) -> None:
    db = SessionLocal()
    db.add(models.CommunityFriendship(user_a_id=min(a.id, b.id), user_b_id=max(a.id, b.id)))
    db.commit()
    db.close()


def main_test():
    author, a_headers = create_user("author")
    friend, f_headers = create_user("friend")
    stranger, s_headers = create_user("stranger")
    hidden, _ = create_user("hidden", public=False)
    visible, _ = create_user("visible", public=True)
    add_friendship(author, friend)
    add_friendship(friend, hidden)

    # 关系数据：author 关注 visible；hidden 与 visible 关注 author。
    db = SessionLocal()
    db.add(models.CommunityFollow(follower_id=author.id, followee_id=visible.id))
    db.add(models.CommunityFollow(follower_id=hidden.id, followee_id=author.id))
    db.add(models.CommunityFollow(follower_id=visible.id, followee_id=author.id))
    db.commit()
    db.close()

    # 1) 本人全量关系数据。
    me = client.get("/api/community/social/me/relations", headers=a_headers).json()
    check("本人关系布局可见", me.get("can_view") is True)
    check("本人关注数正确", me["counts"]["following"] == 1, me["counts"])
    check("本人粉丝数正确", me["counts"]["followers"] == 2, me["counts"])
    check("本人好友数正确", me["counts"]["friends"] == 1, me["counts"])
    check("本人全量包含隐藏用户", {u["id"] for u in me["followers"]} == {hidden.id, visible.id}, [u["id"] for u in me["followers"]])

    # 2) 他人（非好友、对方公开）可见关系布局，但列表按条目隐私过滤。
    r_stranger = client.get(f"/api/community/social/users/{author.id}/relations", headers=s_headers)
    check("公开用户关系对陌生人可见", r_stranger.status_code == 200 and r_stranger.json().get("can_view") is True, r_stranger.text[:200])
    stranger_followers = {u["id"] for u in r_stranger.json()["followers"]}
    check("陌生人看不到隐藏用户", hidden.id not in stranger_followers, list(stranger_followers))
    check("陌生人能看到公开用户", visible.id in stranger_followers, list(stranger_followers))

    # 3) 好友同样受列表条目隐私约束（好友关系是对作者的，非对隐藏用户的）。
    r_friend = client.get(f"/api/community/social/users/{author.id}/relations", headers=f_headers).json()
    check("好友关系布局可见", r_friend.get("can_view") is True)
    # 好友因与隐藏用户互为好友，可以看到该条目（列表权限按条目隐私 + 好友关系判定）。
    check("好友因好友关系可见隐藏用户", hidden.id in {u["id"] for u in r_friend["followers"]}, r_friend["followers"])

    # 4) 目标关闭公开资料且非好友时，关系布局隐藏。
    r_hidden = client.get(f"/api/community/social/users/{hidden.id}/relations", headers=s_headers).json()
    check("非好友且隐藏时不可见", r_hidden.get("can_view") is False, r_hidden)
    # 好友可看到隐藏用户的关系布局。
    r_hidden_friend = client.get(f"/api/community/social/users/{hidden.id}/relations", headers=f_headers).json()
    check("好友可看隐藏用户关系", r_hidden_friend.get("can_view") is True, r_hidden_friend)

    # 5) 公开字段：卡片不含私域字段。
    card = r_stranger.json()["followers"][0]
    allowed = {"id", "username", "display_name", "avatar", "bio", "is_owner", "is_following",
               "is_friend", "friend_request", "follower_count", "following_count",
               "creator_level", "follower_level"}
    check("关系卡片只含公开字段", set(card.keys()) <= allowed, set(card.keys()) - allowed)

    # 6) 收藏接口只返回本人数据。
    work = client.post("/api/community/publications", headers=a_headers, json={
        "title": f"收藏测试-{suffix}", "content": "正文", "work_type": "diary_essay",
    })
    work_id = work.json()["id"]
    added = client.post("/api/social/favorites", headers=a_headers, json={
        "target_type": "work", "target_id": work_id,
    })
    check("本人可添加收藏", added.status_code == 200, added.text[:200])
    author_fav = client.get("/api/social/favorites", headers=a_headers).json()
    stranger_fav = client.get("/api/social/favorites", headers=s_headers).json()
    check("收藏接口本人有记录", author_fav.get("total") == 1, author_fav)
    check("收藏接口不泄漏他人", stranger_fav.get("total") == 0, stranger_fav)

    print(f"\n===== {passed} passed, {failed} failed")
    return 0 if failed == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main_test())
