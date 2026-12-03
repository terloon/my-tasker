# Attachment preview

Design baseline: v1, November 9, 2026. **Approved for implementation by the user, November 9, 2026.**

[Open preview](index.html) · [Review in gallery](../index.html#21-attachment-preview) · [Shared design guide](../design_guide.md) · [All screens](../README.md)

## Purpose and entry

Inspect a common image or bounded text attachment without leaving the item.

Surface: **Dialog**. Route or entry: `Item detail overlay`.

Parent surface: [08-item-detail](../08-item-detail/design.md).

## Layout to preserve

Wide dialog with filename, type/size, Download action, preview canvas and close button. Text uses a scrollable monospaced region.

Use the shared application shell, typography, spacing, colors and component rules. This screen does not establish its own palette or navigation model. The HTML preview is a visual baseline; the rules in this document define the complete behavior beyond the demonstrative interactions.

## Actions

- Preview image or text
- Previous/Next attachment with on-screen buttons or Left/Right arrow keys
- Download file
- Close

## States to review

Use the gallery's State selector or the standalone preview's State control. Each variant retains the same screen identity and folder.

- `default`
- `text`
- `unsupported`
- `loading`
- `error`

Shared states also apply: initial loading, failure/retry, submitting, invalid input, permission revocation, stale-version conflict, and session expiration whenever relevant. Consult the shared-state matrix; do not create a separate route for every transient state.

## Access and permissions

Item view and attachment view; the download repeats authorization.

Hide actions the user can never perform. When a permitted action is temporarily blocked by resource state, keep it discoverable with a visible reason and an available next step. Hidden data must not be rendered in the DOM merely because a control is hidden.

## Data and service contract

- `GET /attachments/{attachment_id}`
- `GET /attachments/{attachment_id}/preview`
- `GET /attachments/{attachment_id}/content`

Paths are relative to `/api/v1` where applicable. This preview uses fictional in-memory fixtures and performs no API requests. The implementation plan is authoritative for authentication, authorization and transactional invariants.

## Interaction and responsive behavior

- Navigation follows the full attachment-list order, including files beyond the current list page and formats without a preview. Show the current position and total beside the filename/size. Disable Previous at the first file and Next at the last; do not wrap. Download always targets the currently displayed attachment.
- Keep the same dialog open during navigation. Left/Right work while the dialog is focused, including its controls, without interfering with editable fields or modified shortcuts. Escape closes the preview. Loading a different file resets the preview scroll position. If the selected attachment is removed, show an unavailable message and allow navigation to another file.
- Desktop: shared 208px sidebar, 58px header, 30px content padding; primary action follows the page title or appears in the dialog footer.
- Tablet: stack supporting content before reducing readable text size. Keep wide tables/board columns in their own scroll containers.
- Mobile: use the 390px review preset and support 320px minimum; sidebar becomes a menu, properties stack, dialogs fit the viewport and actions wrap without clipping.
- Dialogs restore focus to their trigger, trap keyboard focus, and close with Escape except authentication-required transitions. Dirty editors use the Unsaved changes guard.
- Every visible field has a label; icon-only controls have accessible names; errors connect to fields and async results use polite status announcements.
- Every drag action also has a keyboard/menu equivalent. Never rely on color alone for state or permission meaning.
- Render all content in Light and Dark and check the ten accent colors. System follows the operating system.

## Screen-specific acceptance checklist

- [ ] Never execute HTML, SVG or Markdown HTML.
- [ ] Truncated text has a visible size/truncation note and download option.
- [ ] Unsupported files show filename/type and a Download action.
- [ ] Image scales to fit with its aspect ratio intact; navigation returns focus to its attachment tile.
- [ ] Review desktop and mobile layouts with realistic long names/content.
- [ ] Review default, empty/error, read-only and mutation states relevant to this surface.
- [ ] Review Light/Dark and verify contrast/focus with at least Blue and the lightest accent, Amber.
- [ ] Record requested revisions here and in the shared guide when they affect other screens.

## Captured visual baseline

[Current implemented preview with attachment navigation](implementation-dark.jpg).

[Light screenshot](preview-light.jpg) · [Dark screenshot](preview-dark.jpg). The interactive preview also supports all listed states and accent colors.

## Review record

Status: Ready for review.

Decisions: the layout above is the proposed v1 baseline. Explicit user review is required before labeling this screen Approved; that label is a review record and does not block creating or refining previews.

Revision notes: None yet.
