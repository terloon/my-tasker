from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from conftest import create, item
from sqlalchemy import insert, select, update
from sqlalchemy.exc import IntegrityError

from app import models as m
from app.config import Settings
from app.db import make_engine, migrate, transaction
from app.errors import DomainError
from app.service import Service


def test_upgrade_converts_only_blocked_preserves_references_and_records_history(tmp_path):
    engine = make_engine(Settings(data_dir=tmp_path))
    base = Path(__file__).resolve().parents[1]
    config = Config(str(base / "alembic.ini"))
    config.set_main_option("script_location", str(base / "migrations"))
    with engine.connect() as c:
        c.exec_driver_sql("PRAGMA foreign_keys=OFF")
        c.exec_driver_sql("BEGIN IMMEDIATE")
        config.attributes["connection"] = c
        command.upgrade(config, "0007")
        c.commit()
        c.exec_driver_sql("PRAGMA foreign_keys=ON")
    with transaction(engine, True) as c:

        def add(table, **values):
            for key in ("created_at", "updated_at"):
                if key in table.c:
                    values.setdefault(key, "2026-11-01T00:00:00+00:00")
            c.execute(insert(table).values(**values))

        add(
            m.users,
            id="u",
            username="admin",
            display_name="Admin",
            kind="human",
            is_admin=True,
            password_hash="unused",
        )
        add(m.projects, id="p", key="OLD", name="Existing", creator_id="u")
        add(m.sprints, id="s", project_id="p", name="Planned", position=1024, number=1)
        for number, state in enumerate(("blocked", "in_progress"), 1):
            add(
                m.items,
                id=f"i{number}",
                project_id="p",
                number=number,
                title=state,
                type="task",
                state=state,
                reporter_id="u",
                sprint_id="s",
                rank=number * 1024,
                version=4,
            )
        add(
            m.links,
            id="dependency",
            project_id="p",
            source_id="i1",
            target_id="i2",
            kind="blocked_by",
            creator_id="u",
        )
        add(m.labels, id="label", project_id="p", name="Keep", normalized_name="keep")
        add(m.item_labels, project_id="p", item_id="i1", label_id="label")
        add(
            m.comments,
            id="root",
            project_id="p",
            item_id="i1",
            author_id="u",
            last_editor_id="u",
            body="Keep discussion",
            resolved_at="2026-11-02",
            resolved_by_id="u",
        )
        add(
            m.comments,
            id="reply",
            project_id="p",
            item_id="i1",
            author_id="u",
            last_editor_id="u",
            body="Keep reply",
            thread_id="root",
        )
        add(
            m.attachments,
            id="file",
            project_id="p",
            item_id="i1",
            uploader_id="u",
            filename="notes.txt",
            storage_key="keep-file",
            mime_type="text/plain",
            size=4,
            checksum="keep-checksum",
            preview_kind="text",
            storage_state="ready",
        )
        add(
            m.saved_item_filters,
            id="filter",
            user_id="u",
            name="Old criteria",
            normalized_name="old criteria",
            view="list",
            query={
                "state": ["blocked", "open"],
                "exclude_state": ["blocked"],
                "ready_to_resume": True,
            },
        )
        add(
            m.idempotency,
            user_id="u",
            key="old-request",
            request_hash="keep-hash",
            response={"access": [], "value": {"state": "blocked", "id": "i1"}},
            expires_at=9999999999,
        )
        retained = (
            m.users,
            m.projects,
            m.sprints,
            m.links,
            m.labels,
            m.item_labels,
            m.comments,
            m.attachments,
        )
        before = {table.name: c.execute(select(table)).all() for table in retained}
        items = {row["id"]: dict(row) for row in c.execute(select(m.items)).mappings()}
        indexes = c.exec_driver_sql("PRAGMA index_list(items)").all()
    migrate(engine)
    with transaction(engine) as c:
        for table in retained:
            assert c.execute(select(table)).all() == before[table.name]
        converted = dict(c.execute(select(m.items).where(m.items.c.id == "i1")).mappings().one())
        assert converted["state"] == "open" and converted["version"] == 5
        assert converted["updated_at"] != items["i1"]["updated_at"]
        for key in set(converted) - {"state", "version", "updated_at"}:
            assert converted[key] == items["i1"][key]
        assert (
            dict(c.execute(select(m.items).where(m.items.c.id == "i2")).mappings().one())
            == items["i2"]
        )
        events = c.execute(select(m.activity)).mappings().all()
        assert len(events) == 1
        assert events[0]["changes"]["state"] == {"from": "blocked", "to": "open"}
        assert (
            events[0]["actor_kind"] == "system" and events[0]["cause"] == "blocked_status_removed"
        )
        assert c.execute(select(m.saved_item_filters.c.query)).scalar_one() == {
            "state": ["open"],
            "exclude_state": ["open"],
        }
        assert c.exec_driver_sql("PRAGMA index_list(items)").all() == indexes
        assert not c.exec_driver_sql("PRAGMA foreign_key_check").all()
        assert c.exec_driver_sql("PRAGMA integrity_check").scalar_one() == "ok"
        envelope = c.execute(select(m.idempotency.c.response)).scalar_one()
        assert envelope["retired_workflow"] is True
        assert envelope["value"] == {"state": "blocked", "id": "i1"}
        with pytest.raises(DomainError) as error:
            Service(c, {"id": "u"}, Settings(data_dir=tmp_path)).cached_response(envelope)
        assert error.value.code == "workflow_changed"
    with pytest.raises(IntegrityError), transaction(engine, True) as c:
        c.execute(update(m.items).where(m.items.c.id == "i1").values(state="blocked"))
    migrate(engine)
    with transaction(engine) as c:
        assert len(c.execute(select(m.activity)).all()) == 1
    engine.dispose()


def test_board_and_state_contract_have_no_blocked_lane(client, project):
    sprint = create(client, f"/projects/{project['id']}/sprints", {"name": "Five lanes"})
    for state in m.STATES:
        item(client, project, state, state=state, sprint_id=sprint["id"])
    board = client.get(f"/api/v1/sprints/{sprint['id']}/board").json()
    assert set(board["columns"]) == {"open", "open_question", "in_progress", "done", "cancelled"}
    assert all(column["total"] == 1 for column in board["columns"].values())
    assert set(board["sprint"]["counts"]) == set(m.STATES)
