from conftest import create, item


def test_include_and_exclude_sets_combine_and_keep_unlabelled_items(client, project):
    path = f"/projects/{project['id']}"
    wanted = create(client, f"{path}/labels", {"name": "Wanted"})
    extra = create(client, f"{path}/labels", {"name": "Extra"})
    rejected = create(client, f"{path}/labels", {"name": "Rejected"})
    matching = item(
        client, project, "Match", label_ids=[wanted["id"], extra["id"]], priority="high"
    )
    item(client, project, "Excluded label", label_ids=[wanted["id"], extra["id"], rejected["id"]])
    item(client, project, "Missing label", label_ids=[wanted["id"]])
    item(client, project, "Done", state="done", label_ids=[wanted["id"], extra["id"]])
    item(client, project, "Bug", type="bug", label_ids=[wanted["id"], extra["id"]])
    item(client, project, "Low priority", priority="low", label_ids=[wanted["id"], extra["id"]])
    unlabelled = item(client, project, "Unlabelled", type="story")
    criteria = {
        "state": ["open", "done"],
        "exclude_state": ["done", "cancelled"],
        "type": ["task", "story"],
        "exclude_type": ["bug"],
        "exclude_priority": ["low", "none"],
        "label_id": [wanted["id"], extra["id"]],
        "exclude_label_id": [rejected["id"]],
    }
    result = client.get("/api/v1/items", params=criteria)
    assert result.status_code == 200, result.text
    assert [row["id"] for row in result.json()["items"]] == [matching["id"]]
    result = client.get("/api/v1/items", params={"exclude_label_id": rejected["id"]}).json()
    assert unlabelled["id"] in {row["id"] for row in result["items"]}
    assert (
        client.get("/api/v1/items", params={"state": "open", "exclude_state": "open"}).json()[
            "total"
        ]
        == 0
    )
    assert client.get("/api/v1/items", params={"exclude_state": "invalid"}).status_code == 422


def test_project_sprint_assignee_exclusions_and_null_membership(client, project):
    other = create(client, "/projects", {"key": "OTHER", "name": "Other"})
    sprint = create(client, f"/projects/{project['id']}/sprints", {"name": "Plan"})
    admin = client.get("/api/v1/auth/me").json()
    assigned = item(client, project, sprint_id=sprint["id"], assignee_id=admin["id"])
    backlog = item(client, project, "Backlog")
    foreign = item(client, other, "Other project")
    cases = [
        ({"exclude_project_id": other["id"]}, {assigned["id"], backlog["id"]}),
        ({"exclude_sprint_id": sprint["id"]}, {backlog["id"], foreign["id"]}),
        ({"exclude_assignee_id": admin["id"]}, {backlog["id"], foreign["id"]}),
        ({"exclude_backlog": True}, {assigned["id"]}),
        ({"exclude_unassigned": True}, {assigned["id"]}),
        ({"backlog": True, "exclude_backlog": True}, set()),
        ({"unassigned": True, "exclude_unassigned": True}, set()),
    ]
    for criteria, expected in cases:
        response = client.get("/api/v1/items", params=criteria)
        assert response.status_code == 200, response.text
        assert {row["id"] for row in response.json()["items"]} == expected


def test_excluded_hierarchy_ancestors_stay_visible_as_context(client, project):
    parent = item(client, project, "Parent", type="story")
    child = item(client, project, "Child", type="bug")
    response = client.post(
        f"/api/v1/items/{parent['id']}/links",
        headers={"If-Match": str(parent["version"])},
        json={
            "relationship": "child",
            "target_item_id": child["id"],
            "expected_target_version": child["version"],
        },
    )
    assert response.status_code == 201
    result = client.get("/api/v1/items/hierarchy", params={"exclude_type": "story"}).json()
    assert [(row["id"], row["matches_filters"]) for row in result["items"]] == [
        (parent["id"], False),
        (child["id"], True),
    ]


