"""用户等级体系验收：五类等级、指标、进度详情、防作弊、个人中心数据。

等级口径（阈值集中在 user_analytics）：
- 创作等级：作品数 * 10 + 阅读量。
- 关注等级：粉丝数（排除自关注）。
- 活跃等级：参与痕迹加权合计（排除自我互动）。
- 活跃奖励等级：主动行为获得的灵果累计（服务端发放记录）。
- 被动奖励等级：他人打赏 / 赠送的灵果累计（排除自我打赏）。

防作弊：自我点赞 / 收藏 / 评论 / 关注 / 打赏均不计入指标，并在 anti_cheat 中透明回显。
"""

import os
import uuid

os.environ.pop("WS_AUTH_DISABLED", None)

from fastapi.testclient import TestClient

import main
import models
from auth import hash_password
from database import SessionLocal
from user_analytics import user_analytics, user_level_progress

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
    username = f"lv-{label}-{suffix}"
    user = models.AppUser(username=username, display_name=f"等级{label}", password_hash=hash_password("password-123"))
    db.add(user)
    db.commit()
    db.refresh(user)
    db.close()
    response = client.post("/api/auth/login", json={"username": username, "password": "password-123"})
    if response.status_code != 200:
        raise RuntimeError(response.text)
    return user, {"Authorization": f"Bearer {response.json()['token']}"}


def publish(headers, title):
    r = client.post("/api/community/publications", headers=headers, json={
        "title": title, "content": f"{title} 正文", "work_type": "diary_essay",
    })
    if r.status_code != 200:
        raise RuntimeError(r.text)
    return r.json()


