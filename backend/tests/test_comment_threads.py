from conftest import create, item, patch


def threads(client, task):
    response = client.get(f"/api/v1/items/{task['id']}/threads")
    assert response.status_code == 200, response.text
    return response.json()["items"]


def change_thread(client, task, root_id, changes):
    root = next(row for row in threads(client, task) if row["id"] == root_id)
    return patch(client, f"/items/{task['id']}/threads/{root_id}", changes, root["version"])


def test_replies_flatten_and_resolved_threads_reopen_independently(client, project):
    task = item(client, project, state="open_question")
    path = f"/items/{task['id']}/comments"
    root = create(client, path, {"body": "Question"})
    assert root["edited_at"] is None and root["created_at"] == root["updated_at"]
    reply = create(client, path, {"body": "Reply", "reply_to_id": root["id"]})
    nested = create(client, path, {"body": "Reply to reply", "reply_to_id": reply["id"]})
    assert reply["thread_id"] == nested["thread_id"] == root["id"]
    rows = threads(client, task)
    assert len(rows) == 1 and [r["id"] for r in rows[0]["replies"]] == [reply["id"], nested["id"]]
    assert change_thread(client, task, root["id"], {"resolved": True}).status_code == 200
    assert threads(client, task)[0]["edited_at"] is None
    assert client.get(f"/api/v1/items/{task['id']}/threads?state=unresolved").json()["total"] == 0
    assert client.get(f"/api/v1/items/{task['id']}").json()["state"] == "open_question"
    create(client, path, {"body": "Follow-up", "reply_to_id": nested["id"]})
    assert threads(client, task)[0]["resolved_at"] is None
    edited = patch(client, f"{path}/{reply['id']}", {"body": "Edited reply"}, reply["version"])
    assert edited.status_code == 200 and edited.json()["edited_at"] is not None
    other = item(client, project)
    assert (
        client.post(
            f"/api/v1/items/{other['id']}/comments",
            json={
                "body": "Wrong item",
                "reply_to_id": root["id"],
            },
        ).status_code
        == 404
    )
    deleted = client.delete(
        f"/api/v1{path}/{root['id']}",
        headers={"If-Match": str(threads(client, task)[0]["version"])},
    )
    assert deleted.status_code == 204
    remaining = threads(client, task)[0]
    assert remaining["body"] == "" and remaining["deleted_at"] and len(remaining["replies"]) == 3


def test_agents_can_still_comment_with_project_permissions(client, project):
    task = item(client, project)
    root = create(client, f"/items/{task['id']}/comments", {"body": "A question"})
    agent = create(client, "/users", {"kind": "agent"})
    revision = client.get(f"/api/v1/projects/{project['id']}").json()["grant_revision"]
    grant_path = f"/api/v1/projects/{project['id']}/permissions/{agent['id']}"
    granted = client.put(
        grant_path,
        json={
            "expected_revision": revision,
            "grants": {
                "project": {"view": True},
                "item": {"view": True},
                "comment": {"view": True, "create": True},
            },
        },
    )
    assert granted.status_code == 200
    token = client.post(
        "/api/v1/auth/token",
        json={
            "username": agent["username"],
            "password": agent["generated_password"],
        },
    ).json()["access_token"]
    headers = {"Authorization": "Bearer " + token}
    assert change_thread(client, task, root["id"], {"resolved": True}).status_code == 200
    reply = client.post(
        f"/api/v1/items/{task['id']}/comments",
        headers=headers,
        json={
            "body": "An agent answer",
            "reply_to_id": root["id"],
        },
    )
    assert reply.status_code == 201
    assert reply.json()["author"]["id"] == agent["id"]
    assert threads(client, task)[0]["resolved_at"] is not None
    assert (
        client.patch(
            f"/api/v1/items/{task['id']}/threads/{root['id']}",
            headers={**headers, "If-Match": str(threads(client, task)[0]["version"])},
            json={"resolved": False},
        ).status_code
        == 403
    )
    revision = client.get(f"/api/v1/projects/{project['id']}").json()["grant_revision"]
    assert client.delete(grant_path + f"?expected_revision={revision}").status_code == 204
    assert client.get(f"/api/v1/items/{task['id']}/threads", headers=headers).status_code == 404


def test_native_connection_contract_is_removed_and_resolution_remains_versioned(client, project):
    # Inspect the application contract rather than the browser's SPA fallback.
    contract = client.app.openapi()
    assert not any(
        "agent-session" in path
        or "agent-work" in path
        or "thread-agents" in path
        or "retry-agent" in path
        for path in contract["paths"]
    )
    task = item(client, project)
    root = create(client, f"/items/{task['id']}/comments", {"body": "Question"})
    path = f"/items/{task['id']}/threads/{root['id']}"
    assert patch(client, path, {"assigned_agent_id": "removed"}, root["version"]).status_code == 422
    assert patch(client, path, {"resolved": True}, root["version"]).status_code == 200
    assert patch(client, path, {"resolved": False}, root["version"]).status_code == 412
    assert change_thread(client, task, root["id"], {"resolved": False}).status_code == 200
    history = client.get(f"/api/v1/items/{task['id']}/activity").json()["items"]
    assert sum(row["action"] == "thread_updated" for row in history) == 2
