from datetime import datetime
import os
from typing import List, Optional

from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from sqlalchemy.orm import Session

import models
import schemas
from ai_engine import reset_request_ai_config, set_request_ai_config
from database import IS_SQLITE, SessionLocal, engine, get_db
from access import world_readable, world_role
from migrations.runner import run_migrations

# 领域路由
from nodes import router as nodes_router, seed_world
from users import router as users_router, ensure_local_user
from event_choices import router as event_choices_router
from story_threads import router as story_threads_router
from story_tree import router as story_tree_router
from axis_objects import router as axis_objects_router, seed_official_axis_objects
from personas import router as personas_router
from yunbao import ensure_yunbao_workspace, router as yunbao_router, ensure_yunbao
from event_sandbox import router as event_sandbox_router
from diary import router as diary_router
from journal import router as journal_router
from ai_grants import router as ai_grants_router
from community import router as community_router, _resolve_genre_tag_ids
from community_social import router as community_social_router
from creative_works import router as creative_works_router
from spirit_economy import router as spirit_economy_router, ensure_spirit_catalog, ensure_reward_rules, assert_world_creation_allowed, consume_for_creation, refund_for_creation
from comic_works import router as comic_works_router
from social_core import router as social_core_router
from i18n_errors import localized_http_exception_handler
from starlette.exceptions import HTTPException as StarletteHTTPException
from products import router as products_router
from settings import router as settings_router
from ai_usage import record_ai_usage
from information_sources import router as information_sources_router
from auth import auth_disabled, current_user, router as auth_router, auth_middleware
from geography import router as geography_router
from orgs import router as orgs_router
from events import router as event_router
from event_links import router as event_links_router
from relationships import router as relationship_router
from rules import router as rules_router
from worldtime import router as worldtime_router
from society import router as society_router
from resources import router as resources_router
from histories import router as histories_router
from relationship_types import router as relationship_types_router
from event_causality import router as event_causality_router
from timeline import router as timeline_router
from characters import router as character_router
from world_character_references import router as world_character_references_router
from simulation import router as simulation_router
from multipath import router as multipath_router
from assistant import router as assistant_router
from writing import router as writing_router
from writing_volumes import router as writing_volumes_router
from writing_foreshadows import router as writing_foreshadows_router
from writing_compliance import router as writing_compliance_router
from world_extract import router as world_extract_router
from archive import router as archive_router
from trash import router as trash_router
from snapshots import router as snapshots_router
from biography import router as biography_router
from official import ensure_official_world, router as official_router
from official_storyline import ensure_official_storyline
from story_tree_seed import seed_official_tree
from supplement_demo import seed_supplement_demo
from storyline import router as storyline_router
from chat import router as chat_router
from creator_assets import router as creator_assets_router
from storage import upload_root, backend_name
from platform_tools import router as platform_tools_router
from moderation import router as moderation_router
from observability import router as observability_router
from sanctions import router as sanctions_router
from backups import router as backups_router
from portability import router as portability_router
from collaboration import router as collaboration_router
from world_creation import router as world_creation_router
from world_reset import router as world_reset_router
from world_progress import router as world_progress_router
from genre_catalog import ensure_genre_catalog
from world_inheritance import (
    compute_root_level,
    refresh_hierarchy,
    router as world_inheritance_router,
)

# SQLite 保留增量迁移；PostgreSQL 新库直接由模型建表（迁移是历史增量，
# 在 PG 上重放会与当前模型冲突），种子数据由启动时的 seed 逻辑补齐。
models.Base.metadata.create_all(bind=engine)
if IS_SQLITE:
    run_migrations()

app = FastAPI(title="世界模拟器 API", version="1.1.0")
if backend_name() == "db":
    # 受限环境（如无持久盘、无对象存储）把文件二进制存 PostgreSQL，按 key 读出。
    from fastapi import Response

    from database import SessionLocal
    from models import MediaBlob

    @app.get("/uploads/creator_assets/{path:path}")
    def _media_blob(path: str):
        key = path.split("/", 1)[0]
        with SessionLocal() as session:
            blob = session.get(MediaBlob, key)
        if blob is None:
            return Response(status_code=404)
        return Response(content=blob.data, media_type=blob.content_type or "application/octet-stream")

else:
    app.mount("/uploads", StaticFiles(directory=str(upload_root())), name="uploads")

