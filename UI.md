# Portal UI guide

Use this guide when updating the desktop version of any portal page. Lead with the information or action the user came for. Put timetable controls directly above the grid and give course names, times, and rooms room to breathe. For a ledger, put the current balance above the records on the same surface and align amounts so they are easy to compare.

## Use the impeccable skill

Before designing, reviewing, or changing the portal UI, apply the repository’s [impeccable skill](.agents/skills/impeccable/SKILL.md). This applies in Codex, Copilot, Claude, and other coding assistants. If your assistant does not load repository skills automatically, open `SKILL.md` directly or provide it as context. Follow the relevant parts of the skill within the desktop scope and verification checklist in this guide.

## Scope UI changes to the frontend

- Keep UI changes in the frontend. Work with the existing API contracts and leave backend code, database schemas, seed data, and business rules untouched. Flag backend requirements separately.
- Put page-specific styles in the page and styles for reusable UI in the shared component. Avoid changes to global entry files, stylesheets, resets, and theme defaults unless the work requires them. For example, apply the type scale to the relevant headings, labels, and tables. Do not set a new default font size on `html`, `body`, or `:root` to style a page. When a global change is necessary, keep it as small as possible and explain what requires it and which screens it affects.
- Installing dependencies needed for the UI work is fine. Add them to the frontend package when they are part of the application.

## Visual direction

Aim for a calm, premium university portal. Use crisp type, aligned edges, generous space between sections, and fine rules between records. Give the task and its data the strongest visual weight. Keep the page on one reading surface wherever possible. A panel earns its boundary when it groups a distinct task or when the user needs to see where an area scrolls.

Skip bright fills, gradients, glows, decorative shadows, oversized rounded cards, and color-coded blocks for every item. Keep accents selective and use semibold weight for genuine emphasis. Leave out emojis, decorative badges, and icons that require interpretation. Use familiar Lucide outline icons consistently, usually at 16–20px. Pair them with text when the action needs a label. Give icon-only controls an accessible name, and keep recognizable service marks for their own integrations, such as Google Calendar.

## Typography

Use **Source Serif 4** with `Georgia, serif` fallbacks for page titles and major section headings. Use **Inter** with `system-ui, Avenir, Helvetica, Arial, sans-serif` fallbacks for body text, navigation, controls, and data. Allow the fallback fonts to render when the preferred fonts are unavailable.

| Role | Size | Weight and line height |
| --- | --- | --- |
| Page title | 36–40px | 600, 1.15 |
| Key value, such as a wallet balance | 32px | 600, 1.2 |
| Major section heading | 24px | 600, 1.25 |
| Body text and prominent data | 16px | 400 for prose, 600 for emphasis, 1.5 for prose |
| Table rows | 15px | 400, about 1.5 |
| Controls, table headings, and supporting text | 14px | 600 for labels, 400 for notes, about 1.4 |
| Compact metadata, such as a day-off label | 12px | 400, about 1.4 |

Use sentence case and a single visible `h1`. Keep headings in document order. Align prose to the start edge and keep longer copy to about 65 characters per line. Use tabular numerals for times and comparable amounts. Right-align monetary columns and keep the sign and currency visible. Use `rem` or the corresponding shared utility so typography can scale with user settings.

## Color and surfaces

| Role | Value | Use |
| --- | --- | --- |
| Canvas | `#F2F6FB` | Surrounding app shell |
| Main surface | `#FFFFFF` | Schedules, ledgers, and other reading surfaces |
| Ink | `#20272E` | Titles, body text, and primary data |
| Muted text | `#53606A` | Supporting labels and metadata |
| Rule | `#DDDCD7` | Thin row and section dividers |
| Navy | `#121752` | Links, primary actions, focus, and key values |
| Navy hover | `#0D1140` | Hover for navy links and buttons |
| Navy tint | `#EEF0FA` | Quiet hover or selected surface, with a visible state cue |
| Maroon | `#8F2732` | Errors and destructive emphasis |

Reuse existing theme tokens that match these roles. For values needed only by the affected page or component, use scoped CSS custom properties. Keep lazy-loaded stylesheets free of `theme()` lookups that can block a route when its Tailwind config is unavailable. Use warning and success styles sparingly, with text that communicates the status. Check contrast on the actual surface. Decorative rules can be lighter than the borders that identify inputs.

## Layout and spacing

- Use the shared app shell with 32px desktop side gutters. Keep the title, toolbar, and main content aligned. Give wide data views room and keep prose narrower.
- Use a 4px spacing rhythm. Start with 4–8px inside a tight group, 12–16px between related elements, and 24–32px between sections. Use larger gaps where the page actually changes subject. Keep a heading closer to its content than to the preceding group.
- Use flat surfaces, thin neutral dividers, and small control corners around 2–4px. A single 2px navy rule can mark the start of a dense table or grid. Reserve elevation for overlays that need to read as a separate layer.
- Keep filters, print, export, and integration controls directly beside or above the data they affect. Let toolbars wrap in reading order. Keep the overall page within the viewport. Give a wide grid or table its own labelled, keyboard-scrollable region, with a visible scroll cue when columns extend off-screen.

### Group data with layout first

Use headings, type size and weight, alignment, spacing, and thin dividers to show which facts and controls belong together. Keep related sections on a shared surface. Use rows or a table for repeated records, a description list for label–value pairs, and one section for a set of related fields. Avoid nested cards and a separate card for every value, record, or status.

