// Modular configuration for class periods by major.
export const MAJOR_PERIOD_CONFIGS = {
  engineering: {
    id: 'engineering',
    name: 'Engineering Major',
    periods: [
      { id: 'P1', title: '1st Period', startTime: '08:15', endTime: '09:45' },
      { id: 'P2', title: '2nd Period', startTime: '10:00', endTime: '11:30' },
      { id: 'P3', title: '3rd Period', startTime: '11:45', endTime: '13:15' },
      { id: 'P4', title: '4th Period', startTime: '13:45', endTime: '15:15' },
      { id: 'P5', title: '5th Period', startTime: '15:45', endTime: '17:15' },
    ],
  },
  management: {
    id: 'management',
    name: 'Management Major',
    periods: [
      { id: 'P1', title: '1st Period', startTime: '08:30', endTime: '10:00' },
      { id: 'P2', title: '2nd Period', startTime: '10:15', endTime: '11:45' },
      { id: 'P3', title: '3rd Period', startTime: '12:00', endTime: '13:30' },
      { id: 'P4', title: '4th Period', startTime: '14:00', endTime: '15:30' },
      { id: 'P5', title: '5th Period', startTime: '15:45', endTime: '17:15' },
    ],
  },
};

export const DEFAULT_SCHEDULE_CONFIG = MAJOR_PERIOD_CONFIGS.engineering;

function toMinutes(time) {
  if (!time) return 0;
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

export function schedulePeriodForTime(startTime, periods = DEFAULT_SCHEDULE_CONFIG.periods) {
  const start = toMinutes(startTime);
  return periods.find((period) => {
    const periodStart = toMinutes(period.startTime);
    return Math.abs(start - periodStart) <= 15 || (start >= periodStart && start < toMinutes(period.endTime));
  });
}