_default_origins = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "https://world-simulator-elht.vercel.app",
]
_env_origins = [item.strip() for item in os.getenv("WS_CORS_ORIGINS", "").split(",") if item.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=list(dict.fromkeys(_default_origins + _env_origins)),
    # Vercel 预览域名每天变化，允许本项目所有预览部署。
    allow_origin_regex=os.getenv("WS_CORS_ORIGIN_REGEX", r"https://world-simulator-.*\.vercel\.app"),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.middleware("http")
async def ai_access_context(request, call_next):
    """访客可通过请求头携带自己的 AI Key；不落库、不写日志。"""
    token = set_request_ai_config(
        request.headers.get("x-ai-api-key", ""),
        request.headers.get("x-ai-base-url", ""),
        request.headers.get("x-ai-model", ""),
    )
    try:
        response = await call_next(request)
        user_id = getattr(request.state, "user_id", None)
        if user_id and not auth_disabled():
            record_ai_usage(
                user_id,
                request.url.path,
                bool(request.headers.get("x-ai-api-key")),
                response.status_code,
                request.headers.get("x-ai-model", ""),
                request.method,
            )
        return response
    finally:
        reset_request_ai_config(token)


app.middleware("http")(auth_middleware)


for router in (
    world_inheritance_router,
    character_router,
    world_character_references_router,
    relationship_router,
    event_router,
    event_links_router,
    simulation_router,
    users_router,
    event_choices_router,
    story_threads_router,
    story_tree_router,
    axis_objects_router,
    personas_router,
    yunbao_router,
    event_sandbox_router,
    diary_router,
    journal_router,
    ai_grants_router,
    community_router,
    products_router,
    information_sources_router,
    auth_router,
    writing_router,
    writing_volumes_router,
    writing_foreshadows_router,
    writing_compliance_router,
    world_extract_router,
    nodes_router,
    geography_router,
    orgs_router,
    rules_router,
    worldtime_router,
    society_router,
    resources_router,
    histories_router,
    relationship_types_router,
    event_causality_router,
    timeline_router,
    archive_router,
    trash_router,
    snapshots_router,
    biography_router,
    official_router,
    multipath_router,
    assistant_router,
    storyline_router,
    chat_router,
    creator_assets_router,
    settings_router,
    community_social_router,
    creative_works_router,
    spirit_economy_router,
    comic_works_router,
    social_core_router,
    world_creation_router,
    world_reset_router,
    world_progress_router,
):
    app.include_router(router)
app.include_router(platform_tools_router)
app.include_router(moderation_router)
app.include_router(portability_router)
app.include_router(collaboration_router)
app.include_router(observability_router)
app.include_router(sanctions_router)
app.include_router(backups_router)

# 官方演示世界：首次启动自动内置；已存在则仅锁定，不覆盖用户当前数据。
try:
    with SessionLocal() as db:
        ensure_genre_catalog(db)
        ensure_official_world(db)
        ensure_spirit_catalog(db)
        ensure_reward_rules(db)
        ensure_official_storyline(db)
        seed_official_tree(db)
        seed_official_axis_objects(db)
        seed_supplement_demo(db)
except Exception as exc:  # 数据缺失不应阻止后端启动
    print(f"官方演示世界初始化跳过: {exc}")

# 云宝：全局单一人格；旧人格数据原样保留。
try:
    with SessionLocal() as db:
        ensure_local_user(db)
        ensure_yunbao(db)
        ensure_yunbao_workspace(db)
except Exception as exc:
    print(f"云宝初始化跳过: {exc}")


@app.get("/api/health")
def health_check():
    return {"status": "ok", "version": "1.1.0"}


def _current_user_id(request: Request) -> str:
    return str(getattr(request.state, "user_id", None) or "local")


def _owned(world: models.World, request: Request, db: Session | None = None):
    # 读取口径与 access.world_readable 一致：官方演示世界与云宝工作台对所有人可读，
    # 其余世界仅归属者/协作者可读（写操作由后续角色检查单独约束）。
    if not world_readable(world, _current_user_id(request), db):
        raise HTTPException(status_code=404, detail="World not found")


def _resolve_world_relation(db: Session, user_id: str, parent_world_id, relation_type, self_id: str = None) -> tuple:
    """校验并归一化平行世界关系，返回 (parent_world_id, relation_type)。

    - main 主世界：不设父世界。
    - 其余关系必须指定一个自己拥有（或官方）的、未归档未删除的父世界。
    - 阻止自引用与父链成环。
    """
    relation_type = (relation_type or "main").strip() or "main"
    if relation_type not in models.WORLD_RELATION_TYPES:
        raise HTTPException(
            status_code=422,
            detail="relation_type 只能是 main/alternate/fanfic/derivative",
        )
    if relation_type == "main":
        if parent_world_id:
            raise HTTPException(status_code=422, detail="主世界不能指定父世界，请选择平行/同人/衍生关系")
        return None, "main"
    if not parent_world_id:
        raise HTTPException(status_code=422, detail="非主世界必须指定 parent_world_id")
    if self_id and parent_world_id == self_id:
        raise HTTPException(status_code=422, detail="不能把世界自身设为父世界")
    parent = db.query(models.World).filter(models.World.id == parent_world_id).first()
    if not parent or parent.deleted_at is not None or parent.archived_at is not None:
        raise HTTPException(status_code=422, detail="父世界不存在或已归档/删除")
    if parent.owner_id != user_id and not parent.is_official:
        raise HTTPException(status_code=422, detail="父世界必须是自己拥有或官方世界")
    # 环检测：沿父链向上，不能回到自身。
    seen = set()
    cur = parent
    while cur is not None:
        if cur.id in seen:
            break
        seen.add(cur.id)
        if self_id and cur.id == self_id:
            raise HTTPException(status_code=422, detail="世界父子关系不能形成环")
        cur = db.query(models.World).filter(models.World.id == cur.parent_world_id).first() if cur.parent_world_id else None
    return parent_world_id, relation_type


@app.get("/api/worlds", response_model=List[schemas.WorldResponse])
def get_worlds(request: Request, product_scene: Optional[str] = None,
               include_workspace: bool = False, db: Session = Depends(get_db)):
    query = db.query(models.World).filter(
        models.World.deleted_at.is_(None), models.World.archived_at.is_(None)
    )
    if not include_workspace:
        query = query.filter(models.World.is_product_workspace.is_(False))
    user_id = _current_user_id(request)
    collaborator_worlds = db.query(models.WorldCollaborator.world_id).filter(
        models.WorldCollaborator.user_id == user_id,
        models.WorldCollaborator.status == "accepted",
    )
    query = query.filter(
        (models.World.owner_id == user_id)
        | (models.World.is_official.is_(True))
        | (models.World.id.in_(collaborator_worlds))
    )
    if product_scene:
        query = query.filter(
            (models.World.product_scene == product_scene) | (models.World.is_official.is_(True))
        )
    worlds = query.order_by(models.World.updatedAt.desc()).all()
    for world in worlds:
        world.access_role = world_role(world, user_id, db)
    return worlds


@app.get("/api/worlds/{world_id}", response_model=schemas.WorldResponse)
def get_world(world_id: str, request: Request, db: Session = Depends(get_db)):
    world = db.query(models.World).filter(models.World.id == world_id).first()
    if not world or world.deleted_at is not None:
        raise HTTPException(status_code=404, detail="World not found")
    _owned(world, request, db)
    world.access_role = world_role(world, _current_user_id(request), db)
    return world


@app.post("/api/worlds", response_model=schemas.WorldResponse)
def create_world(world: schemas.WorldCreate, request: Request, db: Session = Depends(get_db)):
    product_scene = world.product_scene or "game"
    if product_scene not in {"game", "literature", "companion", "diary", "yunbao"}:
        raise HTTPException(status_code=422, detail="product_scene 只能是 game/literature/companion/diary/yunbao")
    if product_scene in {"companion", "diary"}:
        raise HTTPException(status_code=403, detail="AI 伴侣/日记与传记不开放世界管理，不能创建普通世界")
    user = current_user(request, db)
    parent_world_id, relation_type = _resolve_world_relation(
        db, _current_user_id(request), world.parent_world_id, world.relation_type
    )
    # 资源限制：世界数量上限先于灵植消耗校验，普通用户超限直接拒绝。
    assert_world_creation_allowed(db, user)
    charge = consume_for_creation(
        db, user, action="world_create", plant_key="world_seed",
        idempotency_key=request.headers.get("idempotency-key") or request.headers.get("x-idempotency-key"),
    )
    now = datetime.utcnow().isoformat()
    db_world = models.World(
        name=world.name,
        description=world.description,
        type=world.type,
        background=world.background,
        createdAt=now,
        updatedAt=now,
        world_scale=world.world_scale or "city",
        status="draft",
        time_status="paused",
        settings={},
        owner_id=_current_user_id(request),
        product_scene=product_scene,
        genre_tag_ids=_resolve_genre_tag_ids(db, world.genre_tag_ids),
        parent_world_id=parent_world_id,
        relation_type=relation_type,
        inherit_scope=world.inherit_scope,
    )
    db.add(db_world)
    db.flush()
    # 多级继承（M076）：计算根世界与层级，子世界自动贯通父链。
    db_world.root_world_id, db_world.level = compute_root_level(db, db_world.id)
    charged = db.query(models.SpiritTransaction).filter(models.SpiritTransaction.id == charge["transaction_id"]).first()
    if charged:
        charged.ref_id = db_world.id
    seed_world(db, db_world.id)
    db.commit()
    db.refresh(db_world)
    return db_world


@app.put("/api/worlds/{world_id}")
@app.patch("/api/worlds/{world_id}")
def update_world(world_id: str, world: schemas.WorldUpdate, request: Request, db: Session = Depends(get_db)):
    db_world = db.query(models.World).filter(models.World.id == world_id).first()
    if not db_world:
        raise HTTPException(status_code=404, detail="World not found")
    _owned(db_world, request, db)
    if world_role(db_world, _current_user_id(request), db) != "owner":
        raise HTTPException(status_code=403, detail="只有世界创建者可以修改世界本体")

    changes = world.model_dump(exclude_unset=True)
    new_scene = changes.get("product_scene")
    if new_scene and new_scene not in {"game", "literature", "companion", "diary"}:
        raise HTTPException(status_code=422, detail="product_scene 只能是 game/literature/companion/diary/yunbao")
    if new_scene in {"companion", "diary"} and not db_world.is_product_workspace:
        raise HTTPException(status_code=403, detail="AI 伴侣/日记与传记不开放世界管理，不能把普通世界改为该产品")
    if db_world.is_product_workspace and new_scene and new_scene != db_world.product_scene:
        raise HTTPException(status_code=403, detail="产品自动工作空间不能切换产品归属")
    if "genre_tag_ids" in changes:
        changes["genre_tag_ids"] = _resolve_genre_tag_ids(db, changes["genre_tag_ids"])
    if "relation_type" in changes or "parent_world_id" in changes:
        changes["parent_world_id"], changes["relation_type"] = _resolve_world_relation(
            db,
            _current_user_id(request),
            changes.get("parent_world_id", db_world.parent_world_id),
            changes.get("relation_type", db_world.relation_type),
            world_id,
        )
    for key, value in changes.items():
        setattr(db_world, key, value)

    # 多级继承（M076）：父链或继承范围变化后，重算自身与所有后代的层级。
    if "relation_type" in changes or "parent_world_id" in changes or "inherit_scope" in changes:
        refresh_hierarchy(db, world_id)

    db_world.updatedAt = datetime.utcnow().isoformat()
    db.commit()
    return {"status": "ok"}


@app.delete("/api/worlds/{world_id}")
def delete_world(world_id: str, request: Request, db: Session = Depends(get_db)):
    db_world = db.query(models.World).filter(models.World.id == world_id).first()
    if not db_world or db_world.deleted_at is not None:
        raise HTTPException(status_code=404, detail="World not found")
    _owned(db_world, request, db)
    if world_role(db_world, _current_user_id(request), db) != "owner":
        raise HTTPException(status_code=403, detail="只有世界创建者可以删除世界")
    if db_world.is_official:
        raise HTTPException(status_code=409, detail="官方演示世界已锁定，不能删除；可使用“重置演示世界”。")
    # 删除世界返还建界灵植，恢复创建机会；从回收站恢复时会重新消耗。
    refund_for_creation(
        db, current_user(request, db), action="world_create",
        plant_key="world_seed", ref_id=db_world.id,
    )
    from trash_service import trash_world

    entry = trash_world(db, db_world, refunded=True)
    return {"status": "ok", "trashed": True, "trash_id": entry.id}
