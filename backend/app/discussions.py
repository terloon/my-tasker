"""Single-level item discussions with independent resolution status."""

from sqlalchemy import insert

from . import models as m
from .errors import require
from .service import Service, check_version, now, page, public_user, uid


class DiscussionService(Service):
    def comment_out(self, comment):
        return {
            **comment,
            "body": "" if comment["deleted_at"] else comment["body"],
            "author": public_user(self.row(m.users, comment["author_id"])),
            "last_editor": public_user(self.row(m.users, comment["last_editor_id"])),
        }

    def discussion_root(self, item_id, comment_id, action="view"):
        item = self.item(item_id)
        self.access(item["project_id"], "comment", action)
        comment = self.row(m.comments, comment_id)
        require(comment["item_id"] == item_id, 404, "not_found", "Comment unavailable.")
        root = self.row(m.comments, comment["thread_id"]) if comment["thread_id"] else comment
        return item, root

    def list_comments(self, item_id, offset=0, limit=50):
        item = self.item(item_id)
        self.access(item["project_id"], "comment")
        rows = self.rows(
            m.comments,
            m.comments.c.item_id == item_id,
            order=[m.comments.c.created_at, m.comments.c.id],
        )
        result = page(rows, offset, limit)
        result["items"] = [self.comment_out(row) for row in result["items"]]
        return result

    def thread_out(self, root):
        result = self.comment_out(root)
        result["replies"] = [
            self.comment_out(row)
            for row in self.rows(
                m.comments,
                m.comments.c.thread_id == root["id"],
                order=[m.comments.c.created_at, m.comments.c.id],
            )
        ]
        return result

    def list_threads(self, item_id, state=None, offset=0, limit=50):
        item = self.item(item_id)
        self.access(item["project_id"], "comment")
        require(
            state in (None, "unresolved", "resolved"),
            422,
            "invalid_state",
            "Choose a thread status.",
        )
        rows = self.rows(
            m.comments,
            m.comments.c.item_id == item_id,
            m.comments.c.thread_id.is_(None),
            order=[m.comments.c.created_at, m.comments.c.id],
        )
        if state:
            rows = [r for r in rows if bool(r["resolved_at"]) == (state == "resolved")]
        result = page(rows, offset, limit)
        result["items"] = [self.thread_out(row) for row in result["items"]]
        return result

    def create_comment(self, item_id, body, reply_to_id=None):
        item = self.item(item_id)
        self.access(item["project_id"], "comment", "create")
        root = None
        if reply_to_id:
            _, root = self.discussion_root(item_id, reply_to_id)
        created = now()
        comment = dict(
            id=uid(),
            project_id=item["project_id"],
            item_id=item_id,
            author_id=self.user["id"],
            last_editor_id=self.user["id"],
            body=body,
            thread_id=root["id"] if root else None,
            resolved_at=None,
            resolved_by_id=None,
            deleted_at=None,
            edited_at=None,
            version=1,
            created_at=created,
            updated_at=created,
        )
        self.c.execute(insert(m.comments).values(**comment))
        self.record(
            item["project_id"],
            item_id,
            "comment_added",
            comment["id"],
            {"author": self.user["username"], "thread_id": root["id"] if root else comment["id"]},
            resource="comment",
        )
        if root and self.user["kind"] == "human":
            if root["resolved_at"]:
                self.record(
                    item["project_id"],
                    item_id,
                    "thread_reopened",
                    root["id"],
                    {"cause": "human_reply"},
                    resource="comment",
                )
            changes = {"resolved_at": None, "resolved_by_id": None}
            self.touch(m.comments, root, changes)
        return self.comment_out(comment)

    def update_comment(self, item_id, comment_id, body, expected, deleting=False):
        item = self.item(item_id)
        self.access(item["project_id"], "comment", "delete" if deleting else "update")
        comment = self.row(m.comments, comment_id)
        require(
            comment["item_id"] == item_id and not comment["deleted_at"],
            404,
            "not_found",
            "Comment unavailable.",
        )
        check_version(comment, expected)
        self.record(
            item["project_id"],
            item_id,
            "comment_deleted" if deleting else "comment_edited",
            comment_id,
            {"author_id": comment["author_id"], "body_changed": not deleting},
            resource="comment",
        )
        changes = {
            "body": "" if deleting else body,
            "last_editor_id": self.user["id"],
            "edited_at": now(),
        }
        if deleting:
            changes["deleted_at"] = now()
        result = self.touch(m.comments, comment, changes)
        return None if deleting else self.comment_out(result)

    def update_thread(self, item_id, thread_id, changes, expected):
        item, root = self.discussion_root(item_id, thread_id, "update")
        check_version(root, expected)
        require(root["id"] == thread_id, 422, "thread_required", "Update the parent thread.")
        require(
            changes.get("resolved") is not None,
            422,
            "invalid_state",
            "Choose resolved or unresolved.",
        )
        updates = {
            "resolved_at": now() if changes["resolved"] else None,
            "resolved_by_id": self.user["id"] if changes["resolved"] else None,
        }
        changed = self.touch(m.comments, root, updates)
        self.record(
            item["project_id"],
            item_id,
            "thread_updated",
            root["id"],
            {
                key: {"from": root[key], "to": value}
                for key, value in updates.items()
                if root[key] != value
            },
            resource="comment",
        )
        return self.thread_out(changed)
