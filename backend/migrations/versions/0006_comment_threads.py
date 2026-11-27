"""Add single-level discussions, explicit agent sessions, and durable reply requests."""

import sqlalchemy as sa
from alembic import op

revision = "0006"
down_revision = "0005"


def upgrade():
    # SQLite accepts nullable REFERENCES columns without rebuilding the comments table.
    op.execute("ALTER TABLE comments ADD COLUMN thread_id VARCHAR REFERENCES comments(id)")
    op.add_column("comments", sa.Column("resolved_at", sa.String()))
    op.execute("ALTER TABLE comments ADD COLUMN resolved_by_id VARCHAR REFERENCES users(id)")
    op.execute("ALTER TABLE comments ADD COLUMN assigned_agent_id VARCHAR REFERENCES users(id)")
    op.add_column("comments", sa.Column("deleted_at", sa.String()))
    op.add_column("comments", sa.Column("edited_at", sa.String()))
    op.execute("UPDATE comments SET edited_at = updated_at WHERE version > 1")
    op.create_index(
        "comment_thread_order", "comments", ["item_id", "thread_id", "created_at", "id"]
    )
    op.create_table(
        "agent_sessions",
        sa.Column("user_id", sa.String(), sa.ForeignKey("users.id"), primary_key=True),
        sa.Column("provider", sa.String(), nullable=False),
        sa.Column("session_id", sa.String(), nullable=False),
        sa.Column("working_directory", sa.String(), nullable=False),
        sa.Column("last_seen_at", sa.Float()),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.UniqueConstraint("provider", "session_id"),
        sa.CheckConstraint("provider IN ('claude','codex')"),
    )
    op.create_table(
        "agent_work",
        sa.Column("id", sa.String(), primary_key=True),
        sa.Column(
            "thread_id",
            sa.String(),
            sa.ForeignKey("comments.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("trigger_comment_id", sa.String(), sa.ForeignKey("comments.id"), nullable=False),
        sa.Column("agent_id", sa.String(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("provider", sa.String(), nullable=False),
        sa.Column("session_id", sa.String(), nullable=False),
        sa.Column("session_version", sa.Integer(), nullable=False),
        sa.Column("status", sa.String(), nullable=False),
        sa.Column("claim_id", sa.String()),
        sa.Column("claimed_at", sa.Float()),
        sa.Column("reply_id", sa.String(), sa.ForeignKey("comments.id")),
        sa.Column("error", sa.Text()),
        sa.Column("created_at", sa.String(), nullable=False),
        sa.Column("updated_at", sa.String(), nullable=False),
        sa.CheckConstraint(
            "status IN ('queued','delivering','sent','answered','cancelled','failed')"
        ),
    )
    op.create_index("agent_work_queue", "agent_work", ["agent_id", "status", "created_at"])


def downgrade():
    raise RuntimeError("Restore a backup to downgrade without discarding discussion history.")
