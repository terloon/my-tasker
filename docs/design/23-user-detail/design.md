# User details and account actions

Design baseline: v1, November 9, 2026. **Approved for implementation by the user, November 9, 2026.**

[Open preview](index.html) · [Review in gallery](../index.html#23-user-detail) · [Shared design guide](../design_guide.md) · [All screens](../README.md)

## Purpose and entry

Inspect identity and perform enable/disable/password actions.

Surface: **Page**. Route or entry: `/admin/users/:userId`.

Parent surface: [09-users](../09-users/design.md).

## Layout to preserve

Shared application shell with a Back to users link, name/kind heading, and Edit details action. Account details show stable username, public user ID, and enabled status. Group password and enable/disable controls in a separate account-actions section. Editing uses the existing user editor dialog and returns to this page after saving. Native session-link and connector controls are absent.

Use the shared application shell, typography, spacing, colors and component rules. This screen does not establish its own palette or navigation model. The HTML preview is a visual baseline; the rules in this document define the complete behavior beyond the demonstrative interactions.

## Actions

- Edit details
- Reset human password
- Rotate agent password
- Disable or enable user
- Back to users

## States to review

Use the gallery's State selector or the standalone preview's State control. Each variant retains the same screen identity and folder.

- `default`
- `human`
- `disabled`
- `last-admin`

Shared states also apply: initial loading, failure/retry, submitting, invalid input, permission revocation, stale-version conflict, and session expiration whenever relevant. Consult the shared-state matrix; do not create a separate route for every transient state.

## Access and permissions

Human admin only; last enabled human admin cannot be disabled or demoted.

Hide actions the user can never perform. When a permitted action is temporarily blocked by resource state, keep it discoverable with a visible reason and an available next step. Hidden data must not be rendered in the DOM merely because a control is hidden.

## Data and service contract

- `GET /users/{user_id}`
- `PATCH /users/{user_id}`
- `POST /users/{user_id}/reset-password`
- `POST /users/{user_id}/rotate-agent-password`

Paths are relative to `/api/v1` where applicable. This preview uses fictional in-memory fixtures and performs no API requests. The implementation plan is authoritative for authentication, authorization and transactional invariants.

## Interaction and responsive behavior

- Desktop: shared 208px sidebar, 58px header, 30px content padding; primary action follows the page title or appears in the dialog footer.
- Tablet: stack supporting content before reducing readable text size. Keep wide tables/board columns in their own scroll containers.
- Mobile: use the 390px review preset and support 320px minimum; sidebar becomes a menu, properties stack, dialogs fit the viewport and actions wrap without clipping.
- Dialogs restore focus to their trigger, trap keyboard focus, and close with Escape except authentication-required transitions. Dirty editors use the Unsaved changes guard.
- Every visible field has a label; icon-only controls have accessible names; errors connect to fields and async results use polite status announcements.
- Every drag action also has a keyboard/menu equivalent. Never rely on color alone for state or permission meaning.
- Render all content in Light and Dark and check the ten accent colors. System follows the operating system.

## Screen-specific acceptance checklist

- [ ] Public user ID is clearly different from the secret UUID password, which is never retrievable.
- [ ] Disable warns that sessions are revoked but history remains.
- [ ] Credential rotation requires an explicit confirmation and opens a new one-time credentials view.
- [ ] No Delete user action.
- [ ] Review desktop and mobile layouts with realistic long names/content.
- [ ] Review default, empty/error, read-only and mutation states relevant to this surface.
- [ ] Review Light/Dark and verify contrast/focus with at least Blue and the lightest accent, Amber.
- [ ] Record requested revisions here and in the shared guide when they affect other screens.

## Captured visual baseline

[Current implemented page, dark mode](implementation-dark.jpg).

Historical side-panel baseline: [Light screenshot](preview-light.jpg) · [Dark screenshot](preview-dark.jpg). The original interactive preview predates the dedicated-page revision.

## Review record

Status: Ready for review.

Decisions: the layout above is the proposed v1 baseline. Explicit user review is required before labeling this screen Approved; that label is a review record and does not block creating or refining previews.

Revision notes: Dedicated details page replaces the right-side panel. The static HTML and captured baseline predate this revision; the implemented page and current review capture are authoritative for the new layout.
