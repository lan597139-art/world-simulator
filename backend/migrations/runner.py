"""迁移器：create_all 之后执行，按版本号登记，全部步骤幂等。"""

import importlib
import logging
import re

from sqlalchemy import inspect, text

from database import engine
from .util import utcnow

logger = logging.getLogger("migrations")

MODULES = [
    "m001_world_foundation",
    "m002_geography",
    "m003_organization",
    "m004_relationship_history",
    "m005_rules_time",
    "m006_society_resource",
    "m007_event_entities",
    "m008_relationship_events",
    "m009_relationship_type_fixes",
    "m010_event_time_columns",
    "m011_writing_workspace",
    "m012_character_runtime",
    "m013_simulation_presets",
    "m014_archive_trash_snapshots",
    "m015_multipath",
    "m016_storyline",
    "m017_chat",
    "m018_chat_impact",
    "m019_story_chapters",
    "m020_event_participants",
    "m021_users_scene",
    "m022_event_choices",
    "m023_story_threads",
    "m024_self_avatar",
    "m025_diary",
    "m026_biography_citations",
    "m027_auth",
    "m028_event_choice_order",
    "m029_story_tree_nodes",
    "m030_axis_objects",
    "m031_personal_personas",
    "m032_event_sandbox_scenarios",
    "m033_product_spaces",
    "m034_product_workspace_unique",
    "m035_yunbao_profile",
    "m036_phase_n1_m1_ownership",
    "m037_persona_instances",
    "m038_phase_n1_m3_journal",
    "m039_phase_n1_m4_grants",
    "m040_phase_n1_m5_community",
    "m041_phase_n1_m6_compat",
    "m042_yunbao_seed_character",
    "m043_settings_center",
    "m044_community_social",
    "m045_commercial_center",
    "m046_writing_volumes",
    "m047_writing_foreshadows",
    "m048_writing_sensitive_words",
    "m049_auth_multiuser",
    "m050_avatar_url",
    "m051_trash_owner",
    "m052_creative_works",
    "m053_spirit_economy",
    "m054_comic_works",
    "m055_social_core",
    "m056_spirit_rewards",
    "m057_invite_tiers",
    "m058_spirit_currency_rework",
    "m059_community_experience",
    "m060_user_analytics",
    "m061_world_creation_nav",
    "m062_spirit_plant_expiry",
    "m063_drop_paid_experience",
    "m064_community_publication_world",
    "m065_community_publication_tags",
    "m066_work_chapters",
    "m067_genre_tag_catalog",
    "m068_creative_work_group_tags",
    "m069_world_current_work",
    "m070_community_hashtags",
    "m071_work_scope_links",
    "m072_world_parallel_relation",
    "m075_work_structure_scope",
    "m076_world_multi_level_inheritance",
    "m077_entity_inheritance_markers",
    "m078_work_group_world_level",
    "m079_world_node_reference_markers",
    "m080_drop_work_reference_links",
    "m081_world_character_references",
    "m082_story_pages",
    "m083_world_background_seed_cleanup",
    "m084_character_lifeline",
]


_CREATE_TABLE_RE = re.compile(
    r"^\s*CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+([A-Za-z_][A-Za-z0-9_]*)",
    re.IGNORECASE,
)


class _SkippedResult:
    rowcount = 0

    def fetchone(self):
        return None

    def fetchall(self):
        return []

    def scalar(self):
        return None

    def __iter__(self):
        return iter(())


class _TableAwareConnection:
    """create_all 已建表后，跳过迁移里的 CREATE TABLE。

    SQLite 专用类型（DATETIME、BOOLEAN DEFAULT 0）在 PostgreSQL 下会直接报错，
    而这些表结构已由 ORM 模型创建，因此按表名跳过即可。
    """

    def __init__(self, conn):
        self._conn = conn
        self._tables = set(inspect(conn).get_table_names())

    def execute(self, statement, params=None):
        match = _CREATE_TABLE_RE.match(str(statement))
        if match and match.group(1) in self._tables:
            return _SkippedResult()
        if params is None:
            return self._conn.execute(statement)
        return self._conn.execute(statement, params)

    def __getattr__(self, name):
        return getattr(self._conn, name)


def run_migrations() -> None:
    with engine.begin() as conn:
        conn.execute(
            text(
                f"""CREATE TABLE IF NOT EXISTS schema_migrations (
                       version TEXT PRIMARY KEY,
                       applied_at {"TIMESTAMP" if conn.dialect.name == "postgresql" else "DATETIME"},
                       note TEXT DEFAULT ''
                   )"""
            )
        )
        applied = {row[0] for row in conn.execute(text("SELECT version FROM schema_migrations"))}
        wrapped = _TableAwareConnection(conn)
        for name in MODULES:
            module = importlib.import_module(f"migrations.{name}")
            version = getattr(module, "VERSION", name)
            if version in applied:
                continue
            logger.info("applying migration %s", version)
            module.apply(wrapped)
            conn.execute(
                text(
                    "INSERT INTO schema_migrations (version, applied_at, note) "
                    "VALUES (:v, :now, :n)"
                ),
                {"v": version, "n": name, "now": utcnow()},
            )
    logger.info("migrations up to date")