def main_test():
    author, a_headers = create_user("author")
    other, o_headers = create_user("other")
    stranger, s_headers = create_user("stranger")

    work1 = publish(a_headers, f"等级作品1-{suffix}")
    work2 = publish(a_headers, f"等级作品2-{suffix}")

    # 阅读量：两篇各 40，创作积分 = 2*10 + 80 = 100 → 萌芽 Lv.2。
    db = SessionLocal()
    db.query(models.CommunityPublication).filter(models.CommunityPublication.id.in_([work1["id"], work2["id"]])).update(
        {"view_count": 40}, synchronize_session=False
    )
    # 粉丝：25 个不同用户关注作者 → 新秀 Lv.2（关注关系按关注者+被关注者唯一）。
    for i in range(25):
        db.add(models.CommunityFollow(follower_id=f"fake-follower-{suffix}-{i}", followee_id=author.id))
    # 自我关注：不应计入粉丝 / 关注指标。
    db.add(models.CommunityFollow(follower_id=author.id, followee_id=author.id))
    # 互动：他人点赞 / 收藏 / 评论各 1；作者自我互动各 1。
    db.add(models.CommunityLike(publication_id=work1["id"], owner_user_id=other.id))
    db.add(models.CommunityLike(publication_id=work1["id"], owner_user_id=author.id))
    db.add(models.CommunityFavorite(publication_id=work1["id"], owner_user_id=other.id))
    db.add(models.CommunityFavorite(publication_id=work1["id"], owner_user_id=author.id))
    db.add(models.CommunityComment(publication_id=work1["id"], owner_user_id=other.id, body="好作品"))
    db.add(models.CommunityComment(publication_id=work1["id"], owner_user_id=author.id, body="自评"))
    # 主动奖励：注册奖励 500 → 热忱 Lv.3（400 ≤ 500 < 1200）。
    db.add(models.SpiritTransaction(
        user_id=author.id, kind="reward", fruit_amount=500, balance_after=500,
        ref_type="reward", note="注册奖励",
    ))
    # 被动奖励：他人赠送 250 → 有缘 Lv.2（100 ≤ 250 < 500）。
    db.add(models.SpiritTransaction(
        user_id=author.id, kind="gift", fruit_amount=250, balance_after=750,
        counterparty_user_id=other.id, ref_type="gift", note="他人赠送",
    ))
    # 自我打赏：不应计入被动奖励。
    db.add(models.SpiritTransaction(
        user_id=author.id, kind="tip", fruit_amount=9999, balance_after=9999,
        counterparty_user_id=author.id, ref_type="tip", note="自我打赏",
    ))
    db.commit()

    analytics = user_analytics(db, author.id)
    db.close()

    # 1) 五类等级与指标。
    check("创作等级计算", analytics["creator_level"]["level"] == 2 and analytics["creator_level"]["score"] == 100, analytics["creator_level"])
    check("关注等级计算", analytics["follower_level"]["level"] == 2 and analytics["followers"] == 25, analytics["follower_level"])
    check("活跃等级计算", analytics["activity_level"]["level"] >= 1, analytics["activity_level"])
    check("活跃奖励等级计算", analytics["activity_reward_level"]["level"] == 3, analytics["activity_reward_level"])
    check("被动奖励等级计算", analytics["passive_reward_level"]["level"] == 2, analytics["passive_reward_level"])
    check("活跃奖励指标", analytics["active_reward_total"] == 500, analytics["active_reward_total"])
    check("被动奖励指标", analytics["passive_reward_total"] == 250, analytics["passive_reward_total"])

    # 2) 防作弊：自我互动被排除，审计计数正确。
    check("自我点赞被排除", analytics["total_likes"] == 1, analytics["total_likes"])
    check("自我收藏被排除", analytics["total_favorites"] == 1, analytics["total_favorites"])
    check("自我评论被排除", analytics["total_comments"] == 1, analytics["total_comments"])
    check("自我关注被排除", analytics["self_follows"] if "self_follows" in analytics else analytics["anti_cheat"]["self_follows"] == 1, analytics["anti_cheat"])
    check("自我打赏被排除", analytics["passive_reward_total"] == 250, analytics["passive_reward_total"])
    check("防作弊审计含自我点赞", analytics["anti_cheat"]["self_likes"] == 1, analytics["anti_cheat"])
    check("防作弊审计含自我收藏", analytics["anti_cheat"]["self_favorites"] == 1, analytics["anti_cheat"])
    check("防作弊审计含自我评论", analytics["anti_cheat"]["self_comments"] == 1, analytics["anti_cheat"])

    # 3) 进度详情函数。
    progress = user_level_progress(SessionLocal(), author.id)
    check("进度详情含五类等级", set(progress["levels"].keys()) == {"creator", "follower", "activity", "activity_reward", "passive_reward"}, list(progress["levels"]))
    check("进度详情含阈值表", all(len(v["tiers"]) == 5 for v in progress["levels"].values()))
    check("进度详情含指标", progress["metrics"]["works"] == 2 and progress["metrics"]["active_reward_total"] == 500)
    check("进度详情含防作弊", progress["anti_cheat"]["self_likes"] == 1)

    # 4) 接口：本人可见完整进度。
    r = client.get(f"/api/social/users/{author.id}/levels", headers=a_headers)
    check("本人获取等级详情", r.status_code == 200 and r.json().get("can_view") is True, r.text[:200])
    check("接口返回五类等级", len(r.json()["levels"]) == 5, list(r.json()["levels"]))

    # 5) 接口：他人（默认公开资料）可见等级。
    r2 = client.get(f"/api/social/users/{author.id}/levels", headers=s_headers)
    check("他人可获取等级详情", r2.status_code == 200 and r2.json().get("can_view") is True, r2.text[:200])

    # 6) 隐私：关闭公开资料且非好友时不可见。
    client.patch("/api/settings", headers=a_headers, json={"privacy": {"public_profile": False}})
    r3 = client.get(f"/api/social/users/{author.id}/levels", headers=s_headers)
    check("非好友且关闭公开时隐藏", r3.json().get("can_view") is False, r3.text[:200])

    print(f"\n===== {passed} passed, {failed} failed")
    return 0 if failed == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main_test())
