#!/usr/bin/env bash
# 全量后端验收：逐个套件运行，跑完所有套件后汇总；有失败则以非零码退出。
# 兼容部分既有套件的历史失败，避免一个失败套件中断后续套件的执行。
set -uo pipefail
cd "$(dirname "$0")/.."
PY="${PYTHON:-../venv/bin/python}"
export PYTHONPATH=.
# 既有业务回归在单用户本地模式下运行；认证行为由 smoke_auth 单独覆盖。
export WS_AUTH_DISABLED=1
# 回归套件不写 AI 用量，避免测试调用污染真实账单。
export WS_BILLING_USAGE_LOG=0
# 少量套件走真实 HTTP，需要临时会话；结束时清理。
export WS_TEST_TOKEN="$("$PY" tests/make_test_session.py)"
cleanup() { "$PY" tests/clear_test_session.py >/dev/null 2>&1 || true; }
trap cleanup EXIT
SUITES=(smoke_flow smoke_auth smoke_writing smoke_world_extract smoke_character_runtime smoke_ai_access smoke_product smoke_product_spaces smoke_workspace smoke_storyline smoke_creative_works smoke_world_character_references smoke_work_chapters smoke_spirit_economy smoke_spirit_world_cap smoke_comic_works smoke_social_core smoke_community_interactions smoke_community_world_link smoke_community_tags smoke_dm_permission smoke_user_levels smoke_personal_center_privacy smoke_demo_closure smoke_quad_history smoke_event_choices smoke_story_threads smoke_self_avatar smoke_diary smoke_biography_citations smoke_official_storyline smoke_official_visibility smoke_governance smoke_backups smoke_world_package smoke_world_progress smoke_world_relation smoke_chat smoke_multipath smoke_yunbao smoke_persona_instances smoke_assistant smoke_phase_n1_m1 smoke_phase_n1_m3_m6 smoke_settings_community smoke_social_profile_visibility smoke_social_hashtags smoke_platform_tools smoke_collaboration smoke_portability smoke_billing smoke_foster_explore smoke_supplement)
total=0
failed_suites=""
missing_suites=""
for suite in "${SUITES[@]}"; do
  if [ ! -f "tests/${suite}.py" ]; then
    missing_suites="$missing_suites $suite"
    printf '%-30s MISSING (skipped)\n' "$suite"
    continue
  fi
  log="$("$PY" "tests/${suite}.py" 2>&1)"
  code=$?
  line="$(printf '%s' "$log" | tail -1)"
  count="$(printf '%s' "$line" | sed -n 's/.*===== \([0-9]*\) passed.*/\1/p')"
  total=$((total + ${count:-0}))
  printf '%-30s %s\n' "$suite" "$line"
  if [ "$code" != "0" ]; then
    failed_suites="$failed_suites $suite"
  fi
done
printf 'TOTAL %s passed across %s suites\n' "$total" "${#SUITES[@]}"
if [ -n "$missing_suites" ]; then
  echo "== 缺失套件（run_all 中引用但文件不存在）:$missing_suites =="
fi
if [ -n "$failed_suites" ]; then
  echo "== 失败套件:$failed_suites =="
  exit 1
fi
echo "== 迁移副本演练 =="
"$PY" migrations/rehearse.py | tail -3
