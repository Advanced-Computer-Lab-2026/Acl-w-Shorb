---
name: GUC Academic Advising & Scheduling Portal
description: Light-only scheduling and advising interfaces for five campus roles.
colors:
  primary: "#2556AE"
  deep-blue: "#1E3A8A"
  primary-container: "#EBF1FF"
  primary-hover: "#1D4693"
  workspace: "#F8FAFC"
  surface: "#FFFFFF"
  border: "#E2E8F0"
  border-strong: "#CBD5E1"
  text-primary: "#0F172A"
  text-secondary: "#475569"
  muted: "#64748B"
  success-bg: "#DCFCE7"
  success-text: "#166534"
  warning-bg: "#FEF3C7"
  warning-text: "#92400E"
  danger-bg: "#FEE2E2"
  danger-text: "#991B1B"
  neutral-bg: "#F1F5F9"
  lecture-bg: "#E0E7FF"
  lecture-text: "#1E3A8A"
  tutorial-bg: "#D1FAE5"
  tutorial-text: "#065F46"
  lab-bg: "#FEF3C7"
  lab-text: "#92400E"
typography:
  headline:
    fontFamily: "Inter, system-ui, Avenir, Helvetica, Arial, sans-serif"
    fontSize: "24px"
    fontWeight: 700
    lineHeight: "32px"
  title:
    fontFamily: "Inter, system-ui, Avenir, Helvetica, Arial, sans-serif"
    fontSize: "16px"
    fontWeight: 700
    lineHeight: "24px"
  body:
    fontFamily: "Inter, system-ui, Avenir, Helvetica, Arial, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Inter, system-ui, Avenir, Helvetica, Arial, sans-serif"
    fontSize: "12px"
    fontWeight: 600
    lineHeight: "16px"
  mono:
    fontFamily: "JetBrains Mono, SFMono-Regular, Consolas, monospace"
    fontSize: "12px"
    fontWeight: 500
rounded:
  control: "6px"
  panel: "8px"
  table: "12px"
  pill: "999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
  2xl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.surface}"
    rounded: "{rounded.control}"
    padding: "8px 12px"
    height: "38px"
    typography: "{typography.body}"
  button-primary-hover:
    backgroundColor: "{colors.primary-hover}"
    textColor: "{colors.surface}"
    rounded: "{rounded.control}"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text-secondary}"
    rounded: "{rounded.control}"
    padding: "8px 12px"
    height: "38px"
  status-warning:
    backgroundColor: "{colors.warning-bg}"
    textColor: "{colors.warning-text}"
    rounded: "{rounded.pill}"
    padding: "4px 8px"
    typography: "{typography.label}"
  role-switcher-active:
    backgroundColor: "{colors.primary-container}"
    textColor: "{colors.primary}"
    rounded: "{rounded.control}"
    padding: "8px 12px"
  summary-item:
    backgroundColor: "transparent"
    textColor: "{colors.text-primary}"
    padding: "12px 16px"
  surface-card:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.panel}"
    padding: "16px"
  search-field:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text-secondary}"
    rounded: "{rounded.control}"
    padding: "8px 10px"
    height: "40px"
    typography: "{typography.body}"
  student-tab-active:
    textColor: "{colors.primary}"
    height: "44px"
  lecture-block:
    backgroundColor: "{colors.lecture-bg}"
    textColor: "{colors.lecture-text}"
    rounded: "{rounded.control}"
    padding: "6px 7px"
  day-off-cell:
    backgroundColor: "{colors.neutral-bg}"
    textColor: "{colors.muted}"
    rounded: "{rounded.panel}"
    padding: "10px 8px"
---

# Design System: GUC Academic Advising & Scheduling Portal

## Overview

**Creative North Star: "The Campus Signal Grid"**

The interface treats academic work like a clear signal path: role, student context, and schedule are easy to scan in order. Cobalt and deep blue establish a confident campus identity; the bright workspace, precise grid, and generous whitespace keep it practical rather than decorative.

The student dashboard starts with one flat summary strip, not a profile card, then moves directly into a weekly timetable. Comparable queue metrics may use cards elsewhere, but single-entity details stay open and divider-led. This is an original light-mode interface using the requested blue-tech cues, not a reproduction of a specific template.

**Key Characteristics:**
- Deep-blue identity against cobalt actions and bright, cool neutral surfaces.
- A segmented role switcher with a soft ice-blue active state.
- A divider-led student summary above the weekly schedule.
- Pastel course blocks distinguish lectures, tutorials, labs, and days off.
- Academic identifiers and measured values use tabular, monospace styling.

## Colors

The palette pairs a bright action blue with a deeper campus blue, quiet slate neutrals, and pale semantic fills with readable foregrounds.

### Primary
- **Crisp cobalt** (`primary`): the decisive action, active navigation, and selected states.
- **Deep blue** (`deep-blue`): the portal wordmark and strong timetable headings.
- **Ice blue** (`primary-container`): selected filters and soft emphasis behind active content.

