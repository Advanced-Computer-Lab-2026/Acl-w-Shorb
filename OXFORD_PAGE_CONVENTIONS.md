# Oxford-inspired conventions for the student portal

## Purpose

This guide studies the University of Oxford’s public **Payments and refunds** page and translates its conventions into decisions for our student portal. It is a reference for designing pages that students can scan when they need to check a balance, find a class, review an academic record, or understand what to do next. The portal examples describe proposed treatments. Oxford’s brand guidelines describe its institutional identity. [Oxford payments and refunds](https://www.ox.ac.uk/students/fees-funding/fees/liability/payments) · [Oxford brand guidelines](https://www.ox.ac.uk/about/the-university/brand/guidelines)

## What Oxford’s page does

| Convention | What appears on the reference page | Why it helps |
| --- | --- | --- |
| A direct page title | The title names the two topics, payments and refunds. | A reader can confirm where they are from a few words. |
| An answer near the top | The opening paragraph states the fee deadline and directs students to their college for payment arrangements. | A student with the most common question can get useful information immediately. |
| A visible hierarchy | The page title introduces the topic, a section heading introduces the FAQ, and individual questions divide the material. | Readers can scan the outline and stop at the question they came for. |
| Headings in the reader’s language | Questions cover whom to pay, when payment is due, and whether instalments are possible. | The headings match decisions a student is trying to make. |
| A continuous reading flow | The FAQ questions follow a consistent pattern under one section. | Repetition establishes a rhythm. A reader can scan down the page without interpreting a new layout for each answer. |
| Selective disclosure | The FAQ offers individual questions and an expand-all control. | Students can find a single answer quickly or read the policy in full. |
| Specific next steps | The incorrect-charge answer identifies the college as the first contact and explains escalation. | A reader can act on the answer without guessing who owns the problem. |
| Contextual links | Links point to related topics, such as fee liability, other charges, and financial regulations, in the answers where they matter. | Readers can understand what they will get before leaving the page. |
| Support for navigating a long page | A skip link appears at the start, and the FAQ includes return-to-top links. | Students can reach the main content or return to the top without retracing the full page. |
| Purposeful media and feedback | A captioned Oxford photograph adds institutional context. A feedback prompt follows the page content. | The image has a subject tied to the university, and feedback comes after the reader has had a chance to use the page. |

[Oxford payments and refunds](https://www.ox.ac.uk/students/fees-funding/fees/liability/payments)

The wallet is an account ledger. The Oxford page answers policy questions. Both can use a direct heading, an immediate answer, quiet visual grouping, and specific next steps. The wallet’s core content belongs in a table because students need to compare transactions and amounts.

## Page structure

### Start with the student’s task

Before building the page, write down the first question a student should be able to answer. For Wallet it is “What is my balance?” For Schedule it is “When and where is my next class?” For Academic History it may be “Which courses did I take in this term?” Put the information that answers that question early in the layout.

- Give the page one visible top-level heading. Use the plain noun or task wherever it is specific enough, such as **Wallet**, **Profile**, or **Weekly schedule**.
- Put the first useful value, record, or control directly below the title. Add an introduction when it conveys a deadline, an eligibility rule, or a necessary step.
- Give secondary controls a stable position near the content they affect. Keep term filters with the course table and print controls with the schedule.
- Use additional section headings where readers need landmarks or where the page genuinely changes subject. Keep heading levels in document order.
- Let the main task stay visible. Put policy notes, rare exceptions, and support links near the content they explain or after the primary content when they apply to the whole page.

### Group content on a shared surface

Use one alignment edge for the title, main data, and major sections. Group related items with a consistent gap. Leave more space above a section heading than below it so the heading visually belongs to the content that follows. Use a thin divider where two adjacent groups need a boundary. Keep a readable measure for prose and give data tables enough width to keep dates and amounts legible. [USWDS typography guidance](https://designsystem.digital.gov/components/typography/)

Set a consistent vertical rhythm across pages. The gap from a heading to its first item should be smaller than the gap between sections. A toolbar should feel attached to the table it controls. On a narrow screen, wrap controls in reading order and let the table contain its own horizontal scroll when necessary.

## Choosing a component

| Content or task | Default treatment | When a stronger boundary helps |
| --- | --- | --- |
| One short value, such as a balance | A label and a prominent value on the page | Several closely related values form a meaningful summary |
| Account or profile fields | Headings and aligned label–value pairs, typically a description list | A discrete, editable area has its own save or cancel action |
| Transactions, grades, or enrolments | A semantic table with consistent columns | The table needs a clear scroll region or a distinct boundary beside other content |
| A schedule | The existing schedule grid with its toolbar immediately above | The grid needs a boundary to clarify the area that scrolls or prints |
| A long set of optional questions | A question-led FAQ with accessible disclosure controls | An expand-all control helps when users may need several answers |
| Related choices or independent destinations | A list of links or a collection of cards | Each card summarizes a distinct destination and gives students a meaningful choice |
| A recoverable error | An inline message beside the affected content, with the next action | The state genuinely needs stronger emphasis, such as a failed wallet load |

Start with the simplest component that expresses the relationship. A header, section heading, icon tile, and container can each be justified, but they should each serve a distinct purpose. For a card, identify the standalone thing it represents and what the student can learn or do with it. If grouping is the only need, try spacing, a heading, or a divider first. [USWDS card guidance](https://designsystem.digital.gov/components/card/) · [USWDS table guidance](https://designsystem.digital.gov/components/table/) · [USWDS accordion guidance](https://designsystem.digital.gov/components/accordion/)

## Writing and labels

### Use the words where they help

- Use sentence case for headings and labels. Reserve special treatments for established terms and data that actually require them.
- Name the task or information plainly. **Balance**, **Amount**, and **Balance after** help students distinguish three different financial values.
- Put the action or useful noun early in a control label. **Download transcript**, **Print schedule**, and **Try again** tell the student what will happen.
- Use question headings for help content when the questions mirror the reader’s concerns. Put the answer or action in the first sentence. Follow it with exceptions and further reading.
- Name the destination of a link. **Fee liability policy** carries meaning when scanned on its own.
- Write error and empty-state copy around the affected content. **Couldn’t load transactions** followed by **Try again** identifies the problem and recovery. **No transactions yet** describes a successful load with an empty result.
- Give unfamiliar terms a short explanation at the point of use. Keep deadlines and conditions specific. Source all policy language, recovery paths, and financial rules from the relevant university process.

### Portal examples

| Existing treatment | Suggested wording or structure | Reason |
| --- | --- | --- |
| “Student portal” over “Wallet” | **Wallet** | The shared navigation already establishes the portal. |
| “Current wallet balance” on the wallet page | **Balance** | The page establishes whose balance and what account it refers to. |
| “Wallet activity” over “Transaction history” | **Transactions**, when a visible section heading helps | One label gives the ledger a useful name. Preserve its accessible name even if its visible heading is omitted. |
| “My Weekly Schedule” followed by “Weekly View” | **Weekly schedule** and the displayed week | The date range adds information the page title cannot provide. |
| “View the account details the system already knows about you” | Start with the first useful profile field group | Students came to read those fields and can begin there. |

## Typography and color

Oxford’s brand guide names **Roboto** and **Noto Serif** as its core fonts and **Oxford blue** as its key color. The published blue is `#002147`. The guide pairs the core blue with neutrals and recommends using complementary colors selectively. These values come from the published brand guidance. [Oxford brand guidelines](https://www.ox.ac.uk/about/the-university/brand/guidelines)

### Typography for the portal

- Define a small type scale for page titles, section headings, body copy, data, and secondary labels. Give each role a consistent size and weight across pages.
- Start with one legible family for controls, data, and prose. If the university chooses a serif heading face, use it consistently in the role where it helps establish identity.
- Use weight and whitespace before adding all-caps text, wider letter spacing, or a second typeface.
- Make the focal value prominent without making every value look like a dashboard statistic. Right-align currency and use tabular figures where users compare numbers in a column.
- Keep secondary text readable. Important dates, amounts, and instructions should stand on their own at normal contrast.

[USWDS typography guidance](https://designsystem.digital.gov/components/typography/)

### Color roles for a first trial

| Token role | Suggested value or treatment | Use |
| --- | --- | --- |
| Canvas | Stone `#F5F4F1` | Quiet surrounding background |
| Main surface | White `#FFFFFF` | Shared reading and task surface |
| Text | Ink `#20272E` | Body copy and ledger data |
| Accent | Ink navy `#18334B` | Primary actions, key headings, and selected states |
| Divider | A light neutral gray | Subtle grouping and ledger row boundaries |
| Keyboard focus | A visible outline with sufficient contrast on each surface | Links, buttons, inputs, and scroll regions |
| Status | Shared error, warning, and success colors | Messages and states that also have a text label or another visible cue |

These are starting points for an Ink Navy & Stone trial. Document the approved values and state pairings in `COLORS.md` once the portal adopts a palette. Assign color by role in shared tokens so the same actions and statuses read consistently across screens. Check text contrast against each actual background, including tints and hover states. [WCAG 2.2 quick reference](https://www.w3.org/WAI/WCAG22/quickref/)

## Portal examples

### Wallet

Use a plain **Wallet** heading, followed by **Balance** and the current amount. Set the ledger below on the same visual surface. Keep the five existing data roles visible and understandable. Show the newest transactions first and use a compact ordering cue where it aids scanning. Use row rules, left-aligned text, and right-aligned amounts. Preserve **Credit** and **Debit** labels with the signed amounts so color and icons remain supplementary.

Keep transaction history open for comparison. On mobile, preserve access to all columns and make a scrolling table region identifiable and keyboard reachable. Retain a meaningful table caption, column headers, loading feedback, and a retry action for load errors. Preserve the distinction between an empty ledger and a failed load. [USWDS table guidance](https://designsystem.digital.gov/components/table/)

### Profile

Keep distinct headings for account details, academic information, and the assigned advisor. Use a description list for fields such as name, email, faculty, and student ID. Align related pairs in a simple grid on wider screens and let them flow in reading order on phones. Show account status once in the most useful place. Give an assigned advisor’s name and contact details a compact, scannable arrangement.

### Academic History

Place the student summary in a compact group. Treat the course tabs, term filter, export control, and course table as one section. Keep the selected tab recognizable through text and visible styling, and place filters next to the results they update. Use the institution’s term naming consistently, and let table structure do the work of organizing course data.

### Weekly Schedule

Start with **Weekly schedule**, the relevant week or term, and the timetable. Keep search and print actions close to the timetable while preserving their individual labels. The grid deserves a boundary when it clarifies the scroll or print area. Class, time, and location carry the main visual weight.

### Help and policy

Lead with the most common answer, key date, or responsible office. Use questions for exceptions students are likely to look up. Keep essential deadlines visible before any expanded content. Place support links with the question they resolve and explain the first contact and any real escalation path. Add an expand-all option when the page contains enough independently useful questions to warrant it. [Oxford payments and refunds](https://www.ox.ac.uk/students/fees-funding/fees/liability/payments) · [USWDS accordion guidance](https://designsystem.digital.gov/components/accordion/)

## Review before shipping

- [ ] A student can identify the page and find its first useful answer near the top.
- [ ] Each visible heading helps the student navigate or understand a distinct section.
- [ ] Every card, border, background fill, and icon has a purpose on this page.
- [ ] Text and controls use a consistent alignment edge, type scale, and spacing rhythm.
- [ ] Controls sit near the data they affect and have specific, predictable labels.
- [ ] The page works at narrow widths, with long names and references, and when an amount has more digits than usual.
- [ ] A keyboard user can reach the main content, see focus, operate disclosure controls, and scroll tables.
- [ ] Table captions and headers convey the structure, and transaction statuses have text cues.
- [ ] Loading, empty, error, and populated states are checked with realistic examples. Important information remains visible and readable in each state.
- [ ] Links, text, focus outlines, and meaningful states have been checked for contrast against their actual backgrounds.
- [ ] The shared page structure works across Wallet, Profile, Academic History, and Schedule before it becomes a reusable component.

[USWDS card guidance](https://designsystem.digital.gov/components/card/) · [USWDS table guidance](https://designsystem.digital.gov/components/table/) · [WCAG 2.2 quick reference](https://www.w3.org/WAI/WCAG22/quickref/)

For broader project guidance, see [Anti-Slop UI/UX Instructions](ANTI_SLOP_UI_UX.md).
