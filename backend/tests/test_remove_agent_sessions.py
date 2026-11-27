from pathlib import Path

from alembic import command
from alembic.config import Config

from app import models as m
from app.config import Settings
from app.db import make_engine, migrate, transaction


def test_remove_native_connections_preserves_threads_and_agent_users(tmp_path):
    engine = make_engine(Settings(data_dir=tmp_path))
    base = Path(__file__).resolve().parents[1]
    config = Config(str(base / "alembic.ini"))
    config.set_main_option("script_location", str(base / "migrations"))
    with engine.connect() as c:
        c.exec_driver_sql("PRAGMA foreign_keys=OFF")
        c.exec_driver_sql("BEGIN IMMEDIATE")
        config.attributes["connection"] = c
        command.upgrade(config, "0006")
        c.commit()
        c.exec_driver_sql("PRAGMA foreign_keys=ON")
    with transaction(engine, True) as c:
        c.exec_driver_sql(
            "INSERT INTO users VALUES ('u','legacy-admin','Admin','human',1,1,'unused','2026-11-01','2026-11-01',1)"
        )
        c.exec_driver_sql(
            "INSERT INTO users VALUES ('a','legacy-agent','Agent','agent',0,1,'unused','2026-11-01','2026-11-01',1)"
        )
        c.exec_driver_sql(
            "INSERT INTO projects VALUES ('p','OLD','Existing project','',2,'u',1,'2026-11-01','2026-11-01',1)"
        )
        c.exec_driver_sql(
            "INSERT INTO items VALUES ('i','p',1,'Existing work','','task','open','high',NULL,'u',NULL,2048,'2026-11-01','2026-11-01',3)"
        )
        c.exec_driver_sql(
            "INSERT INTO comments (id,project_id,item_id,author_id,last_editor_id,body,created_at,updated_at,version,resolved_at,resolved_by_id,assigned_agent_id) "
            "VALUES ('root','p','i','u','u','Keep this question','2026-11-01','2026-11-02',4,'2026-11-02','u','a')"
        )
        c.exec_driver_sql(
            "INSERT INTO comments (id,project_id,item_id,author_id,last_editor_id,body,created_at,updated_at,version,thread_id,edited_at) "
            "VALUES ('reply','p','i','a','a','Keep this agent answer','2026-11-02','2026-11-03',2,'root','2026-11-03')"
        )
        c.exec_driver_sql(
            "INSERT INTO agent_sessions VALUES ('a','claude','old-session','/workspace',NULL,1)"
        )
        c.exec_driver_sql(
            "INSERT INTO agent_work (id,thread_id,trigger_comment_id,agent_id,provider,session_id,session_version,status,created_at,updated_at) "
            "VALUES ('job','root','root','a','claude','old-session',1,'queued','2026-11-02','2026-11-02')"
        )
        fields = ",".join('"' + col.name + '"' for col in m.comments.columns)
        before = c.exec_driver_sql(f"SELECT {fields} FROM comments ORDER BY id").all()
        users = c.exec_driver_sql("SELECT * FROM users ORDER BY id").all()
    migrate(engine)
    with transaction(engine) as c:
        assert c.exec_driver_sql(f"SELECT {fields} FROM comments ORDER BY id").all() == before
        assert c.exec_driver_sql("SELECT * FROM users ORDER BY id").all() == users
        assert (
            c.exec_driver_sql(
                "SELECT name FROM sqlite_master WHERE name IN ('agent_work','agent_sessions')"
            ).all()
            == []
        )
        assert "assigned_agent_id" not in [
            row[1] for row in c.exec_driver_sql("PRAGMA table_info(comments)")
        ]
        assert c.exec_driver_sql("PRAGMA foreign_key_check").all() == []
        assert c.exec_driver_sql("PRAGMA integrity_check").scalar_one() == "ok"
    engine.dispose()