### Neutral
- **Light slate workspace** (`workspace`) separates the work area from white panels.
- **White surface** (`surface`) keeps cards, tables, and controls bright.
- **Slate borders** (`border`, `border-strong`) distinguish regions without heavy outlines.
- **Ink, slate, and muted slate** (`text-primary`, `text-secondary`, `muted`) define the heading, body, and hint hierarchy.

### Semantic
- **Success green**, **warning amber**, and **danger red** pair pale status fills with darker status text.
- **Lecture indigo**, **tutorial mint**, and **lab amber** identify course types; the pale slate day-off fill stays neutral.

**The Status Pairing Rule.** Every status fill keeps its matching semantic foreground; color never carries the status meaning alone.

**The Light Surface Rule.** Navigation, work areas, panels, and controls remain light in every role and state.

## Typography

**Display Font:** Inter (with system UI, Avenir, Helvetica, and Arial fallbacks)  
**Body Font:** Inter (with system UI, Avenir, Helvetica, and Arial fallbacks)  
**Label/Mono Font:** JetBrains Mono (with SFMono-Regular, Consolas, and generic monospace fallbacks)

**Character:** Inter keeps operational text compact and direct. Monospace is reserved for identifiers, course codes, times, credit counts, and other values users compare.

### Hierarchy
- **Headline** (bold, 24px, 32px line height): page titles.
- **Title** (bold, 16px, 24px line height): section headings and student names.
- **Body** (regular, 14px, 1.5 line height): explanatory copy and form content.
- **Label** (semibold, 12px): status labels, captions, and compact controls.
- **Mono** (medium, tabular numerals): student IDs, course codes, times, and credit counters.

**The Measured Data Rule.** Monospace marks actual identifiers and measurements, not decorative emphasis.

## Layout

The desktop work area is centered in a 1200px maximum content frame. A sticky white top bar anchors the identity and role switcher. The student summary uses one flat row of facts with vertical dividers; tabs and the schedule follow without nested containers.

The spacing rhythm follows the 4px-based scale from compact control gaps through generous section breaks. At tablet widths, the advisor split-screen becomes a single column; the timetable changes to a day-by-day agenda and coordinator rows become mobile cards on narrow screens. The mobile role switcher becomes a native select, and tables do not rely on horizontal page scrolling.

## Elevation & Depth

Depth is mostly tonal: a cool workspace sits behind white surfaces, and thin borders clarify their edges. Shadows stay rare and subtle on selected controls or foreground details; the coordinator detail drawer uses a soft shadow to separate it from the dimmed page.

**The Border-First Rule.** Use a light border or a tonal surface change for structure; do not stack a heavy shadow on a bordered card.

## Shapes

Controls use compact 6px corners, ordinary panels use 8px, and timetable or directory frames use 12px. Status and removable filter chips are fully rounded. Borders stay thin and pale; no dark containers or heavy card outlines.

## Components

### Buttons
- **Primary:** one solid cobalt action per task view; keep its label explicit.
- **Secondary:** white fill, a light control border, and slate text.
- **Hover / Focus:** hover deepens the primary blue or gently shades a secondary control; keyboard focus is a visible cobalt outline.
- **Disabled:** muted text and a pale slate fill make unavailable actions apparent.

### Chips
- **Status:** semantic pale fill, matching darker text, and a compact pill shape.
- **Filters:** selected filters use the ice-blue container; active filters remain removable and visibly labeled.

### Cards / Containers
- **Comparable items:** white panels with a thin slate border and modest internal padding.
- **Single-entity details:** use typography and dividers rather than nested cards.
- **Schedule:** course blocks use their course-type fill inside a white timetable; days off use a neutral slate fill.

### Inputs / Fields
- White fill, a light slate control border, compact corners, and a visible focus ring.
- Keep search and frequent filters in the toolbar; place secondary filters behind the all-filters control.

### Navigation
- The sticky top bar stays white; the GUC Portal wordmark uses deep blue.
- The segmented role switcher uses cobalt text on an ice-blue active segment. At mobile widths, role selection uses a full-width select.
- Student tabs use a cobalt label and underline for the selected page.

### Student Summary Strip
- Present identity, student ID, GPA, standing, and advisor as one flat row separated by vertical dividers.
- Use a warning pill for an advising student with a probation warning; do not wrap the strip in a card.

### Weekly Timetable
- The desktop grid exposes days and time together with a course-type legend.
- Show Friday's day-off status separately from the Saturday–Thursday grid.
- On narrow screens, replace the compressed grid with a day-by-day agenda rather than horizontal scrolling.

### Workflow Directory
- Show explicit row actions, concise blocking-step context, and status pills.
- Use a mobile card list at narrow widths; retain search and progressive disclosure for filters.

## Do's and Don'ts

### Do:
- **Do** keep the role switcher visible and label all sample records as illustrative.
- **Do** use the single primary action to advance the current task; keep secondary actions outlined.
- **Do** keep timetable and workflow content within the centered work-area frame.
- **Do** make empty, conflict, and success states explain the next available action.

### Don't:
- **Don't** introduce a dark theme, dark sidebar, or theme toggle.
- **Don't** nest cards around a single profile or request detail.
- **Don't** hide row actions behind hover or force horizontal page scrolling.
- **Don't** imply that illustrative demo actions persist or move money.
