const columns = [
  'Student name', 'Student ID', 'Request ID', 'Courses', 'Amount', 'Currency',
  'Settlement option', 'Payment method', 'Financial reference',
  'Gateway transaction reference', 'Relevant date (Cairo)', 'Status',
];

const cairoDate = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Africa/Cairo',
});

function cell(value) {
  const text = String(value ?? '');
  // Spreadsheet apps interpret these prefixes as formulas, even in quoted CSV cells.
  const safe = typeof value !== 'number' && /^\s*[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${safe.replaceAll('"', '""')}"`;
}

function requestId(request) {
  return typeof request === 'string' ? request : request?._id || '';
}

function relevantDate(record) {
  const raw = record.paidAt || record.confirmedAt || record.createdAt;
  if (!raw) return '';
  const date = new Date(raw);
  return Number.isNaN(date.getTime()) ? '' : cairoDate.format(date);
}

export function financialRecordsCsv(records) {
  const rows = records.map((record) => [
    record.student?.fullName,
    record.student?.studentId,
    requestId(record.extraHoursRequest),
    record.extraHoursRequest?.courses?.map((course) => course.courseCode).filter(Boolean).join(', '),
    record.amount,
    record.currency,
    record.settlementOption === 'defer_to_installment' ? 'Next installment' : 'Pay now',
    record.paymentMethod === 'wallet' ? 'Wallet' : record.paymentMethod === 'gateway' ? 'Payment gateway' : '',
    record.reference,
    record.gatewayTransactionId,
    relevantDate(record),
    record.status,
  ]);

  return `\uFEFF${[columns, ...rows].map((row) => row.map(cell).join(',')).join('\r\n')}\r\n`;
}
