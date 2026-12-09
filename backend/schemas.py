from datetime import datetime
from typing import Optional

from pydantic import BaseModel


class WorldBase(BaseModel):
    name: str
    description: str = ""
    type: str = "custom"
    background: str = ""
    map_image_url: Optional[str] = ""
    world_scale: Optional[str] = "city"
    status: Optional[str] = "draft"
    time_status: Optional[str] = "paused"
    settings: Optional[dict] = None
    product_scene: Optional[str] = None
    # 平行世界关系（M072）
    parent_world_id: Optional[str] = None
    relation_type: Optional[str] = "main"
    # 多级继承（M076）：继承范围 JSON；root_world_id / level 由服务端计算。
    inherit_scope: Optional[dict] = None


class WorldCreate(WorldBase):
    # 探索题材标签（M067）：引用 genre_tags.id，可为空。
    genre_tag_ids: Optional[list] = []
    # 平行世界关系（M072）：可指定父世界与关系类型。
    parent_world_id: Optional[str] = None
    relation_type: Optional[str] = "main"
    # 多级继承（M076）：子世界继承范围，缺省为默认全量继承。
    inherit_scope: Optional[dict] = None


class WorldUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    type: Optional[str] = None
    background: Optional[str] = None
    map_image_url: Optional[str] = None
    world_scale: Optional[str] = None
    status: Optional[str] = None
    time_status: Optional[str] = None
    settings: Optional[dict] = None
    product_scene: Optional[str] = None
    genre_tag_ids: Optional[list] = None
    parent_world_id: Optional[str] = None
    relation_type: Optional[str] = "main"
    # 多级继承（M076）：可更新子世界继承范围。
    inherit_scope: Optional[dict] = None


class WorldResponse(WorldBase):
    id: str
    createdAt: str
    updatedAt: str
    is_product_workspace: Optional[bool] = False
    is_official: Optional[bool] = False
    access_role: Optional[str] = "owner"
    official_key: Optional[str] = None
    archived_at: Optional[datetime] = None
    deleted_at: Optional[datetime] = None
    # 探索题材标签（M067）：存 genre_tags.id；名称由前端从标签库解析。
    genre_tag_ids: Optional[list] = []
    # 平行世界关系（M072）
    parent_world_id: Optional[str] = None
    relation_type: Optional[str] = "main"
    # 多级继承（M076）：根世界、层级与继承范围。
    root_world_id: Optional[str] = None
    level: Optional[int] = 0

    class Config:
        from_attributes = True
