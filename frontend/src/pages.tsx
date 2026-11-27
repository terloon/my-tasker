import { Button } from "./controls";
import { ItemType, TypeIcon } from "./ItemType";
import SelectField from "./SelectField";
import { ask } from "./ui";
import { useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { Markdown } from "./Markdown";
import {
  api,
  can,
  itemStateOptions,
  label,
  priorities,
  query,
  states,
  types,
  when,
  type HierarchyPage,
  type Item,
  type Page,
  type Project,
  type Sprint,
} from "./api/client";
import {
  Activity,
  BlockerBadge,
  Empty,
  ErrorBox,
  Field,
  Heading,
  ItemLink,
  ItemTable,
  Loading,
  Modal,
  Pagination,
  SprintQuestionsNotice,
  State,
  useCollection,
  useData,
  useWorkspace,
  useWrite,
} from "./ui";
import {
  CloseSprint,
  ItemEditor,
  MoveDialog,
  ProjectEditor,
  SprintEditor,
  StateDialog,
} from "./dialogs";

export function Home() {
  const q = useData<{
    projects: (Project & {
      active_sprint: Sprint | null;
      counts?: Record<string, number>;
    })[];
    assigned: Page<Item>;
    ready: Page<Item>;
  }>(["home"], "/home");
  const { user } = useWorkspace();
  const [create, setCreate] = useState(false);
  return (
    <>
      <Heading
        title="Home"
        description="A clear view of your projects and current work."
        actions={
          user.is_admin && (
            <Button className="btn primary" onClick={() => setCreate(true)}>
              + New project
            </Button>
          )
        }
      />
      {q.isPending ? (
        <Loading />
      ) : q.error ? (
        <ErrorBox error={q.error} retry={() => q.refetch()} />
      ) : !q.data?.projects.length ? (
        <Empty
          title={
            user.is_admin
              ? "Start with a project"
              : "No projects shared with you"
          }
        >
          {user.is_admin ? (
            <Button className="btn primary" onClick={() => setCreate(true)}>
              Create project
            </Button>
          ) : (
            "An administrator can grant you project access."
          )}
        </Empty>
      ) : (
        <>
          <div className="section-head">
            <h2>
              Projects <span className="count">{q.data.projects.length}</span>
            </h2>
          </div>
          <div className="panel flush">
            {q.data.projects.map((p) => (
              <div className="project-row" key={p.id}>
                <div className="row">
                  <span className="project-key">{p.key.slice(0, 2)}</span>
                  <div>
                    <Link className="project-name" to={"/projects/" + p.id}>
                      {p.name}
                    </Link>
                    <div className="key">{p.key}</div>
                  </div>
                </div>
                <div>
                  {p.active_sprint ? (
                    <Link
                      to={`/projects/${p.id}/sprints/${p.active_sprint.id}`}
                    >
                      {p.active_sprint.title}
                    </Link>
                  ) : (
                    <span className="muted">No active sprint</span>
                  )}
                </div>
                {p.counts && (
                  <div className="mini-stats">
                    {p.counts.done} done · {p.counts.cancelled} cancelled
                  </div>
                )}
                <Link to={"/projects/" + p.id}>Open →</Link>
              </div>
            ))}
          </div>
          <section className="section">
            <div className="section-head">
              <h2>Assigned to you</h2>
              <Link to={"/items?assignee_id=" + user.id}>View all →</Link>
            </div>
            <ItemTable items={q.data.assigned.items} />
          </section>
          {q.data.ready.total > 0 && (
            <section className="section">
              <div className="section-head">
                <h2>Ready to resume</h2>
                <Link to="/items?ready_to_resume=true">View all →</Link>
              </div>
              <ItemTable items={q.data.ready.items} />
            </section>
          )}
        </>
      )}
      {create && <ProjectEditor onClose={() => setCreate(false)} />}
    </>
  );
}

export function ProjectOverview() {
  const { id } = useParams();
  const q = useData<Project>(["project", id], `/projects/${id}`);
  const sp = useCollection<Sprint>(
    ["sprints", id],
    `/projects/${id}/sprints?limit=200`,
    can(q.data, "sprint"),
  );
  const [edit, setEdit] = useState(false);
  const [tab, setTab] = useState("overview");
  const w = useWrite();
  const { user } = useWorkspace();
  if (q.isPending) return <Loading />;
  if (q.error) return <ErrorBox error={q.error} />;
  const p = q.data!;
  return (
    <>
      <Heading
        title={p.name}
        description={p.key}
        actions={
          <>
            {can(p, "project", "update") && (
              <Button className="btn" onClick={() => setEdit(true)}>
                Edit project
              </Button>
            )}
            {user.is_admin && (
              <Button
                className="btn ghost danger-text"
                onClick={async () => {
                  if (
                    await ask(
                      `Delete the empty project ${p.name}? This cannot be undone.`,
                    )
                  )
                    w.execute(() =>
                      api(`/projects/${p.id}`, {
                        method: "DELETE",
                        version: p.version,
                      }),
                    )
                      .then(() => location.assign("/"))
                      .catch(() => {});
                }}
              >
                Delete project
              </Button>
            )}
          </>
        }
      />
      {!!w.error && <ErrorBox error={w.error} />}
      <div className="tabs">
        <Button
          className={"tab " + (tab === "overview" ? "active" : "")}
          onClick={() => setTab("overview")}
        >
          Overview
        </Button>
        <Button
          className={"tab " + (tab === "activity" ? "active" : "")}
          onClick={() => setTab("activity")}
        >
          Activity
        </Button>
      </div>
      {tab === "activity" ? (
        <Activity projectId={p.id} />
      ) : (
        <>
          <section className="panel">
            <h2>About this project</h2>
            <Markdown>{p.description || "No description yet."}</Markdown>
            <div className="row">
              <Link className="btn primary" to={`/projects/${p.id}/planning`}>
                Open Planning
              </Link>
              <Link className="btn" to={"/items?project_id=" + p.id}>
                View items
              </Link>
              {user.is_admin && (
                <Link
                  className="btn ghost"
                  to={`/projects/${p.id}/settings/permissions`}
                >
                  Manage permissions
                </Link>
              )}
            </div>
          </section>
          <section className="section">
            <h2>Sprints</h2>
            {sp.data?.items.length ? (
              <div className="stack" style={{ marginTop: 16 }}>
                {sp.data.items.map((s) => (
                  <div className="panel between" key={s.id}>
                    <div>
                      <Link to={`/projects/${p.id}/sprints/${s.id}`}>
                        <strong>{s.title}</strong>
                      </Link>
                      <div className="small muted">
                        {label(s.state)}
                        {s.started_at ? " · Started " + when(s.started_at) : ""}
                      </div>
                    </div>
                    {s.counts && (
                      <span className="small muted">
                        {s.counts.done} Done · {s.counts.cancelled} Cancelled
                      </span>
                    )}
                  </div>
                ))}
                {sp.data.total > sp.data.items.length && (
                  <Link to={`/projects/${p.id}/planning`}>
                    More sprints in Planning →
                  </Link>
                )}
              </div>
            ) : (
              <Empty title="No sprints yet">
                <Link to={`/projects/${p.id}/planning`}>
                  Plan your first sprint
                </Link>
              </Empty>
            )}
          </section>
        </>
      )}
      {edit && <ProjectEditor project={p} onClose={() => setEdit(false)} />}
    </>
  );
}

export { default as Planning } from "./Planning";

export function ItemList() {
  const [params, setParams] = useSearchParams();
  const { projects, project } = useWorkspace();
  const [create, setCreate] = useState(false);
  const [filters, setFilters] = useState(false);
  const [columns, setColumns] = useState(false);
  const [extra, setExtra] = useState(true);
  const [moving, setMoving] = useState<Item[] | null>(null);
  const [selected, setSelected] = useState<Record<string, Item>>({});
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const [savedId, setSavedId] = useState("");
  const [savingFilter, setSavingFilter] = useState(false);
  const [filterName, setFilterName] = useState("");
  const savedWrite = useWrite();
  const savedFilters = useData<SavedItemFilter[]>(
    ["saved-item-filters"],
    "/me/item-filters",
  );
  const hierarchy = params.get("view") === "hierarchy";
  const queryParams = new URLSearchParams(params);
  queryParams.delete("view");
  const filterCount = queryParams.size - Number(queryParams.has("offset"));
  const itemQuery = queryParams.toString();
  const flat = useData<Page<Item>>(
    ["items", itemQuery],
    "/items?" + itemQuery,
    !hierarchy,
  );
  const tree = useData<HierarchyPage>(
    ["item-hierarchy", itemQuery],
    "/items/hierarchy?" + itemQuery,
    hierarchy,
  );
  const q = hierarchy ? tree : flat;

  function setView(view: "list" | "hierarchy") {
    queryParams.delete("offset");
    if (view === "hierarchy") queryParams.set("view", "hierarchy");
    setParams(queryParams, { preventScrollReset: true });
  }

  function filter(key: string, values: string[]) {
    const p = new URLSearchParams(params);
    p.delete(key);
    values.filter(Boolean).forEach((v) => p.append(key, v));
    p.delete("offset");
    setCollapsed(new Set());
    setParams(p);
  }
  const selectedProject = projects.find(
    (p) => p.id === (params.get("project_id") || project?.id),
  );
  const optionScope = query({
    project_id: params.getAll("project_id"),
    exclude_project_id: params.getAll("exclude_project_id"),
  });
  const choices = useData<ItemFilterOptions>(
    ["item-filter-options", optionScope],
    "/items/filter-options?" + optionScope,
    filters,
  );
  function applySavedFilter(saved: SavedItemFilter) {
    const { offset: _offset, limit: _limit, ...criteria } = saved.query;
    const next = new URLSearchParams(query(criteria));
    if (saved.view === "hierarchy") next.set("view", "hierarchy");
    setSavedId(saved.id);
    setCollapsed(new Set());
    setSelected({});
    setParams(next);
  }
  async function saveCurrentFilter() {
    const criteria: Record<string, unknown> = {};
    for (const [key, value] of queryParams) {
      if (key === "offset" || key === "limit") continue;
      criteria[key] = itemSetKeys.some(
        (field) => key === field || key === "exclude_" + field,
      )
        ? queryParams.getAll(key)
        : itemBooleanKeys.includes(key)
          ? value === "true"
          : value;
    }
    try {
      const saved = await savedWrite.execute(() =>
        api<SavedItemFilter>("/me/item-filters", {
          method: "POST",
          key: crypto.randomUUID(),
          body: {
            name: filterName,
            query: criteria,
            view: hierarchy ? "hierarchy" : "list",
          },
        }),
      );
      setSavedId(saved.id);
      setSavingFilter(false);
      setFilterName("");
    } catch {
      // Keep the entered name and criteria available for correction.
    }
  }
  return (
    <>
      <Heading
        title="Items"
        description="Find work across projects you can access."
        actions={
          can(selectedProject, "item", "create") && (
            <Button className="btn primary" onClick={() => setCreate(true)}>
              + Create item
            </Button>
          )
        }
      />
      <div className="filters">
        <div className="item-view-switch" role="group" aria-label="Item view">
          <Button
            className="btn small"
            type="button"
            aria-pressed={!hierarchy}
            onClick={() => hierarchy && setView("list")}
          >
            List
          </Button>
          <Button
            className="btn small"
            type="button"
            aria-pressed={hierarchy}
            onClick={() => !hierarchy && setView("hierarchy")}
          >
            Hierarchy
          </Button>
        </div>
        <input
          className="filter-input"
          type="search"
          aria-label="Search items"
          placeholder="Search title, key or description"
          value={params.get("q") || ""}
          onChange={(e) => filter("q", [e.target.value])}
        />
        <Button className="filter-chip" onClick={() => setFilters(!filters)}>
          Filters {filterCount > 0 && `(${filterCount})`} ⌄
        </Button>
        <Button
          className="btn ghost small"
          onClick={() => setColumns(!columns)}
        >
          Columns
        </Button>
        {filterCount > 0 && (
          <Button
            className="btn ghost small"
            onClick={() => {
              setCollapsed(new Set());
              setParams(hierarchy ? { view: "hierarchy" } : {});
            }}
          >
            Clear all
          </Button>
        )}
      </div>
      <div className="filters saved-item-filters">
        <SelectField
          ariaLabel="Saved filters"
          value={savedId}
          unavailableLabel="Filter unavailable"
          onChange={(id) => {
            setSavedId(id);
            const saved = savedFilters.data?.find((entry) => entry.id === id);
            if (saved) applySavedFilter(saved);
          }}
          options={[
            { value: "", label: "Choose a saved filter" },
            ...(savedFilters.data?.map((saved) => ({
              value: saved.id,
              label: saved.name,
            })) ?? []),
          ]}
        />
        <Button
          className="btn small"
          disabled={!savedFilters.data?.some((saved) => saved.id === savedId)}
          onClick={() => {
            const saved = savedFilters.data?.find(
              (entry) => entry.id === savedId,
            );
            if (saved) applySavedFilter(saved);
          }}
        >
          Apply
        </Button>
        <Button
          className="btn small"
          onClick={() => {
            savedWrite.setError(undefined);
            setSavingFilter(true);
          }}
        >
          Save current filters
        </Button>
        <Button
          className="btn ghost small danger-text"
          disabled={
            savedWrite.busy ||
            !savedFilters.data?.some((saved) => saved.id === savedId)
          }
          onClick={async () => {
            const saved = savedFilters.data?.find(
              (entry) => entry.id === savedId,
            );
            if (
              saved &&
              (await ask("Delete saved filter “" + saved.name + "”?"))
            ) {
              await savedWrite
                .execute(() =>
                  api("/me/item-filters/" + saved.id, { method: "DELETE" }),
                )
                .then(() => setSavedId(""))
                .catch(() => {});
            }
          }}
        >
          Delete saved filter
        </Button>
      </div>
      {savedFilters.error && (
        <ErrorBox
          error={savedFilters.error}
          retry={() => savedFilters.refetch()}
        />
      )}
      {!savingFilter && !!savedWrite.error && (
        <ErrorBox error={savedWrite.error} />
      )}
      {columns && (
        <div className="quiet-band">
          <label className="check">
            <input
              type="checkbox"
              checked={extra}
              onChange={(e) => setExtra(e.target.checked)}
            />
            Show sprint, labels and update time
          </label>
        </div>
      )}
      {filters && (
        <div className="panel stack">
          {choices.error && (
            <ErrorBox error={choices.error} retry={() => choices.refetch()} />
          )}
          <div className="two-fields">
            {itemSetKeys.map((key) => (
              <SetFilter
                key={key}
                name={itemSetNames[key]}
                include={params.getAll(key)}
                exclude={params.getAll("exclude_" + key)}
                itemTypes={key === "type"}
                options={
                  key === "project_id"
                    ? projects.map((p) => ({ value: p.id, label: p.name }))
                    : key === "type"
                      ? types.map((value) => ({ value, label: label(value) }))
                      : key === "state"
                        ? states.map((value) => ({
                            value,
                            label: label(value),
                          }))
                        : key === "priority"
                          ? priorities.map((value) => ({
                              value,
                              label: label(value),
                            }))
                          : key === "sprint_id"
                            ? (choices.data?.sprints ?? [])
                            : key === "assignee_id"
                              ? (choices.data?.assignees ?? [])
                              : (choices.data?.labels ?? [])
                }
                onInclude={(values) => filter(key, values)}
                onExclude={(values) => filter("exclude_" + key, values)}
              />
            ))}
            <label className="field">
              <span>Updated since</span>
              <input
                type="date"
                value={params.get("updated_since")?.slice(0, 10) || ""}
                onChange={(e) =>
                  filter(
                    "updated_since",
                    e.target.value
                      ? [new Date(e.target.value).toISOString()]
                      : [],
                  )
                }
              />
            </label>
            <SelectField
              title="Sort"
              value={params.get("sort") || "updated_at"}
              onChange={(value) => filter("sort", [value])}
              options={[
                "key",
                "title",
                "priority",
                "state",
                "created_at",
                "updated_at",
              ].map((s) => ({
                value: s,
                label: label(s),
              }))}
            />
            <SelectField
              title="Direction"
              value={params.get("direction") || "desc"}
              onChange={(value) => filter("direction", [value])}
              options={[
                { value: "desc", label: "Descending" },
                { value: "asc", label: "Ascending" },
              ]}
            />
          </div>
          <div className="row">
            {[
              ["backlog", "Include Backlog"],
              ["unassigned", "Include Unassigned"],
              ["exclude_backlog", "Exclude Backlog"],
              ["exclude_unassigned", "Exclude Unassigned"],
              ["ready_to_resume", "Ready to resume only"],
            ].map(([key, name]) => (
              <label className="check" key={key}>
                <input
                  type="checkbox"
                  checked={params.get(key) === "true"}
                  onChange={(e) =>
                    filter(key, e.target.checked ? ["true"] : [])
                  }
                />
                {name}
              </label>
            ))}
          </div>
          <p className="small muted">
            Items must match every filter group. Include sets match any selected
            value, except labels which must all match. Exclude sets remove items
            matching any selected value and take precedence over includes.
          </p>
        </div>
      )}
      {!!Object.keys(selected).length && (
        <div className="quiet-band between">
          <span>{Object.keys(selected).length} selected</span>
          <Button
            className="btn"
            disabled={
              new Set(Object.values(selected).map((i) => i.project_id)).size !==
              1
            }
            onClick={() => setMoving(Object.values(selected))}
          >
            Move selected
          </Button>
          <Button className="btn ghost" onClick={() => setSelected({})}>
            Clear selection
          </Button>
        </div>
      )}
      <div className="section">
        {q.isPending ? (
          <Loading />
        ) : q.error ? (
          <ErrorBox error={q.error} retry={() => q.refetch()} />
        ) : (
          <>
            <ItemTable
              {...(hierarchy && tree.data
                ? {
                    items: tree.data.items,
                    tree: {
                      collapsed,
                      onToggle: (id: string) =>
                        setCollapsed((previous) => {
                          const next = new Set(previous);
                          if (next.has(id)) next.delete(id);
                          else next.add(id);
                          return next;
                        }),
                    },
                  }
                : { items: flat.data?.items ?? [] })}
              extra={extra}
              selected={new Set(Object.keys(selected))}
              onSelect={(i) => {
                if (!can(i, "item", "update")) return;
                setSelected((s) => {
                  const n = { ...s };
                  if (n[i.id]) delete n[i.id];
                  else n[i.id] = i;
                  return n;
                });
              }}
            />
            <Pagination
              data={q.data!}
              unit={hierarchy ? "at top level" : undefined}
              onChange={(o) => {
                const p = new URLSearchParams(params);
                p.set("offset", String(o));
                setParams(p);
              }}
            />
          </>
        )}
      </div>
      {savingFilter && (
        <Modal
          title="Save filters"
          onClose={() => setSavingFilter(false)}
          dismissible={!savedWrite.busy}
          footer={
            <>
              <Button
                className="btn"
                disabled={savedWrite.busy}
                onClick={() => setSavingFilter(false)}
              >
                Cancel
              </Button>
              <Button
                className="btn primary"
                disabled={!filterName.trim() || savedWrite.busy}
                onClick={() => void saveCurrentFilter()}
              >
                {savedWrite.busy ? "Saving…" : "Save filter"}
              </Button>
            </>
          }
        >
          <div className="stack">
            {!!savedWrite.error && <ErrorBox error={savedWrite.error} />}
            <Field name="Filter name">
              <input
                value={filterName}
                onChange={(event) => setFilterName(event.target.value)}
                maxLength={300}
              />
            </Field>
            <p className="small muted">
              Saves your current search, filters, sort order and view to your
              account.
            </p>
          </div>
        </Modal>
      )}
      {create && (
        <ItemEditor
          projectId={selectedProject!.id}
          onClose={() => setCreate(false)}
        />
      )}{" "}
      {moving && (
        <MoveDialog
          items={moving}
          onClose={() => {
            setMoving(null);
            setSelected({});
          }}
        />
      )}
    </>
  );
}

type SavedItemFilter =
  import("./api/generated").components["schemas"]["SavedItemFilterOut"];
type ItemFilterOptions =
  import("./api/generated").components["schemas"]["ItemFilterOptionsOut"];
const itemSetKeys = [
  "project_id",
  "type",
  "state",
  "priority",
  "sprint_id",
  "assignee_id",
  "label_id",
] as const;
const itemSetNames = {
  project_id: "Projects",
  type: "Types",
  state: "States",
  priority: "Priorities",
  sprint_id: "Sprints",
  assignee_id: "Assignees",
  label_id: "Labels",
};
const itemBooleanKeys = [
  "backlog",
  "unassigned",
  "exclude_backlog",
  "exclude_unassigned",
  "ready_to_resume",
];

function SetFilter({
  name,
  include,
  exclude,
  options,
  onInclude,
  onExclude,
  itemTypes,
}: {
  name: string;
  include: string[];
  exclude: string[];
  options: { value: string; label: string }[];
  onInclude: (values: string[]) => void;
  onExclude: (values: string[]) => void;
  itemTypes: boolean;
}) {
  const choices = options.map((option) => ({
    ...option,
    icon: itemTypes ? <TypeIcon type={option.value} /> : undefined,
  }));
  return (
    <fieldset className="item-filter-set">
      <legend>{name}</legend>
      <SelectField
        title={name + (name === "Labels" ? " · include all" : " · include")}
        multiple
        value={include}
        emptyLabel="Any"
        unavailableLabel="Unavailable selection"
        options={choices}
        onChange={onInclude}
      />
      <SelectField
        title={name + (name === "Labels" ? " · exclude any" : " · exclude")}
        multiple
        value={exclude}
        emptyLabel="None"
        unavailableLabel="Unavailable selection"
        options={choices}
        onChange={onExclude}
      />
    </fieldset>
  );
}

function SprintOverview({
  sprint,
  canEdit,
  onEdit,
}: {
  sprint: Sprint;
  canEdit: boolean;
  onEdit: () => void;
}) {
  const counts = sprint.counts;
  const total = sprint.total ?? 0;
  const done = counts?.done ?? 0;
  const cancelled = counts?.cancelled ?? 0;
  const percent = total ? Math.round(((done + cancelled) / total) * 100) : 0;
  return (
    <div className="sprint-overview section">
      <section className="panel sprint-goal">
        <div className="section-head">
          <h2>Description</h2>
          {canEdit && (
            <Button className="btn ghost small" onClick={onEdit}>
              {sprint.description ? "Edit description" : "Add description"}
            </Button>
          )}
        </div>
        {sprint.description ? (
          <Markdown>{sprint.description}</Markdown>
        ) : (
          <p className="muted">
            No description yet. Add the goal and context for this sprint.
          </p>
        )}
      </section>
      {counts ? (
        <section className="panel">
          <div className="section-head">
            <h2>Item overview</h2>
            <span className="small muted">{total} total items</span>
          </div>
          <div className="sprint-stat-grid">
            {states.map((state) => (
              <Link
                className="sprint-stat"
                key={state}
                to={
                  "/items?" +
                  query({
                    project_id: [sprint.project_id],
                    sprint_id: [sprint.id],
                    state: [state],
                  })
                }
              >
                <State state={state} />
                <strong>{counts[state] ?? 0}</strong>
                <span className="small muted">View items →</span>
              </Link>
            ))}
          </div>
          <div className="sprint-completion">
            <div className="between">
              <h3>{percent}% complete</h3>
              <span className="small muted">
                {done} Done · {cancelled} Cancelled · {total - done - cancelled}{" "}
                remaining
              </span>
            </div>
            <progress
              max={Math.max(total, 1)}
              value={done + cancelled}
              aria-label="Sprint completion"
            />
            <p className="small muted">
              Done and Cancelled items count toward sprint closure.
            </p>
          </div>
        </section>
      ) : (
        <div className="callout">
          Item view permission is required to see sprint statistics.
        </div>
      )}
    </div>
  );
}

export function SprintBoard() {
  const { id, sprintId } = useParams();
  const { project, user } = useWorkspace();
  const [params, setParams] = useSearchParams();
  const view = params.get("view") === "board" ? "board" : "overview";
  const optionalLanesPreference = `planner-hide-cancelled-lane:${user.id}`;
  const [showOptionalLanes, setShowOptionalLanes] = useState(
    () => localStorage.getItem(optionalLanesPreference) !== "1",
  );
  const lanes = showOptionalLanes
    ? states
    : states.filter(
        (state) => state !== "cancelled" && state !== "open_question",
      );
  const [editing, setEditing] = useState(false);
  const info = useData<Sprint>(["sprint", sprintId], `/sprints/${sprintId}`);
  const [offsets, setOffsets] = useState<Record<string, number>>({});
  const q = useData<{ sprint: Sprint; columns: Record<string, Page<Item>> }>(
    ["board", sprintId, offsets],
    `/sprints/${sprintId}/board?` +
      query(
        Object.fromEntries(
          Object.entries(offsets).map(([k, v]) => [k + "_offset", v]),
        ),
      ),
    view === "board" && can(project, "item"),
  );
  const sp = useCollection<Sprint>(
    ["sprints", id],
    `/projects/${id}/sprints?limit=200`,
  );
  const [transition, setTransition] = useState<{
    item: Item;
    target: string;
  } | null>(null);
  const [moving, setMoving] = useState<Item | null>(null);
  const [close, setClose] = useState(false);
  const [create, setCreate] = useState(false);
  const w = useWrite();
  const nav = useNavigate();
  async function change(i: Item, state: string) {
    if (state === i.state) return;
    if (i.sprint_state === "closed") {
      setMoving(i);
      return;
    }
    if (state === "blocked" || state === "cancelled") {
      setTransition({ item: i, target: state });
      return;
    }
    await w.execute(() =>
      api(`/items/${i.id}`, {
        method: "PATCH",
        body: { state },
        version: i.version,
      }),
    );
  }
  if (info.isPending) return <Loading />;
  if (info.error)
    return <ErrorBox error={info.error} retry={() => info.refetch()} />;
  const sprint = info.data!;
  return (
    <>
      <Heading
        title={sprint.title}
        description={
          <>
            {label(sprint.state)}
            {sprint.started_at ? " · Started " + when(sprint.started_at) : ""}
            {sprint.closed_at ? " · Closed " + when(sprint.closed_at) : ""}
          </>
        }
        actions={
          <>
            <SelectField
              ariaLabel="Choose sprint"
              value={sprint.id}
              unavailableLabel={sprint.title}
              onChange={(value) =>
                nav(`/projects/${id}/sprints/${value}?view=${view}`)
              }
              options={
                sp.data?.items.map((s) => ({ value: s.id, label: s.title })) ??
                []
              }
            />
            <Link
              className="btn"
              to={`/projects/${id}/planning?sprint=${sprint.id}`}
            >
              Plan sprint
            </Link>
            {can(project, "sprint", "update") && (
              <Button className="btn" onClick={() => setEditing(true)}>
                Edit sprint
              </Button>
            )}
            {can(project, "sprint", "update") && sprint.state === "active" && (
              <Button className="btn primary" onClick={() => setClose(true)}>
                Close sprint
              </Button>
            )}
            {can(project, "sprint", "update") && sprint.state === "planned" && (
              <Button
                className="btn primary"
                disabled={w.busy || !!sprint.counts?.open_question}
                onClick={async () => {
                  if (await ask("Start " + sprint.title + "?"))
                    w.execute(() =>
                      api(`/sprints/${sprint.id}/start`, {
                        method: "POST",
                        body: { expected_version: sprint.version },
                      }),
                    ).catch(() => {});
                }}
              >
                Start sprint
              </Button>
            )}
          </>
        }
      />
      <SprintQuestionsNotice sprint={sprint} />
      <nav className="tabs" aria-label="Sprint views">
        {["overview", "board"].map((value) => (
          <Button
            key={value}
            className={"tab " + (view === value ? "active" : "")}
            aria-current={view === value ? "page" : undefined}
            onClick={() => {
              const p = new URLSearchParams(params);
              p.set("view", value);
              setParams(p);
            }}
          >
            {label(value)}
          </Button>
        ))}
      </nav>
      {!!w.error && <ErrorBox error={w.error} />}{" "}
      {sprint.state === "closed" && (
        <div className="callout">
          This sprint is closed. Move an item out before changing its state.
        </div>
      )}
      <div className="between section">
        {sprint.counts && (
          <span className="small muted">
            {sprint.total} items · {sprint.counts.done || 0} Done ·{" "}
            {sprint.counts.cancelled || 0} Cancelled
          </span>
        )}
        <div className="row">
          {view === "board" && can(project, "item") && (
            <label className="check small">
              <input
                type="checkbox"
                checked={showOptionalLanes}
                onChange={(e) => {
                  const show = e.currentTarget.checked;
                  if (show) localStorage.removeItem(optionalLanesPreference);
                  else localStorage.setItem(optionalLanesPreference, "1");
                  setShowOptionalLanes(show);
                }}
              />
              Show Open Question and Cancelled lanes
            </label>
          )}
          {sprint.state !== "closed" && can(project, "item", "create") && (
            <Button className="btn small" onClick={() => setCreate(true)}>
              + Create item
            </Button>
          )}
        </div>
      </div>
      {view === "overview" ? (
        <SprintOverview
          sprint={sprint}
          canEdit={can(project, "sprint", "update")}
          onEdit={() => setEditing(true)}
        />
      ) : !can(project, "item") ? (
        <Empty title="Item access required">
          You need item view permission to use the board.
        </Empty>
      ) : q.isPending ? (
        <Loading />
      ) : q.error ? (
        <ErrorBox error={q.error} retry={() => q.refetch()} />
      ) : (
        <div className="board-scroll section">
          <div className="board">
            {lanes.map((state) => (
              <section
                className="lane"
                key={state}
                aria-label={label(state)}
                onDragOver={(e) => {
                  if (
                    sprint.state !== "closed" &&
                    can(project, "item", "update")
                  )
                    e.preventDefault();
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  const id = e.dataTransfer.getData("text/plain");
                  const item = Object.values(q.data!.columns)
                    .flatMap((c) => c.items)
                    .find((i) => i.id === id);
                  if (item && can(item, "item", "update"))
                    change(item, state).catch(() => {});
                }}
              >
                <div className="lane-head">
                  <State state={state} />
                  <span className="count">{q.data!.columns[state].total}</span>
                </div>
                {q.data!.columns[state].items.map((i) => (
                  <article
                    className="work-card"
                    key={i.id}
                    draggable={
                      sprint.state !== "closed" && can(i, "item", "update")
                    }
                    onDragStart={(e) =>
                      e.dataTransfer.setData("text/plain", i.id)
                    }
                  >
                    <div className="between">
                      <span className="key">{i.key}</span>
                      <ItemType type={i.type} />
                    </div>
                    <h3>
                      <ItemLink item={i} />
                    </h3>
                    <div className="row">
                      {i.labels.slice(0, 2).map((l) => (
                        <span className="label" key={l.id}>
                          {l.name}
                        </span>
                      ))}
                    </div>
                    <BlockerBadge item={i} />
                    <div className="card-foot">
                      <span className={"priority " + i.priority}>
                        {label(i.priority)}
                      </span>
                      <span
                        className="avatar"
                        aria-label={i.assignee?.display_name || "Unassigned"}
                      >
                        {i.assignee?.display_name.slice(0, 2) || "–"}
                      </span>
                    </div>
                    {sprint.state !== "closed" && can(i, "item", "update") && (
                      <SelectField
                        className="card-state"
                        ariaLabel={"Change state of " + i.key}
                        value={i.state}
                        onChange={(value) => change(i, value).catch(() => {})}
                        options={itemStateOptions(i.state).map((s) => ({
                          value: s,
                          label: label(s),
                        }))}
                      />
                    )}
                  </article>
                ))}
                {q.data!.columns[state].offset > 0 && (
                  <Button
                    className="btn small ghost"
                    onClick={() =>
                      setOffsets((o) => ({
                        ...o,
                        [state]: Math.max(0, (o[state] || 0) - 50),
                      }))
                    }
                  >
                    Previous
                  </Button>
                )}
                {q.data!.columns[state].offset + q.data!.columns[state].limit <
                  q.data!.columns[state].total && (
                  <Button
                    className="btn small ghost"
                    onClick={() =>
                      setOffsets((o) => ({
                        ...o,
                        [state]: (o[state] || 0) + 50,
                      }))
                    }
                  >
                    Next 50
                  </Button>
                )}
              </section>
            ))}
          </div>
        </div>
      )}
      {editing && (
        <SprintEditor
          projectId={id!}
          sprint={sprint}
          onClose={() => setEditing(false)}
        />
      )}
      {transition && (
        <StateDialog {...transition} onClose={() => setTransition(null)} />
      )}{" "}
      {moving && (
        <MoveDialog items={[moving]} onClose={() => setMoving(null)} />
      )}{" "}
      {close && <CloseSprint sprint={sprint} onClose={() => setClose(false)} />}{" "}
      {create && (
        <ItemEditor
          projectId={id!}
          sprintId={sprintId}
          onClose={() => setCreate(false)}
        />
      )}
    </>
  );
}

import { useNavigate } from "react-router-dom";
