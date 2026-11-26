// Reqs 22, 23, 25, 26, 27: Administrator manages course offerings and their lecture, tutorial and lab slots.
// All rules live in services/courseOfferingService.js so later features (Req 24, 75–79) can reuse them.
import * as offerings from '../services/courseOfferingService.js';

// Express 5 leaves req.body undefined when no JSON is sent.
const bodyOf = (req) => req.body ?? {};

// GET /api/course-offerings/terms  → academic terms to pick from (Req 23)
export async function listTerms(req, res) {
  res.json(await offerings.listTerms());
}

// GET /api/course-offerings/instructors  → active doctors and TAs that can teach slots (Req 22, 25)
export async function listInstructors(req, res) {
  res.json({ instructors: await offerings.listInstructorAccounts() });
}

// GET /api/course-offerings?term=&status=&search=&major=&semester=  (Req 23; term defaults to the current term)
export async function listOfferings(req, res) {
  res.json(await offerings.listOfferings(req.query));
}

// POST /api/course-offerings/duplicate/preview  { sourceTerm, targetTerm } (Req 24)
export async function previewDuplicate(req, res) {
  res.json(await offerings.previewDuplicateOfferings(req.body ?? {}));
}

// POST /api/course-offerings/duplicate  { sourceTerm, targetTerm } (Req 24)
export async function duplicate(req, res) {
  res.json(await offerings.duplicateOfferings(req.body ?? {}, req.user));
}

// GET /api/course-offerings/:id  → offering with every slot and its remaining capacity (Req 23)
export async function getOffering(req, res) {
  res.json({ offering: await offerings.getOfferingDetails(req.params.id) });
}

// POST /api/course-offerings  { term, course | courseCode, instructors?: [{ instructorId }], eligibleGroups?, sections? }  (Req 22)
export async function createOffering(req, res) {
  const offering = await offerings.createOffering(bodyOf(req), req.user);
  res.status(201).json({ message: `${offering.courseCode} offering was created as an unpublished draft`, offering });
}

// PATCH /api/course-offerings/:id  { instructors?, eligibleGroups?, removeTaughtSlots? }  (Req 25)
// removeTaughtSlots (drafts only): also delete the slots taught by the instructors being removed.
export async function updateOffering(req, res) {
  const { removedSlots, ...offering } = await offerings.updateOffering(req.params.id, bodyOf(req), req.user);
  const message = removedSlots?.length
    ? `${offering.courseCode} offering was updated; ${removedSlots.join(', ')} ${removedSlots.length === 1 ? 'was' : 'were'} deleted`
    : `${offering.courseCode} offering was updated`;
  res.json({ message, offering });
}

// DELETE /api/course-offerings/:id  (Req 26)
export async function deleteOffering(req, res) {
  res.json(await offerings.deleteOffering(req.params.id));
}

// POST /api/course-offerings/:id/sections  { type, groupNumber?, label?, meetings, instructor: { instructorId }, capacity }  (Req 22)
export async function addSection(req, res) {
  const section = await offerings.addSection(req.params.id, bodyOf(req), req.user);
  res.status(201).json({ message: 'Slot was added', section });
}

// PATCH /api/course-offerings/:id/sections/:sectionId  { groupNumber?, label?, meetings?, instructor?, capacity? }  (Req 25)
export async function updateSection(req, res) {
  const section = await offerings.updateSection(req.params.id, req.params.sectionId, bodyOf(req), req.user);
  res.json({ message: 'Slot was updated', section });
}

// DELETE /api/course-offerings/:id/sections/:sectionId  (Req 26)
export async function deleteSection(req, res) {
  res.json(await offerings.deleteSection(req.params.id, req.params.sectionId, req.user));
}

// POST /api/course-offerings/:id/publish | /unpublish  (Req 27)
export async function publishOffering(req, res) {
  const { offering } = await offerings.setPublished(req.params.id, true, req.user);
  res.json({ message: `${offering.courseCode} is published and can now be used in schedules`, offering });
}

export async function unpublishOffering(req, res) {
  const { offering, note } = await offerings.setPublished(req.params.id, false, req.user);
  res.json({ message: `${offering.courseCode} is unpublished and back to draft${note ? `. ${note}` : ''}`, offering });
}

// POST /api/course-offerings/publish | /unpublish  { term, offeringIds? }  → every draft / published one when omitted (Req 27)
export async function publishForTerm(req, res) {
  res.json(await offerings.setPublishedForTerm(bodyOf(req), true, req.user));
}

export async function unpublishForTerm(req, res) {
  res.json(await offerings.setPublishedForTerm(bodyOf(req), false, req.user));
}
