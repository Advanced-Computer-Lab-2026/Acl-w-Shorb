// R127: CSV export of the filtered extra-hours financial records.
import {
  formatNumericDay, paymentMethodLabel, recordStatus, relevantDate, settlementLabel,
} from '../constants/financialRecords';

// Byte-order mark so Excel opens the UTF-8 file with Arabic names intact.
const BOM = String.fromCharCode(0xfeff);

const columns = [
  'Student name', 'Student ID', 'Request ID', 'Courses', 'Amount', 'Currency',
  'Settlement option', 'Payment method', 'Financial reference',
  'Gateway transaction reference', 'Relevant date (Cairo)', 'Status',
];

function cell(value) {
  const text = String(value ?? '');
  // Spreadsheet apps interpret these prefixes as formulas, even in quoted CSV cells.
  const safe = typeof value !== 'number' && /^\s*[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${safe.replaceAll('"', '""')}"`;
}

function requestId(request) {
  return typeof request === 'string' ? request : request?._id || '';
}

export function financialRecordsCsv(records) {
  const rows = records.map((record) => [
    record.student?.fullName,
    record.student?.studentId,
    requestId(record.extraHoursRequest),
    record.extraHoursRequest?.courses?.map((course) => course.courseCode).filter(Boolean).join(', '),
    record.amount,
    record.currency,
    settlementLabel(record.settlementOption),
    paymentMethodLabel(record.paymentMethod),
    record.reference,
    record.gatewayTransactionId,
    formatNumericDay(relevantDate(record)),
    recordStatus(record.status).label,
  ]);

  return `${BOM}${[columns, ...rows].map((row) => row.map(cell).join(',')).join('\r\n')}\r\n`;
}
