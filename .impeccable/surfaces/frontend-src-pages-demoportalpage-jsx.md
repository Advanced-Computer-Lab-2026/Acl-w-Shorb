# GUC Portal Role Demo

- **Mode:** Operate
- **Route:** `/demo`
- **Implementation:** `frontend/src/pages/DemoPortalPage.jsx`, `frontend/src/StudentDashboard.jsx`, `frontend/src/AdvisorWorkspace.jsx`, `frontend/src/CoordinatorDashboard.jsx`, and `frontend/src/pages/demo.css`
- **Audience:** GUC students, advisors, coordinators, and administrators exploring role-specific portal workflows.

## Surface Goal

Let visitors switch roles, scan the academic context, and understand the schedule or workflow that needs their attention. Keep role switching visible without crowding the task content.

## Visual Direction

Use an original, light-only portal design informed by broad blue-tech cues: a deep-blue identity bar, an ice-blue student hero, bold Space Grotesk headings, an airy timetable, and tinted coordinator metrics. This is a demo-specific visual skin; do not reproduce the Canva template or change authenticated app surfaces as a side effect.

- Deep blue `#1E3A8A` anchors the sticky top bar; cobalt `#2556AE` is reserved for primary actions and active navigation.
- Use `#EBF1FF` for student emphasis and advisor context, `#F8FAFC` for the workspace, white for work surfaces, and `#E2E8F0` for dividers.
- Use Space Grotesk for headings, Outfit for interface copy, and JetBrains Mono for identifiers, course codes, and measured values.
- Keep all content and controls light except the explicitly requested deep-blue top bar.

## Hierarchy

1. Portal identity and the five-option role switcher: Advising, Normal, Advisor, Coordinator, and Admin.
2. Student view: asymmetrical summary with Youssef Hassan, ID `64-12345`, GPA `3.42`, review status, and advisor.
3. Student tabs: My Schedule, Request Slot Change, and Extra Hours Settlement; use a cobalt underline for the active tab.
4. Weekly schedule: Saturday through Friday, 8:15 AM–5:30 PM, pastel lecture and lab blocks, a full-height Friday day-off column, and one Download Schedule action.
5. Advisor view: full-page 35/65 split; flat, divider-separated academic context on an ice-blue left panel and the timetable builder on white at right.
6. Coordinator view: four tinted KPI tiles, progressive search and filters, then a directory with explicit Open actions.

## Interaction and Responsive Behavior

- Render the five roles through the demo switcher without replacing the production router or authenticated routes.
- Keep the advisor schedule workflow inline. The clash banner names the conflicting courses and time; resolving it enables Mark Ready for Review.
- Keep coordinator filters progressive: one search field, three frequent filters, then secondary filters on demand. Show removable active chips, empty-state recovery, and explicit row actions.
- Include the itemized extra-hours settlement and wallet/gateway choices; label demo-only actions clearly.
- At narrow widths, use a native role select, switch timetables to day-by-day agendas, and replace the coordinator table with stacked rows.
- Preserve visible keyboard focus and avoid horizontal page or table scrolling at 375px.

## Craft Constraints

- Keep single-entity details flat; use cards only for comparable groups such as coordinator KPIs and payment choices.
- Use at most one solid primary action in each view. Secondary actions stay white and outlined.
- Pair every status background with its semantic foreground and a text label.
- Use monospace for IDs, course codes, times, and measured values—not decorative copy.
- Preserve the broader authenticated application's existing visual system; this page is an isolated demo experience.
