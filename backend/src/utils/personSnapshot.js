/**
 * Frozen copy of a person for every personSnapshotSchema field (models/_shared.js), e.g.
 * Schedule.processedBy, ScheduleActivity.actor or a request's studentSnapshot. It keeps history
 * readable after a user is renamed or an advisor is removed (Req 12, 123).
 *   schedule.processedBy = personSnapshot(req.user);
 */
export default function personSnapshot(user) {
  if (!user) return undefined;
  return {
    user: user._id,
    fullName: user.fullName,
    email: user.email,
    role: user.role,
    ...(user.studentId ? { studentId: user.studentId } : {}),
  };
}
