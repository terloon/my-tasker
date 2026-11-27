"""Remove native agent connections while preserving item discussions."""

from alembic import op

revision = "0007"
down_revision = "0006"


def upgrade():
    op.drop_table("agent_work")
    op.drop_table("agent_sessions")
    op.execute("ALTER TABLE comments DROP COLUMN assigned_agent_id")


def downgrade():
    raise RuntimeError("Restore a backup to recover removed native session links.")
