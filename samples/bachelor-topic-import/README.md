# Bachelor topic import samples (Sprint 3, B3)

Use these with **Import from Excel** on a cycle's page (`/bachelor/cycles/:id`), as the Coordinator or the Administrator.
Supervisor and TA emails and course codes come from the seed (`src/seed/data.js`), so the files work on any freshly seeded database.
The import is all or nothing: if any row has a problem, nothing is saved and every problem is listed by row and column.

| File | Expected result |
|---|---|
| `01-valid-topics.xlsx` | 6 topics imported, using every column: CS, DMET and both majors; capacity 1-3; Research, Development and Industry (with a partner at a Company); GUC Cairo, GUC Berlin and Company; co-supervisors, skills and recommended courses |
| `02-valid-required-columns-only.xlsx` | 2 topics imported from the required columns only (capacity defaults to 1, location to GUC Cairo) |
| `03-valid-flexible-format.xlsx` | 2 topics imported although the headers are in another case and order, without `*`, with an extra column (ignored), lowercase values, `berlin`/`cairo`, `;` separators, course codes without a space (`csen1001`) and an empty row (skipped) |
| `04-invalid-values.xlsx` | Rejected, 13 problems in 9 rows: short title and description, unknown major, unknown supervisor, a TA as supervisor and a doctor as co-supervisor, inactive doctor, capacity 9, unknown type and location, industry topic without a partner, unknown course and more than 5 courses |
| `05-duplicate-titles.xlsx` | Rejected: row 3 repeats row 2's title (other case and spacing), row 4 repeats a seeded topic title in the Spring 2026/2027 cycle |
| `06-missing-required-columns.xlsx` | Rejected: the Supervisor Email and Type columns are missing from the header row |
| `07-no-topics.xlsx` | Rejected: header row only, no topics |
| `08-too-many-rows.xlsx` | Rejected: 301 topics, the limit is 300 per file |
| `09-not-a-real-excel-file.xlsx` | Rejected: a CSV file renamed to `.xlsx` cannot be read as a workbook |

Notes:
- A valid file imports once per cycle. Importing it again is rejected because the titles already exist in the cycle; delete the imported topics (or re-seed your own `usms_*` database) to try again.
- Topics cannot be imported into a released cycle.
- The template from **Download template** lists the active supervisors and course codes of the database you are using.
