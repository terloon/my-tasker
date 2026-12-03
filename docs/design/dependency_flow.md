# Dependency links without a Blocked status

Current requirement: Blocked is removed from item states and sprint board lanes. Existing Blocked items migrate to Open with a system activity entry; their dependency links and prior history remain.

On a dependent item, show **Blocked by** and on its target show the inverse **Blocks**. These describe one directed link. Multiple same-project dependencies may cross sprints. Parent, Child and Related retain their behavior. Cancelled targets, self-dependencies, duplicate edges, and dependency cycles remain disallowed.

Dependency counts are informational in lists, planning and boards. Finishing a dependency, removing its link, or cancelling/deleting its target never changes the dependent's state. There is no resume banner, ready-to-resume list, automatic Open transition or per-visit dialog.

Cancellation and deletion still preview every affected dependent and confirm removal of the target's dependency links. Each dependent keeps its current state. Link changes remain in both items' histories and retain concurrency and permission checks.

The historical block-entry and all-blockers-Done mockups are retired. They remain as archived design artifacts, not current screens. The cancellation impact dialog remains current with state-preserving outcomes.
