"""私信权限与陌生人首次私信验收。

方向：私信不再是「仅好友」，而是按对方的私信权限放行：
- friends（默认）：仅好友；
- followers：好友与粉丝；
- everyone：任何人。
另支持「陌生人首次私信」开关：开启后陌生用户可发送第一条，之后需先成为好友。
拉黑始终优先拦截。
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
    username = f"dm-{label}-{suffix}"
    user = models.AppUser(username=username, display_name=f"私信{label}", password_hash=hash_password("password-123"))
    db.add(user)
    db.commit()
    db.refresh(user)
    db.close()
    response = client.post("/api/auth/login", json={"username": username, "password": "password-123"})
    if response.status_code != 200:
        raise RuntimeError(response.text)
    return user, {"Authorization": f"Bearer {response.json()['token']}"}


def set_privacy(headers: dict, **privacy) -> None:
    response = client.patch("/api/settings", headers=headers, json={"privacy": privacy})
    if response.status_code != 200:
        raise RuntimeError(response.text)


def send(headers: dict, target_id: str, body: str = "你好"):
    return client.post(f"/api/social/messages/{target_id}", headers=headers, json={"body": body})


def main_test():
    owner, ho = create_user("owner")
    stranger, hs = create_user("stranger")
    stranger2, hs2 = create_user("stranger2")
    friend, hf = create_user("friend")

    # 数据库层面建立好友关系（私信准入的好友分支）；关系表按 id 排序存储。
    db = SessionLocal()
    db.add(models.CommunityFriendship(
        user_a_id=min(owner.id, friend.id), user_b_id=max(owner.id, friend.id)
    ))
    db.commit()
    db.close()

    # 1) 默认 friends：陌生人不可私信，好友可私信。
    check("默认陌生人不可私信", send(hs, owner.id).status_code == 403)
    check("好友始终可私信", send(hf, owner.id).status_code == 200)

    # 2) everyone：陌生人可私信。
    set_privacy(ho, dm_permission="everyone")
    check("everyone 陌生人可私信", send(hs, owner.id).status_code == 200)

    # 3) followers：非粉丝不可，关注后可。
    set_privacy(ho, dm_permission="followers")
    check("followers 非粉丝不可私信", send(hs, owner.id).status_code == 403)
    followed = client.post(f"/api/community/social/users/{owner.id}/follow", headers=hs)
    check("关注成功", followed.status_code == 200, followed.text)
    check("followers 粉丝可私信", send(hs, owner.id).status_code == 200)
    client.delete(f"/api/community/social/users/{owner.id}/follow", headers=hs)

    # 4) 陌生人首次私信：开启后首条可发，第二条被拒（使用全新用户，避免历史消息干扰）。
    set_privacy(ho, dm_permission="friends", allow_stranger_dm=True)
    check("陌生人首条可私信", send(hs2, owner.id).status_code == 200)
    check("陌生人第二条被拒", send(hs2, owner.id).status_code == 403)

    # 5) 拉黑优先于一切。
    client.post(f"/api/social/users/{owner.id}/block", headers=hs)
    set_privacy(ho, dm_permission="everyone", allow_stranger_dm=False)
    check("拉黑后不可私信", send(hs, owner.id).status_code == 403)
    client.delete(f"/api/social/users/{owner.id}/block", headers=hs)

    # 6) 主页回读私信权限。
    profile = client.get(f"/api/social/users/{owner.id}/profile", headers=hs).json()
    check("主页回读 dm_permission", profile.get("dm_permission") == "everyone", profile)
    check("主页回读 allow_stranger_dm", profile.get("allow_stranger_dm") is False, profile)

    # 7) 非法私信权限被拒。
    bad = client.patch("/api/settings", headers=ho, json={"privacy": {"dm_permission": "who-knows"}})
    check("非法 dm_permission 被拒", bad.status_code == 422, bad.status_code)

    print(f"\n===== {passed} passed, {failed} failed")
    return 0 if failed == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main_test())