Reserve cards for independently useful options that benefit from side-by-side comparison or for distinct destinations with their own actions. A table works better when users need to compare the same fields across many records. Before adding a card, identify what someone will compare, choose, or open from it. If its only job is to group content, use the page layout.

## Components and interaction

- Use a timetable for classes and a list for related actions. Keep table captions, row and column headers, and sort state available to assistive technology.
- Reuse shared controls for common actions and inputs. Give the main task a clear action when the page has one. Use a navy button for a primary commit, and quieter outlined or underlined controls for secondary actions. For read-only pages, let the data lead. Aim for 44px-tall controls where practical. Keep labels visible on form fields and feedback adjacent to the field or section it affects.
- Use a clear 2px navy focus outline. Verify keyboard order, visible focus on scroll regions, and focus return after closing a dialog. Keep hover, focus, selected, disabled, and pending states distinguishable. Use text, a checkmark, a sign, or an underline alongside color where state matters.
- Keep transitions short and purposeful, around 150–200ms. Respect reduced-motion preferences. Use dialogs for decisions that need dedicated attention, and keep routine editing inline or on the relevant page.

### Record tables and pagination

- Use [Student Academic History](frontend/src/pages/AcademicHistoryPage.jsx) as the reference for record tables. Reuse the [shared table styles](frontend/src/components/ui/RecordTable.css) for quiet headers, thin row dividers, and a navy top rule. Keep the columns users need to scan or compare and put secondary details on the record page.
- Align values with their headers. The [Course Catalogue](frontend/src/components/courses/CourseTable.jsx) keeps names left-aligned, centers credits and offering seasons, and uses regular-weight course codes with aligned prefix and digit endings.
- Use a fixed page size for paginated record lists. Default to **10 rows** and choose a different fixed size when the workflow calls for it. Reuse [RecordPagination](frontend/src/components/ui/RecordPagination.jsx) below the table for the previous and next arrows used in [Wallet history](frontend/src/pages/TransactionHistoryPage.jsx). Show the current page and page count, disable the arrows at the first and last pages, and show a separate record count only when users need it.

### Filters and list navigation

- Reuse [FilterBar](frontend/src/components/ui/FilterBar.jsx) where it fits. Each page supplies its own fields and handlers. Preserve every existing filter, including search targets, options, defaults, matching rules, and when results update.
- Start at page 1 when filters change. Restore the filters and selected page when users return from a record.

### Update reusable components at the source

Several views reuse the same components, including the schedule grid and transcript. When a design change belongs to a shared component, update the component and its styles directly. Avoid page-specific style overrides, duplicate components, and variants named after individual pages. If consumers genuinely need different behavior, expose a reusable option that describes that difference, such as a selectable schedule for slot-change requests. Keep page-level layout and task-specific controls in the page. Review the component’s existing consumers and verify the affected views before merging.

## Copy, states, and data

- Put the most useful answer early. Use labels such as **Filter courses**, **Save preference**, and **Try again**. Remove repeated headings, welcome copy, and status labels the surrounding UI already explains.
- Design loading, populated, empty, no-results, and failed states. Say what happened and offer a relevant recovery. Show the date, time zone, or currency when it affects a decision.
- Keep real long course names, rooms, references, and large EGP amounts legible. In a timetable, prioritize course, time, and room. In a ledger, preserve the amount, running balance, and transaction type. When printing or exporting is part of the task, check that output preserves the data and headings users need.

### When the whole task is unavailable

If a deadline, eligibility rule, or access restriction blocks the page’s main task, replace the page content with a dedicated state inside the usual app shell. Use one prominent serif `h1` at the normal page-title size, a brief reason, and a next step where one exists. Remove the blocked form, its controls, and any page sections that only support that task. Keep the surface quiet and make the heading carry the emphasis. A small warning banner inside a disabled form leaves the reason too easy to miss.

| Situation | Page heading | Supporting copy or action |
| --- | --- | --- |
| The slot-change request deadline has passed | **Deadline has passed** | You can no longer submit a slot-change request for this term. Link to existing requests if they remain available. |
| The feature is temporarily unavailable to the user | **Slot changes are unavailable** | State the known reason, such as a schedule that has yet to be published. Give a next step if there is one. |
| The user lacks access | **You don’t have access** | Offer a useful way back and keep restricted details private. |
| The app cannot load what it needs to check availability | **Couldn’t load slot-change requests** | Offer **Try again**. Use deadline or eligibility copy only when that state is confirmed. |

Keep inline messages for errors that affect one field, action, or section while the rest of the page is useful. An authorized history or records view can remain readable after editing closes because viewing it is a valid task. Give that view a clear status and omit expired actions. When a page-level state replaces an open form, make the new heading discoverable to keyboard and screen-reader users.

## Before merging a UI change

1. Name the user’s main task and the information they need first. Choose a layout using the rules in this guide and identify shared controls and tokens you can reuse.
2. Establish the reading order, then remove duplicated copy, unnecessary containers, and purposeless decoration. Preserve feature behavior, permissions, data, and business rules during visual changes.
3. Review the implementation for keyboard navigation, visible focus, realistic data, and the relevant loading, empty, error, read-only, and page-level unavailable states. Check that wide timetables and ledgers contain their overflow and retain any existing print or export controls.
4. Run the frontend build and lint checks for UI changes. Verify that the intended fonts load on the built route and that the build includes its styles, especially when the page is lazy-loaded.
