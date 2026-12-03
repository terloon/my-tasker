"""Retire Blocked, preserving dependencies and recording each conversion to Open."""

import json
from datetime import UTC, datetime
from uuid import uuid4

import sqlalchemy as sa
from alembic import op

revision = "0008"
down_revision = "0007"

OLD_STATES = "CHECK (state IN ('open','open_question','in_progress','blocked','done','cancelled'))"
NEW_STATES = "CHECK (state IN ('open','open_question','in_progress','done','cancelled'))"


def upgrade():
    connection = op.get_bind()
    if connection.exec_driver_sql("PRAGMA foreign_keys").scalar_one():
        raise RuntimeError("The items table rebuild requires the migration connection.")
    create_items = connection.exec_driver_sql(
        "SELECT sql FROM sqlite_schema WHERE type='table' AND name='items'"
    ).scalar_one()
    prefix = next(
        (
            value
            for value in ("CREATE TABLE items (", 'CREATE TABLE "items" (')
            if create_items.startswith(value)
        ),
        None,
    )
    if prefix is None or OLD_STATES not in create_items:
        raise RuntimeError("The items table does not match the schema expected for this upgrade.")
    indexes = (
        connection.exec_driver_sql(
            "SELECT sql FROM sqlite_schema WHERE type='index' AND tbl_name='items' AND sql IS NOT NULL"
        )
        .scalars()
        .all()
    )
    changed_at = datetime.now(UTC).isoformat()
    operation_id = str(uuid4())
    for item in (
        connection.exec_driver_sql("SELECT id,project_id FROM items WHERE state='blocked'")
        .mappings()
        .all()
    ):
        connection.execute(
            sa.text(
                "INSERT INTO activity_events "
                "(id,project_id,item_id,actor_id,actor_name,actor_kind,interface,resource,action,"
                "entity_id,changes,operation_id,cause,initiated_by,created_at) "
                "VALUES (:id,:project_id,:item_id,NULL,'System','system','system','item',"
                "'state_changed_automatically',:item_id,:changes,:operation_id,"
                "'blocked_status_removed',NULL,:created_at)"
            ),
            {
                "id": str(uuid4()),
                "project_id": item["project_id"],
                "item_id": item["id"],
                "changes": json.dumps(
                    {
                        "state": {"from": "blocked", "to": "open"},
                        "reason": "Blocked status removed; dependency links retained.",
                    }
                ),
                "operation_id": operation_id,
                "created_at": changed_at,
            },
        )
    connection.execute(
        sa.text(
            "UPDATE items SET state='open',version=version+1,updated_at=:changed_at WHERE state='blocked'"
        ),
        {"changed_at": changed_at},
    )
    op.execute(
        create_items.replace(prefix, "CREATE TABLE items_without_blocked (", 1).replace(
            OLD_STATES, NEW_STATES, 1
        )
    )
    op.execute("INSERT INTO items_without_blocked SELECT * FROM items")
    op.drop_table("items")
    op.rename_table("items_without_blocked", "items")
    for index in indexes:
        op.execute(index)

    # Preserve saved criteria through the same state mapping as the items.
    for row in (
        connection.exec_driver_sql("SELECT id,query FROM saved_item_filters").mappings().all()
    ):
        query = json.loads(row["query"])
        original = json.dumps(query, sort_keys=True)
        for key in ("state", "exclude_state"):
            if key in query:
                query[key] = list(
                    dict.fromkeys("open" if state == "blocked" else state for state in query[key])
                )
        query.pop("ready_to_resume", None)
        if json.dumps(query, sort_keys=True) != original:
            connection.execute(
                sa.text("UPDATE saved_item_filters SET query=:query WHERE id=:id"),
                {"id": row["id"], "query": json.dumps(query)},
            )

    # Keep request keys so retries cannot repeat a completed mutation, but do not
    # replay results containing a state that is no longer part of the contract.
    def contains_retired_state(value):
        if isinstance(value, dict):
            return value.get("state") == "blocked" or any(
                contains_retired_state(child) for child in value.values()
            )
        return isinstance(value, list) and any(contains_retired_state(child) for child in value)

    for row in (
        connection.exec_driver_sql("SELECT user_id,key,response FROM idempotency_records")
        .mappings()
        .all()
    ):
        envelope = json.loads(row["response"])
        if isinstance(envelope, dict) and contains_retired_state(envelope.get("value")):
            envelope["retired_workflow"] = True
            connection.execute(
                sa.text(
                    "UPDATE idempotency_records SET response=:response WHERE user_id=:user_id AND key=:key"
                ),
                {"user_id": row["user_id"], "key": row["key"], "response": json.dumps(envelope)},
            )


def downgrade():
    raise RuntimeError("Restore a backup to recover the original Blocked states.")
