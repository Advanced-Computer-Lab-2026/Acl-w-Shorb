# Swap requests and slot changes API

All paths below are relative to `/api`. Every endpoint requires the authenticated
user's `token` httpOnly cookie. The swap endpoints are for normal students; the
slot-change endpoint is for advising students. The role must also be `student`.

## Req 36 — List eligible swap requests

**Method:** `GET`  
**Path:** `/api/swap-requests/eligible`  
**Allowed caller:** role `student`, `studentType` `normal`  
**Params/body:** none

Example success response:

```json
[
  {
    "requestId": "665000000000000000000001",
    "expiresAt": "2026-10-15T23:59:59.000Z",
    "currentGroup": {
      "_id": "665000000000000000000010",
      "groupNumber": 1201,
      "label": "GRP A",
      "major": "CS",
      "semester": 1
    },
    "desiredGroups": [
      {
        "_id": "665000000000000000000011",
        "groupNumber": 1202,
        "label": "GRP B",
        "major": "CS",
        "semester": 1
      }
    ],
    "schedule": {
      "items": [
        {
          "courseCode": "CS 301",
          "courseName": "Algorithms",
          "creditHours": 3,
          "sections": {
            "lecture": {
              "sectionId": "665000000000000000000020",
              "type": "lecture",
              "groupNumber": 1,
              "label": null,
              "meetings": [
                {
                  "day": "SAT",
                  "startTime": "09:00",
                  "endTime": "10:30",
                  "room": "A101"
                }
              ]
            },
            "tutorial": null,
            "lab": null
          }
        }
      ]
    }
  }
]
```

Errors:

- `401` — `"Please log in to continue."` or `"Your session has expired. Please log in again."`
- `403` — `"Only normal students can view swap requests."` (wrong `studentType`)
- `403` — `"You do not have permission to do this."` (wrong role)

If no current term, no processed standard schedule, or no eligible requests exist,
the endpoint returns `200` with `[]`.

## Req 37 — Complete an eligible swap request

**Method:** `POST`  
**Path:** `/api/swap-requests/:id/complete`  
**Allowed caller:** role `student`, `studentType` `normal`  
**Params/body:** `id` is the swap-request ObjectId path parameter; no body

Example success response:

```json
{
  "requestId": "665000000000000000000001",
  "status": "completed",
  "completedAt": "2026-10-07T00:00:00.000Z",
  "newGroup": {
    "_id": "665000000000000000000010",
    "groupNumber": 1201,
    "label": "GRP A",
    "major": "CS",
    "semester": 1
  },
  "schedule": {
    "items": [
      {
        "courseCode": "CS 301",
        "courseName": "Algorithms",
        "creditHours": 3,
        "sections": {
          "lecture": null,
          "tutorial": null,
          "lab": null
        }
      }
    ]
  }
}
```

Errors:

- `400` — `"Invalid swap request id."`
- `401` — `"Please log in to continue."` or `"Your session has expired. Please log in again."`
- `403` — `"Only normal students can view swap requests."` (wrong `studentType`)
- `403` — `"You do not have permission to do this."` (wrong role)
- `404` — `"Swap request not found."`
- `409` — `"You cannot complete your own swap request."`
- `409` — `"This swap request is no longer open."`
- `409` — `"This swap request has expired."`
- `409` — `"The swap deadline has passed."`
- `409` — `"Your processed standard schedule was not found."`
- `409` — `"Your standard group is not one of the requested groups."`
- `409` — `"The requester's processed standard schedule was not found."`
- `409` — `"The schedules no longer have matching subjects."`
- `409` — `"You already have an open swap request; withdraw it first."`
- `409` — `"A schedule changed while completing the swap."`

## Req 38 — List my swap requests

**Method:** `GET`  
**Path:** `/api/swap-requests/mine`  
**Allowed caller:** role `student`, `studentType` `normal`  
**Params/body:** optional query parameter `status`; accepted values are
`open`, `completed`, `withdrawn`, and `expired`

Example success response:

