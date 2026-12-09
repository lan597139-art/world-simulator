"""世界库「自然语言 → AI 智能填表」验收（当前页面字段结构驱动）。

方向：AI 是现有编辑系统的**填表助手**，不是独立的全局知识提取系统。
前端把**当前编辑页面**已有的字段结构（字段名、说明、类型、下拉选项、多选
标签范围）随请求发给后端，AI 只针对这些字段给出取值；前端再把结果直接写入
该页面的现有表单，最终仍由页面原有保存逻辑入库。

后端只做「理解 → 取值」，**不写库**；无 AI Key 或 AI 调用失败时，回退到基于
当前页面选项的关键词匹配（仅作为降级，不做语义推断）。

覆盖：
- 字段目录接口返回各页面 / 子表单的字段元数据，供前端过滤当前页面字段结构。
- 提取接口按当前页面字段结构返回取值，字段结构之外的键归入 unmatched。
- 选项 / 多选标签只保留字段结构中给出的取值，数值字段做类型规整。
- 提取接口只读：调用前后各实体表数量不变，不产生任何写入。
- 过短描述、缺少字段结构均 422。
- AI 路径（打桩客户端）：按字段结构规范化取值，未知键归入 unmatched。
"""

import json
import os
import uuid

os.environ.setdefault("WS_AUTH_DISABLED", "1")

from fastapi.testclient import TestClient

import main
import models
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


def create_world(name: str, **extra):
    payload = {"name": name, "description": "提取范围验收", "type": "fiction"}
    payload.update(extra)
    r = client.post("/api/worlds", json=payload)
    assert r.status_code == 200, r.text
    return r.json()["id"]


def catalog_fields(page: str, form: str | None = None) -> list[dict]:
    """从字段目录取当前页面（及可选子表单）的字段结构。"""
    r = client.get("/api/world-library/extract-catalog")
    assert r.status_code == 200, r.text
    fields = r.json().get("fields") or []
    if form is None:
        return [f for f in fields if f.get("page") == page]
    return [f for f in fields if f.get("page") == page and f.get("form") == form]


def field_specs(fields: list[dict]) -> list[dict]:
    """把目录字段转成前端发给后端的字段结构（与前端 `toFieldSpecs` 一致）。"""
    return [
        {
            "key": f["key"],
            "label": f.get("label_zh") or f.get("label_en") or f.get("formKey"),
            "type": f.get("type"),
            "multi": bool(f.get("multi")),
            "options": [
                {"id": opt["id"], "label": opt.get("name_zh") or opt.get("name_en") or opt["id"]}
                for opt in (f.get("options") or [])
            ],
        }
        for f in fields
    ]


def extract(text: str, fields: list[dict], world_id: str | None = None):
    payload: dict = {"text": text, "fields": fields}
    if world_id:
        payload["world_id"] = world_id
    return client.post("/api/world-library/extract", json=payload)


def count(model, world_id: str) -> int:
    db = SessionLocal()
    try:
        return db.query(model).filter(model.world_id == world_id).count()
    finally:
        db.close()


