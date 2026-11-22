// R94: the payment receipt / deferred-payment confirmation as a one-page PDF, built without a library
// (same approach as academicHistoryPdf.js). A deferred confirmation is never labelled a paid receipt.
import {
  EXTRA_HOURS_FINANCIAL_STATUS_LABELS,
  EXTRA_HOURS_PAYMENT_METHOD_LABELS,
  EXTRA_HOURS_SETTLEMENT_OPTION_LABELS,
} from '../constants/student.js';

const PAGE_WIDTH = 595;
const PAGE_HEIGHT = 842;
const MARGIN = 48;

const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Cairo' });
const dateTimeFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Cairo' });

export const formatDocDate = (value, withTime = false) => {
  if (!value) return 'Not recorded';
  return (withTime ? dateTimeFormat : dateFormat).format(new Date(value));
};
export const formatDocMoney = (value, currency = 'EGP') => (typeof value === 'number'
  ? `${currency} ${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  : 'Not recorded');

const label = (labels, value) => labels[value] || value || 'Not recorded';

/** The document's content, shared by the on-screen dialog and the PDF. */
export function settlementDocumentContent(doc) {
  const isDeferred = doc.type === 'deferred_payment_confirmation';
  const details = [
    ['Document number', doc.documentNumber || 'Not recorded'],
    ['Issued', formatDocDate(doc.issuedAt, true)],
    ['Reference', doc.reference],
    ['Student', [doc.student?.fullName, doc.student?.studentId].filter(Boolean).join(' · ') || 'Not recorded'],
    ['Academic term', doc.term || 'Not recorded'],
    ['Extra-hours request', doc.requestId],
    ['Settlement option', label(EXTRA_HOURS_SETTLEMENT_OPTION_LABELS, doc.settlementOption)],
    ['Record status', label(EXTRA_HOURS_FINANCIAL_STATUS_LABELS, doc.status)],
  ];
  const settlement = isDeferred
    ? [
      ['Installment', doc.installment?.label || 'Not recorded'],
      ['Installment due date', formatDocDate(doc.installment?.dueDate)],
      ['Amount due', formatDocMoney(doc.amountDue, doc.currency)],
      ['Confirmation date', formatDocDate(doc.confirmationDate, true)],
    ]
    : [
      ['Payment method', label(EXTRA_HOURS_PAYMENT_METHOD_LABELS, doc.paymentMethod)],
      ['Transaction reference', doc.transactionReference || 'Not recorded'],
      ['Paid on', formatDocDate(doc.paidAt, true)],
      ['Amount paid', formatDocMoney(doc.amount, doc.currency)],
    ];
  return {
    title: doc.title,
    note: isDeferred
      ? 'This is a deferred-payment confirmation, not a paid receipt. The amount is due with the installment below.'
      : 'Payment received for the approved extra credit hours below.',
    details,
    settlement,
    settlementTitle: isDeferred ? 'Installment' : 'Payment',
    courses: (doc.courses || []).map((course) => ({
      code: course.courseCode,
      name: course.courseName || '',
      hours: course.creditHours,
      price: formatDocMoney(course.pricePerHour, doc.currency),
      subtotal: formatDocMoney(course.subtotal, doc.currency),
    })),
    total: formatDocMoney(doc.amount, doc.currency),
    totalLabel: isDeferred ? 'Total amount due' : 'Total paid',
    fileName: `${isDeferred ? 'deferred-payment-confirmation' : 'payment-receipt'}-${doc.reference}.pdf`,
  };
}

// PDF strings: Helvetica with WinAnsi; characters outside it become "?".
function pdfText(value) {
  const ascii = String(value ?? '').replace(/[·•]/g, '-').replace(/[–—]/g, '-').replace(/[‘’]/g, "'").replace(/[“”]/g, '"');
  return [...ascii].map((ch) => {
    const code = ch.codePointAt(0);
    return (code <= 0xff ? code : 0x3f).toString(16).padStart(2, '0');
  }).join('').toUpperCase();
}

function fit(value, maxChars) {
  const text = String(value ?? '');
  return text.length > maxChars ? `${text.slice(0, maxChars - 3)}...` : text;
}

// Splits text into lines of at most `maxChars` (words longer than that are kept whole).
export function wrap(value, maxChars) {
  const lines = [];
  String(value ?? '').split(/\s+/).filter(Boolean).forEach((word) => {
    const last = lines[lines.length - 1];
    if (last !== undefined && `${last} ${word}`.length <= maxChars) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  });
  return lines.length ? lines : [''];
}

/** Returns the PDF file as a string (one page). */
export function buildSettlementPdf(doc) {
  const content = settlementDocumentContent(doc);
  const ops = [];
  let y = MARGIN;
  const text = (value, x, top, { size = 10, bold = false, gray = false, right = false } = {}) => {
    const width = String(value).length * size * 0.55;
    const actualX = right ? x - width : x;
    ops.push(`BT /${bold ? 'F2' : 'F1'} ${size} Tf ${gray ? '0.42 0.45 0.50' : '0.07 0.09 0.15'} rg 1 0 0 1 ${actualX.toFixed(2)} ${(PAGE_HEIGHT - top - size).toFixed(2)} Tm <${pdfText(value)}> Tj ET`);
  };
  const rule = (top) => ops.push(`0.82 0.84 0.86 RG 0.7 w ${MARGIN} ${PAGE_HEIGHT - top} m ${PAGE_WIDTH - MARGIN} ${PAGE_HEIGHT - top} l S`);
  const band = (top, height) => ops.push(`0.19 0.18 0.51 rg ${MARGIN} ${PAGE_HEIGHT - top - height} ${PAGE_WIDTH - MARGIN * 2} ${height} re f`);

  band(y, 4); y += 18;
  text('GUC - University Scheduling System', MARGIN, y, { size: 9, gray: true }); y += 18;
  text(content.title, MARGIN, y, { size: 20, bold: true }); y += 30;
  wrap(content.note, 100).forEach((noteLine) => { text(noteLine, MARGIN, y, { size: 9, gray: true }); y += 12; });
  y += 12;

  const pairs = (title, rows) => {
    text(title.toUpperCase(), MARGIN, y, { size: 8, bold: true, gray: true }); y += 14; rule(y); y += 8;
    rows.forEach(([key, value]) => {
      text(key, MARGIN, y, { size: 9, gray: true });
      text(fit(value, 62), MARGIN + 150, y, { size: 10 });
      y += 17;
    });
    y += 10;
  };
  pairs('Details', content.details);
  pairs(content.settlementTitle, content.settlement);

  text('COURSES', MARGIN, y, { size: 8, bold: true, gray: true }); y += 14; rule(y); y += 8;
  const cols = { code: MARGIN, name: MARGIN + 75, hours: MARGIN + 320, price: MARGIN + 410, subtotal: PAGE_WIDTH - MARGIN };
  text('Code', cols.code, y, { size: 8, bold: true }); text('Course', cols.name, y, { size: 8, bold: true });
  text('Hours', cols.hours, y, { size: 8, bold: true, right: true }); text('Price / hour', cols.price, y, { size: 8, bold: true, right: true });
  text('Subtotal', cols.subtotal, y, { size: 8, bold: true, right: true }); y += 16;
  if (!content.courses.length) { text('No course lines recorded.', MARGIN, y, { size: 9, gray: true }); y += 16; }
  content.courses.slice(0, 14).forEach((course) => {
    text(fit(course.code, 14), cols.code, y, { size: 9 });
    text(fit(course.name, 44), cols.name, y, { size: 9 });
    text(String(course.hours ?? ''), cols.hours, y, { size: 9, right: true });
    text(course.price, cols.price, y, { size: 9, right: true });
    text(course.subtotal, cols.subtotal, y, { size: 9, right: true });
    y += 16;
  });
  rule(y + 2); y += 12;
  text(content.totalLabel, MARGIN, y, { size: 11, bold: true });
  text(content.total, PAGE_WIDTH - MARGIN, y, { size: 11, bold: true, right: true });
  text(`Generated ${formatDocDate(new Date(), true)} (Cairo time)`, MARGIN, PAGE_HEIGHT - MARGIN, { size: 7, gray: true });

  const stream = ops.join('\n');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = objects.map((object, index) => {
    const offset = pdf.length;
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return pdf;
}

export function downloadSettlementPdf(doc) {
  const blob = new Blob([buildSettlementPdf(doc)], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = settlementDocumentContent(doc).fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