```json
[
  {
    "requestId": "665000000000000000000001",
    "role": "submitter",
    "status": "open",
    "expiresAt": "2026-10-15T23:59:59.000Z",
    "createdAt": "2026-10-07T00:00:00.000Z",
    "completedAt": null,
    "currentGroup": {
      "_id": "665000000000000000000010",
      "groupNumber": 1201,
      "label": "GRP A",
      "major": "CS",
      "semester": 1
    },
    "desiredGroups": [],
    "previousGroup": null,
    "newGroup": null
  }
]
```

Errors:

- `400` — `` `Status must be one of: open, completed, withdrawn, expired.` `` (invalid `status`; the actual list is generated from the constants)
- `401` — `"Please log in to continue."` or `"Your session has expired. Please log in again."`
- `403` — `"Only normal students can view swap requests."` (wrong `studentType`)
- `403` — `"You do not have permission to do this."` (wrong role)

Without matching requests, the endpoint returns `200` with `[]`.

## Req 39 — Withdraw my swap request

**Method:** `PATCH`  
**Path:** `/api/swap-requests/:id/withdraw`  
**Allowed caller:** role `student`, `studentType` `normal`  
**Params/body:** `id` is the swap-request ObjectId path parameter; no body

Example success response:

```json
{
  "requestId": "665000000000000000000001",
  "role": "submitter",
  "status": "withdrawn",
  "expiresAt": "2026-10-15T23:59:59.000Z",
  "createdAt": "2026-10-07T00:00:00.000Z",
  "completedAt": null,
  "currentGroup": null,
  "desiredGroups": [],
  "previousGroup": null,
  "newGroup": null
}
```

Errors:

- `400` — `"Invalid swap request id."`
- `401` — `"Please log in to continue."` or `"Your session has expired. Please log in again."`
- `403` — `"Only normal students can view swap requests."` (wrong `studentType`)
- `403` — `"You do not have permission to do this."` (wrong role)
- `404` — `"Swap request not found."`
- `409` — `"This swap request has already been completed."`
- `409` — `"This swap request has already been withdrawn."`
- `409` — `"This swap request has expired."`
- `409` — `"This swap request is no longer open."`

## Req 40 — Create a slot-change request

**Method:** `POST`  
**Path:** `/api/slot-change-requests`  
**Allowed caller:** role `student`, `studentType` `advising`  
**Body:**

```json
{
  "scheduleItemId": "665000000000000000000030",
  "componentType": "lecture",
  "preferenceNote": "Prefer a morning slot."
}
```

`componentType` must be `lecture`, `tutorial`, or `lab`. `preferenceNote` is
optional, trimmed, and limited to 500 characters. Blank notes are omitted.

Example success response (`201`):

```json
{
  "id": "665000000000000000000040",
  "status": "pending",
  "componentType": "lecture",
  "preferenceNote": "Prefer a morning slot.",
  "createdAt": "2026-10-07T00:00:00.000Z",
  "course": {
    "code": "CS 301",
    "name": "Algorithms"
  },
  "currentSlot": {
    "type": "lecture",
    "groupNumber": 1,
    "meetings": [
      {
        "day": "SAT",
        "startTime": "09:00",
        "endTime": "10:30",
        "room": "A101"
      }
    ]
  }
}
```

Errors:

- `400` — `"Component type must be one of: lecture, tutorial, lab"`
- `400` — `"Invalid schedule item id."`
- `400` — `"Preference note must be 500 characters or fewer."`
- `400` — `"No lecture section is assigned to this schedule item."` (the component name varies)
- `401` — `"Please log in to continue."` or `"Your session has expired. Please log in again."`
- `403` — `"You do not have permission to do this."` (wrong role)
- `403` — `"Only advising students can create slot-change requests."` (wrong `studentType`)
- `404` — `"No advising schedule found."`
- `404` — `"Schedule item not found."`
- `409` — `"Your advising schedule is still a draft."`
- `409` — `"Your advising schedule has already been processed."`
- `409` — `"Your advising schedule is not ready for review."`
- `409` — `"The advising deadline has passed."`
- `409` — `"A pending slot-change request already exists for this schedule item and component."`