def main_test():
    world_id = create_world(f"提取验收-{suffix}")

    # --- 字段目录：覆盖各编辑页面 / 子表单 ---
    cat = client.get("/api/world-library/extract-catalog")
    check("字段目录返回 200", cat.status_code == 200, cat.text)
    fields = cat.json().get("fields") or []
    check("字段目录字段数量充足", len(fields) > 300, f"len={len(fields)}")
    pages = {f.get("page") for f in fields}
    check(
        "字段目录覆盖四个编辑页面",
        {"world-building", "world-background", "world-structure", "character-building"} <= pages,
        pages,
    )
    check(
        "字段目录字段结构完整",
        all({"key", "label_zh", "label_en", "multi", "options"} <= set(f) for f in fields),
    )

    # --- 当前页面字段结构提取：只返回所提供字段的取值 ---
    page_fields = field_specs(catalog_fields("world-background", "background"))
    check("世界背景页面有字段结构", len(page_fields) > 0, len(page_fields))
    r = extract("这个世界是一片被灵气笼罩的大陆，岁月悠长，万物生机勃勃。", page_fields, world_id)
    body = r.json()
    check("提取返回 200", r.status_code == 200, r.text)
    check(
        "返回结构含 engine / summary / values / unmatched / warning",
        {"engine", "summary", "values", "unmatched", "warning"} <= set(body),
        body,
    )
    keys = {f["key"] for f in page_fields}
    check("取值键只来自当前页面字段结构", set(body.get("values", {})) <= keys, body.get("values"))
    check("unmatched 不含当前页面字段", not (set(body.get("unmatched", {})) & keys), body.get("unmatched"))

    # --- 选项 / 多选标签：只保留字段结构中的取值 ---
    opt_fields = field_specs(catalog_fields("character-building", "basic"))
    with_options = [f for f in opt_fields if f["options"]]
    check("人物基础档案含选项字段", len(with_options) > 0, len(with_options))
    sample = with_options[0]
    r = extract("这个人物身份明确，描述完整，足以完成一次提取。", [sample], world_id)
    opt_result = r.json().get("values", {}).get(sample["key"])
    check("选项字段提取返回 200", r.status_code == 200, r.text)
    allowed = {opt["id"] for opt in sample["options"]}
    check(
        "选项字段取值在可选范围内",
        opt_result in allowed or opt_result is None,
        opt_result,
    )

    # --- 直接校验类型规整逻辑（不依赖 AI） ---
    import world_extract

    typed_fields = [
        {"key": "k.select", "label": "单选", "type": "select", "multi": False,
         "options": [{"id": "a", "label": "甲"}, {"id": "b", "label": "乙"}]},
        {"key": "k.tags", "label": "多选", "type": "tags", "multi": True,
         "options": [{"id": "x", "label": "X"}, {"id": "y", "label": "Y"}]},
        {"key": "k.number", "label": "数值", "type": "number", "multi": False, "options": []},
        {"key": "k.text", "label": "文本", "type": "text", "multi": False, "options": []},
    ]
    values, unmatched = world_extract._normalize_values(
        {
            "k.select": "a",
            "k.tags": ["x", "bad"],
            "k.number": "7",
            "k.text": "内容",
            "k.unknown": "多余",
        },
        typed_fields,
    )
    check("单选选项保留合法取值", values.get("k.select") == "a", values)
    check("多选标签剔除非法取值", values.get("k.tags") == ["x"], values)
    check("数值字段规整为数字", values.get("k.number") == 7, values)
    check("文本字段保留字符串", values.get("k.text") == "内容", values)
    check("字段结构之外的键归入 unmatched", unmatched.get("k.unknown") == "多余", unmatched)

    values2, unmatched2 = world_extract._normalize_values({"k.select": "非法"}, typed_fields)
    check("非法单选取值被丢弃", "k.select" not in values2, values2)

    # --- 提取接口只读：调用前后各实体表数量不变 ---
    before = {
        model.__name__: count(model, world_id)
        for model in (models.Character, models.Location, models.Event, models.Organization)
    }
    for page, form in (
        ("world-background", "background"),
        ("world-structure", "location"),
        ("world-structure", "organization"),
        ("character-building", "basic"),
    ):
        extract("这是一段足够长度的测试描述文本，用于验证提取接口只读不写库。", field_specs(catalog_fields(page, form)), world_id)
    after = {
        model.__name__: count(model, world_id)
        for model in (models.Character, models.Location, models.Event, models.Organization)
    }
    check("提取接口不写入任何实体表", before == after, f"before={before} after={after}")

    # --- AI 路径（打桩客户端）：按字段结构规范化取值 ---
    class _FakeMessage:
        content = json.dumps(
            {
                "summary": "AI 填表结果",
                "values": {
                    "k.select": "b",
                    "k.tags": ["x", "y", "非法"],
                    "k.number": "3.5",
                    "k.text": "AI 文本",
                    "k.unknown": "多余",
                },
                "unmatched": {},
            },
            ensure_ascii=False,
        )

    class _FakeChoice:
        message = _FakeMessage()

    class _FakeCompletions:
        def create(self, **kwargs):
            return type("R", (), {"choices": [_FakeChoice()]})()

    class _FakeChat:
        completions = _FakeCompletions()

    class _FakeClient:
        chat = _FakeChat()

        def with_options(self, **_kwargs):
            # 提取调用会用 with_options(max_retries=0) 关闭 SDK 自动重试。
            return self

    original_client = world_extract.get_client
    original_status = world_extract.ai_config_status
    world_extract.get_client = lambda: _FakeClient()
    world_extract.ai_config_status = lambda: {"configured": True, "message": ""}
    try:
        r = extract("描述这个页面所需的全部信息，足够完成一次智能填表。", typed_fields, world_id)
        body = r.json()
        check("AI 路径返回 200", r.status_code == 200, r.text)
        check("AI 路径引擎标识为 ai", body["engine"] == "ai", body["engine"])
        check("AI 路径按字段结构保留取值", body["values"].get("k.select") == "b", body["values"])
        check("AI 路径多选标签剔除非法取值", body["values"].get("k.tags") == ["x", "y"], body["values"])
        check("AI 路径数值字段规整", body["values"].get("k.number") == 3.5, body["values"])
        check("AI 路径未知键归入 unmatched", body["unmatched"].get("k.unknown") == "多余", body["unmatched"])
        check("AI 成功时 warning 为空", body.get("warning") == "", body.get("warning"))
    finally:
        world_extract.get_client = original_client
        world_extract.ai_config_status = original_status

    # --- AI 失败时降级但带回原因（例如账户余额不足） ---
    original_client = world_extract.get_client
    original_status = world_extract.ai_config_status
    world_extract.ai_config_status = lambda: {"configured": True, "message": ""}

    def _fail_client():
        raise Exception("Error code: 402 - Sorry, your account balance is insufficient")

    world_extract.get_client = _fail_client
    try:
        r = extract("描述这个页面所需的全部信息，足够完成一次智能填表。", typed_fields, world_id)
        body = r.json()
        check("AI 失败时接口仍返回 200", r.status_code == 200, r.text)
        check("AI 失败时降级为 heuristic", body["engine"] == "heuristic", body["engine"])
        check("AI 失败时 warning 说明余额不足", "额度" in body.get("warning", ""), body.get("warning"))
    finally:
        world_extract.get_client = original_client
        world_extract.ai_config_status = original_status

    # --- 参数校验 ---
    r = extract("太短", field_specs(catalog_fields("world-background", "background")))
    check("过短描述被拒绝", r.status_code == 422, r.status_code)
    r = extract("这是一段足够长度的测试描述文本，但没有任何字段结构。", [])
    check("缺少字段结构被拒绝", r.status_code == 422, r.status_code)

    print(f"===== {passed} passed, {failed} failed =====")
    return failed


if __name__ == "__main__":
    raise SystemExit(1 if main_test() else 0)
