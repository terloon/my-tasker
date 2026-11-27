# REST API

Base: `http://127.0.0.1:8080/api/v1`. The complete generated contract is [openapi.json](openapi.json); authenticated interactive documentation is at [/api/v1/docs](http://127.0.0.1:8080/api/v1/docs).

## Authentication

Browser login uses an HttpOnly, SameSite cookie. Fetch `/setup` first to receive the `lp_csrf` cookie. Browser mutation requests supply its value in `X-CSRF-Token`; login/setup are included. Allowed origins and hosts are explicit configuration. API/MCP clients exchange `{username,password}` at `POST /auth/token` and send `Authorization: Bearer <access_token>` on subsequent requests. API tokens default to 24 hours and browser sessions to 12 hours.

Credentials are never returned by ordinary user reads. Agent creation/rotation returns a generated UUID password once. Disabling a user or changing/rotating a password revokes that user's outstanding sessions/tokens.

## Mutations and concurrency

Mutable resources include `version` and return an ETag. Send the current value in `If-Match` for resource PATCH/delete/password operations. Multi-record commands carry expected versions in their body. A stale record returns 412, a missing precondition 428, and a domain/impact conflict 409. Explicit null clears only nullable assignee/sprint fields; omitted fields remain unchanged.

Applicable writes accept `Idempotency-Key`. Retries return the original result without duplicate history, and always recheck current authorization. A key reused for different input is rejected. Secret-bearing authentication and credential responses are not cached.

Collections have `{items,total,offset,limit}` with a default page size of 50 and maximum 200. Activity additionally returns `next_cursor`: pass it as `before` to read older history without new events shifting the page. Sort order is stable by timestamp and event ID. The React history view uses these cursors and pauses background refresh while reading older pages.

Errors have `{code,message,details,request_id}`. Denied invisible IDs return 404; insufficient action rights on a visible resource return 403. Busy writes return 503 with Retry-After. File limits return 413.

## Dependency commands

- Item create/PATCH can add `blocked_by_item_ids`. Entering Blocked requires at least one valid blocker. Parent/child/related links do not satisfy this rule. Dependency links are directed, allow multiple targets, stay within a project and may cross sprints. Cancelled targets and cycles are rejected.
- Item/card reads expose `blocker_summary`, including `ready_to_resume` and `blocker_revision`.
- `POST /items/{id}/resume` takes `{expected_version,blocker_revision}` and rechecks a nonempty all-Done blocker set before changing Blocked to In progress.
- `GET /items/{id}/cancellation-preview` returns the complete impact and its revision. `POST /items/{id}/cancel` takes `{expected_version,impact_revision,confirm_blocker_removal}`. Acknowledgment is required when there are dependents. Generic PATCH cannot bypass cancellation's impact command.
- Removing the final blocker link atomically returns a Blocked dependent to Open. It never automatically returns to In progress. Dependent Done/Cancelled items stay in their states.
- Deletion preview/delete use the same expected-impact protection. Item/link deletion returns 200 with automatic state changes; ordinary deletes return 204.

## Files and history

Upload multipart `file` to `/items/{id}/attachments`. The default byte limit is 25 MiB. Metadata and file finalization are recoverable; list/download exposes ready files. Text previews are bounded at 1 MiB. PNG, JPEG, GIF, WebP and BMP previews are decoded and re-encoded to safe bounded PNGs; other recognized binary files remain downloadable. HTML/SVG are never executed. UTF-8 text is returned as escaped text content.

`GET /items/{id}/activity` exposes the full authorized history of item changes. Project activity retains deletion events/tombstones after the item route disappears. History is append-only, actor/source/cause attributed and committed alongside mutations. Comment/file event details require their own resource visibility. No credentials or attachment bytes enter history.

## Sprint descriptions and planning

`POST /projects/{project_id}/sprints` accepts `{name,description?}`; description defaults to the empty string. `PATCH /sprints/{id}` accepts name and/or description with `If-Match`. Omitted fields stay unchanged; an empty string clears the description, while null is rejected. Descriptions allow up to 100,000 characters. Reads and boards include description and authorized item-state counts. The additive `0002` migration gives existing sprints empty descriptions without changing versions or item membership.

Sprint reads include the project-specific `number`, the stored `name`, and a generated `title` such as `S3 Core workflow`. The title prefixes the full stored name with the generated sprint number. Items expose the generated label as `sprint_title` alongside `sprint_name`. Planning order determines the numbers of not-started sprints. Starting a sprint assigns the next number and fixes it for the rest of the sprint's lifecycle. Migration `0004` assigns numbers by start date for historical sprints and by saved position for not-started sprints. It preserves a consistent historical sequence that already begins above S1.

Planning first loads the ordered sprint collection. Selecting `?sprint=<id>` loads that sprint's full item ordering scope and a separately paginated, filterable Backlog. Moves use the existing bulk-move endpoint; drag reorder uses `/projects/{id}/item-order` with all member IDs and expected versions. Backlog filters never narrow the reorder scope.

Set an item's state to `open_question` to flag it for discussion. Item queries accept `state=open_question`, and sprint counts and boards include that state. Change it back through the versioned item update with `{"state":"open"}`. While the state is `open_question`, Open is the only available state transition. The sprint start command returns `409 sprint_open_questions` if any item assigned to it still has that state. Backlog items and items in other sprints do not affect this check. The error includes the count for callers who can view the project's items.

## Backlog order

Use `PUT /projects/{project_id}/item-order` with `sprint_id: null`, the **complete unfiltered** ordered Backlog ID list and all current item versions. Reads use `backlog=true&sort=rank&direction=asc`. A partial or changed scope is rejected; stale versions fail atomically. Reordering uses item update permission, records activity and leaves item state and priority unchanged. Planning uses drag and drop, including an end-of-Backlog drop target. Reordering filtered items preserves the relative order of hidden items.

## Item filters

`GET /items` and `GET /items/hierarchy` accept repeated include parameters `project_id`, `sprint_id`, `assignee_id`, `state`, `type`, `priority`, and `label_id`. Each also has a repeated exclusion parameter with the `exclude_` prefix. Filter groups combine with AND. Includes match any selected value within a group, except included labels which must all match. Any excluded value rejects the item, including when it also appears in the include set. Items without labels still match label exclusions. `exclude_backlog=true` and `exclude_unassigned=true` reject items with no sprint or no assignee.

`GET /items/filter-options` returns `{sprints,labels,assignees}`, each containing `{value,label}` choices. It accepts `project_id` and `exclude_project_id` sets and checks current project and resource visibility. Project keys distinguish sprint and label names across projects.

`GET /me/item-filters` lists the authenticated user's saved filters. `POST /me/item-filters` accepts `{name,query,view?}`, where `query` uses the item-query schema and `view` is `list` or `hierarchy`. It returns `{id,name,query,view,created_at}`. Names are unique per user, ignoring case and surrounding whitespace. Saved queries omit pagination. `DELETE /me/item-filters/{id}` deletes an owned filter. These records persist in SQLite through migration `0005`. Applying saved criteria uses the ordinary item endpoints and current project permissions. MCP exposes `list_item_filters`, `create_item_filter`, and `delete_item_filter` through the same services.

## Item hierarchy

`GET /items/hierarchy` accepts the same filters and sorts as `GET /items`. It returns matching items and their visible ancestors in parent-first order. Each row includes `parent_id`, `depth`, `has_children` for the current results and `matches_filters`. The pagination fields count top-level items and each page includes their full matching branches, including links that span sprints.

## Comment discussions

`POST /items/{id}/comments` accepts an optional `reply_to_id`. A reply targets the original thread even when that ID identifies another reply. The existing flat comment read is retained. `GET /items/{id}/threads` paginates top-level discussions and includes their complete one-level replies. Its optional `state` filter accepts `unresolved` or `resolved`.

`PATCH /items/{id}/threads/{thread_id}` takes `{resolved: true|false}` with the thread's current `If-Match`. New human replies reopen resolved threads. Thread resolution is independent of item state. Deleted comment bodies are removed while their places in the discussion remain. MCP exposes `list_comment_threads` and `update_comment_thread`, alongside the ordinary comment tools.

Migration `0006` introduces discussion fields and migrates existing comments to unresolved top-level threads. Migration `0007` removes the native session tables, response queue, and thread agent assignment field while preserving all comment bodies, replies, resolution states, and activity. Session-management and automated-response endpoints and tools are no longer exposed.
