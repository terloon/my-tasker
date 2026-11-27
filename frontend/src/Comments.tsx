import { useState } from "react";
import {
  api,
  can,
  when,
  type Comment,
  type CommentThread,
  type Item,
  type Page,
} from "./api/client";
import { Button } from "./controls";
import { Markdown } from "./Markdown";
import SelectField from "./SelectField";
import {
  ask,
  Empty,
  ErrorBox,
  Field,
  Loading,
  Pagination,
  useData,
  useWrite,
} from "./ui";

export default function Comments({ item }: { item: Item }) {
  const [state, setState] = useState("");
  const [offset, setOffset] = useState(0);
  const threads = useData<Page<CommentThread>>(
    ["comment-threads", item.id, state, offset],
    `/items/${item.id}/threads?offset=${offset}${state ? "&state=" + state : ""}`,
  );
  const [body, setBody] = useState("");
  const [reply, setReply] = useState<{
    threadId: string;
    commentId: string;
  } | null>(null);
  const [replyBody, setReplyBody] = useState("");
  const [editing, setEditing] = useState<Comment | null>(null);
  const [editBody, setEditBody] = useState("");
  const w = useWrite();

  async function changeThread(
    thread: CommentThread,
    changes: Record<string, unknown>,
  ) {
    await w
      .execute(() =>
        api(`/items/${item.id}/threads/${thread.id}`, {
          method: "PATCH",
          version: thread.version,
          body: changes,
        }),
      )
      .catch(() => {});
  }

  function commentEntry(comment: Comment, thread: CommentThread) {
    return (
      <div className="comment" key={comment.id}>
        <span
          className={
            "avatar " + (comment.author.kind === "agent" ? "agent" : "")
          }
          aria-hidden
        >
          {comment.author.display_name.slice(0, 2)}
        </span>
        <div className="comment-body">
          <div className="comment-meta">
            <strong>{comment.author.display_name}</strong>{" "}
            {comment.author.kind === "agent" && (
              <span className="badge agent">Agent</span>
            )}
            {" · "}
            {when(comment.created_at)}
            {comment.edited_at && !comment.deleted_at && (
              <> · Edited by {comment.last_editor.display_name}</>
            )}
          </div>
          {comment.deleted_at ? (
            <p className="muted">Comment deleted</p>
          ) : editing?.id === comment.id ? (
            <div className="stack">
              <Field name="Edit comment" hint="Markdown supported.">
                <textarea
                  value={editBody}
                  onChange={(event) => setEditBody(event.target.value)}
                />
              </Field>
              <div className="row">
                <Button
                  className="btn small primary"
                  disabled={w.busy || !editBody.trim()}
                  onClick={() =>
                    w
                      .execute(() =>
                        api(`/items/${item.id}/comments/${comment.id}`, {
                          method: "PATCH",
                          version: comment.version,
                          body: { body: editBody },
                        }),
                      )
                      .then(() => setEditing(null))
                      .catch(() => {})
                  }
                >
                  Save comment
                </Button>
                <Button
                  className="btn small"
                  disabled={w.busy}
                  onClick={() => setEditing(null)}
                >
                  Cancel edit
                </Button>
              </div>
            </div>
          ) : (
            <Markdown>{comment.body}</Markdown>
          )}
          <div className="row">
            {can(item, "comment", "create") && (
              <Button
                className="btn small"
                disabled={w.busy}
                onClick={async () => {
                  if (replyBody && !(await ask("Discard the unsent reply?")))
                    return;
                  setReply({ threadId: thread.id, commentId: comment.id });
                  setReplyBody("");
                }}
              >
                Reply
              </Button>
            )}
            {!comment.deleted_at && can(item, "comment", "update") && (
              <Button
                className="btn small ghost"
                disabled={w.busy}
                onClick={() => {
                  setEditing(comment);
                  setEditBody(comment.body);
                }}
              >
                Edit
              </Button>
            )}
            {!comment.deleted_at && can(item, "comment", "delete") && (
              <Button
                className="btn small ghost danger-text"
                disabled={w.busy}
                onClick={async () => {
                  if (
                    await ask(
                      "Delete this comment? Replies will stay in the discussion.",
                    )
                  )
                    await w
                      .execute(() =>
                        api(`/items/${item.id}/comments/${comment.id}`, {
                          method: "DELETE",
                          version: comment.version,
                        }),
                      )
                      .catch(() => {});
                }}
              >
                Delete
              </Button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="stack">
      <SelectField
        title="Threads"
        value={state}
        onChange={(value) => {
          setState(value);
          setOffset(0);
        }}
        options={[
          { value: "", label: "All threads" },
          { value: "unresolved", label: "Unresolved" },
          { value: "resolved", label: "Resolved" },
        ]}
      />
      {!!w.error && <ErrorBox error={w.error} />}
      {threads.isPending ? (
        <Loading />
      ) : threads.error ? (
        <ErrorBox error={threads.error} />
      ) : (
        <>
          {!threads.data?.items.length && (
            <Empty title="No threads">Start a discussion below.</Empty>
          )}
          {threads.data?.items.map((thread) => {
            return (
              <article
                className="comment-thread"
                key={thread.id}
                aria-label={"Thread by " + thread.author.display_name}
              >
                <div className="between thread-header">
                  <span
                    className={
                      "badge " + (thread.resolved_at ? "" : "thread-unresolved")
                    }
                  >
                    {thread.resolved_at ? "Resolved" : "Unresolved"}
                  </span>
                  {can(item, "comment", "update") && (
                    <Button
                      className="btn small"
                      disabled={w.busy}
                      onClick={() =>
                        void changeThread(thread, {
                          resolved: !thread.resolved_at,
                        })
                      }
                    >
                      {thread.resolved_at ? "Reopen thread" : "Resolve thread"}
                    </Button>
                  )}
                </div>
                {commentEntry(thread, thread)}
                {!!thread.replies.length && (
                  <div className="thread-replies">
                    {thread.replies.map((comment) =>
                      commentEntry(comment, thread),
                    )}
                  </div>
                )}
                {reply?.threadId === thread.id && (
                  <div className="stack thread-reply-compose">
                    <Field name="Reply to thread" hint="Markdown supported.">
                      <textarea
                        rows={3}
                        value={replyBody}
                        onChange={(event) => setReplyBody(event.target.value)}
                      />
                    </Field>
                    <div className="row">
                      <Button
                        className="btn small primary"
                        disabled={w.busy || !replyBody.trim()}
                        onClick={() =>
                          w
                            .execute(() =>
                              api(`/items/${item.id}/comments`, {
                                method: "POST",
                                key: crypto.randomUUID(),
                                body: {
                                  body: replyBody,
                                  reply_to_id: reply.commentId,
                                },
                              }),
                            )
                            .then(() => {
                              setReply(null);
                              setReplyBody("");
                            })
                            .catch(() => {})
                        }
                      >
                        Post reply
                      </Button>
                      <Button
                        className="btn small"
                        disabled={w.busy}
                        onClick={() => {
                          setReply(null);
                          setReplyBody("");
                        }}
                      >
                        Cancel reply
                      </Button>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
          {threads.data && (
            <Pagination data={threads.data} onChange={setOffset} />
          )}
        </>
      )}
      {can(item, "comment", "create") && (
        <div className="stack">
          <Field name="Start a thread" hint="Markdown supported.">
            <textarea
              rows={3}
              value={body}
              onChange={(event) => setBody(event.target.value)}
            />
          </Field>
          <div>
            <Button
              className="btn primary"
              disabled={!body.trim() || w.busy}
              onClick={() =>
                w
                  .execute(() =>
                    api(`/items/${item.id}/comments`, {
                      method: "POST",
                      body: { body },
                      key: crypto.randomUUID(),
                    }),
                  )
                  .then(() => setBody(""))
                  .catch(() => {})
              }
            >
              Start thread
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