def test_saved_filters_are_private_validated_and_reusable(client, project):
    work = item(client, project, priority="high")
    criteria = {
        "project_id": [project["id"]],
        "exclude_state": ["done", "cancelled"],
        "type": ["task", "story"],
        "exclude_priority": ["low"],
        "sort": "title",
        "direction": "asc",
        "offset": 50,
        "limit": 1,
    }
    response = client.post(
        "/api/v1/me/item-filters",
        headers={"Idempotency-Key": "save-once"},
        json={"name": "  Upcoming work  ", "query": criteria, "view": "hierarchy"},
    )
    assert response.status_code == 201, response.text
    saved = response.json()
    assert saved["name"] == "Upcoming work" and saved["view"] == "hierarchy"
    assert "offset" not in saved["query"] and "limit" not in saved["query"]
    assert (
        client.post(
            "/api/v1/me/item-filters",
            headers={"Idempotency-Key": "save-once"},
            json={"name": "  Upcoming work  ", "query": criteria, "view": "hierarchy"},
        ).json()["id"]
        == saved["id"]
    )
    assert len(client.get("/api/v1/me/item-filters").json()) == 1
    assert client.get("/api/v1/me/item-filters").json()[0]["query"] == saved["query"]
    assert [
        row["id"]
        for row in client.get("/api/v1/items/hierarchy", params=saved["query"]).json()["items"]
    ] == [work["id"]]
    assert (
        client.post(
            "/api/v1/me/item-filters", json={"name": "UPCOMING WORK", "query": {}}
        ).status_code
        == 409
    )
    for body in (
        {"name": " ", "query": {}},
        {"name": "Invalid", "query": {"exclude_state": ["unknown"]}},
        {"name": "Invalid", "query": {"unknown": "criteria"}},
    ):
        assert client.post("/api/v1/me/item-filters", json=body).status_code == 422
    agent = create(client, "/users", {"kind": "agent"})
    token = client.post(
        "/api/v1/auth/token",
        json={"username": agent["username"], "password": agent["generated_password"]},
    ).json()["access_token"]
    headers = {"Authorization": "Bearer " + token}
    assert client.get("/api/v1/me/item-filters", headers=headers).json() == []
    assert (
        client.delete(f"/api/v1/me/item-filters/{saved['id']}", headers=headers).status_code == 404
    )
    own = client.post(
        "/api/v1/me/item-filters",
        headers=headers,
        json={"name": saved["name"], "query": saved["query"]},
    )
    assert own.status_code == 201
    assert (
        client.get("/api/v1/items", params=own.json()["query"], headers=headers).json()["total"]
        == 0
    )
    assert client.get("/api/v1/items/filter-options", headers=headers).json() == {
        "sprints": [],
        "labels": [],
        "assignees": [],
    }
    assert client.delete(f"/api/v1/me/item-filters/{saved['id']}").status_code == 204
    assert client.get("/api/v1/me/item-filters").json() == []
    assert len(client.get("/api/v1/me/item-filters", headers=headers).json()) == 1


def test_filter_options_include_all_selected_projects(client, project):
    other = create(client, "/projects", {"key": "OTHER", "name": "Other"})
    sprints = [
        create(client, f"/projects/{p['id']}/sprints", {"name": "Plan"}) for p in (project, other)
    ]
    labels = [
        create(client, f"/projects/{p['id']}/labels", {"name": "Shared name"})
        for p in (project, other)
    ]
    result = client.get("/api/v1/items/filter-options").json()
    assert {s["value"] for s in result["sprints"]} == {s["id"] for s in sprints}
    assert {s["value"] for s in result["labels"]} == {s["id"] for s in labels}
    assert {s["label"] for s in result["labels"]} == {"Shared name · TEST", "Shared name · OTHER"}
    assert len(result["assignees"]) == 1
    filtered = client.get(
        "/api/v1/items/filter-options", params={"exclude_project_id": other["id"]}
    ).json()
    assert [s["value"] for s in filtered["labels"]] == [labels[0]["id"]]
