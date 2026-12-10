# WhatsApp lookup map

The verified webhook sender resolves to a current, active linked user. Each lookup below is read-only. Role names here describe backend checks. Portal navigation does not grant access.

| Operation | Role and record scope | WhatsApp fields |
|---|---|---|
| profile, notes | All, linked user | Name, email, role, student ID only on explicit request; own full saved notes on request or relevant excerpts in replies. Note text stays out of operation selection. |
| notifications | All, recipient equals linked account | Count by read state; recent message, title, date and read state. Sender is not recorded. |
| deadlines | All, applicable term cutoffs | Activity, effective closing date/time, open or closed. Normal students see swap, advising students see advising. Advising staff see advising; no administrator-specific cutoff is documented. |
| timetable, registrations | Students, own processed schedule in active workflow term | Course, component, local start/end, room and group; registered credits and listed instructors |
| history | Advising student, own concluded attempts and term standings | Grades or GPA on explicit request; completed credits, failed or repeated courses. Normal student document conflicts with the portal self-history guard; deny pending clarification. |
| advisor, plan | Advising student, current assignment and latest accepted plan | Advisor name/email; planned terms, courses and credits. No separate remaining-requirements field is stored in the accepted plan. |
| requests | Coordinator, portal review queues | Queue counts/statuses, request reference, course, submission date and decision status. Graduation plans use the review filter; slot changes use the advising-student scope. No settlement data. |
| attention, assignments | Coordinator, portal student directory and advising assignments | Student name, advising reasons or missing assignment, assigned advisor; advisor name and assigned student count |
| templates | Coordinator, selected term's schedule groups | Label/group, term, publication status |
| activity | Coordinator, administrator, portal activity history and current workflow dashboard | Processing/reopening date and status, publishing status and unresolved validation problems. No actor email or financial information. |
| catalogue, terms, offerings | Administrator, portal catalogue, current/upcoming terms and selected term offerings | Code, title, credits, prerequisites; term name/dates/status; offering course, term, sections/groups and publication status |
| students, accounts | Administrator, portal directory/account management | Counts only for lists; specific student major and enrollment status; specific account role and account status. Term counts use recorded workflow term. |

Advisors have shared operations only. Staff accounts have no separate university ID field. Account status and enrollment status are distinct. Reminder commands and linking remain separate from the model's operations.
