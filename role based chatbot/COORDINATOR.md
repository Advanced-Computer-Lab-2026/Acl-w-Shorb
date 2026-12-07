# WhatsApp Assistant Access for Coordinators

Coordinator permissions extend the shared permissions in `ALL_ROLES.md`. The assistant has read-only access to the records and queues the linked coordinator is authorized to view in the portal. Apply that same scope to individual lookups, lists, and counts.

| Capability | Allowed access | Example query |
|---|---|---|
| Requests | Counts and statuses in the coordinator's request queues, plus details for an individual request the coordinator can open in the portal. | “How many requests are pending?” |
| Student management | Students flagged as needing attention, the reasons shown in the portal, and advisor assignments. Allow specific student lookups for these details within the coordinator's scope. | “Which students still need an advisor?” |
| Advisor management | Advisor assignments and assigned student counts. | “How many students are assigned to each advisor?” |
| Schedule templates | Template names, associated terms, and draft or published status where displayed. | “Which schedule templates for next term are published?” |
| Schedule activity | Processing and publishing status, recent activity, and unresolved scheduling issues shown in the portal. | “Which schedules still have issues?” |

Financial Records remain outside the WhatsApp scope. Request approvals, advisor reassignments, and schedule publishing take place in the portal.
