import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSettlementPdf, settlementDocumentContent, wrap } from './settlementDocumentPdf.js';

const courses = [{ courseCode: 'CSEN 502', courseName: 'Theory of Computation', creditHours: 6, pricePerHour: 800, subtotal: 4800 }];
const receipt = {
  type: 'payment_receipt', title: 'Payment receipt', isPaidReceipt: true, documentNumber: 'RCPT-2026-1',
  issuedAt: '2026-11-21T10:00:00Z', reference: 'TXN-2026-ABC', student: { fullName: 'Sara Ali', studentId: '58-1' },
  requestId: 'r1', term: 'Winter 2026/2027', courses, requestedHours: 6, amount: 4800, currency: 'EGP', status: 'succeeded',
  settlementOption: 'pay_now', paymentMethod: 'gateway', transactionReference: 'SANDBOX-123', paidAt: '2026-11-21T10:00:00Z',
};
const confirmation = {
  type: 'deferred_payment_confirmation', title: 'Deferred-payment confirmation', isPaidReceipt: false, documentNumber: 'DEF-CNF-1',
  issuedAt: '2026-11-21T10:00:00Z', reference: 'DEF-2026-XYZ', student: { fullName: 'Sara Ali', studentId: '58-1' },
  requestId: 'r2', term: 'Winter 2026/2027', courses, amount: 4800, currency: 'EGP', status: 'outstanding',
  settlementOption: 'defer_to_installment', amountDue: 4800,
  installment: { label: 'Spring 2027 installment', dueDate: '2027-02-01T00:00:00Z' }, confirmationDate: '2026-11-21T10:00:00Z',
};
const valueOf = (rows, key) => rows.find(([k]) => k === key)?.[1];

test('R94: a receipt shows the payment method and transaction reference', () => {
  const content = settlementDocumentContent(receipt);
  assert.equal(content.title, 'Payment receipt');
  assert.equal(valueOf(content.settlement, 'Payment method'), 'Sandbox payment gateway');
  assert.equal(valueOf(content.settlement, 'Transaction reference'), 'SANDBOX-123');
  assert.equal(valueOf(content.settlement, 'Amount paid'), 'EGP 4,800.00');
  assert.equal(content.totalLabel, 'Total paid');
  assert.equal(content.fileName, 'payment-receipt-TXN-2026-ABC.pdf');
});

test('R94: a deferred confirmation shows installment, amount due and date, and is not a receipt', () => {
  const content = settlementDocumentContent(confirmation);
  assert.equal(valueOf(content.settlement, 'Installment'), 'Spring 2027 installment');
  assert.equal(valueOf(content.settlement, 'Installment due date'), '1 Feb 2027');
  assert.equal(valueOf(content.settlement, 'Amount due'), 'EGP 4,800.00');
  assert.ok(valueOf(content.settlement, 'Confirmation date').includes('2026'));
  assert.match(content.note, /not a paid receipt/);
  assert.equal(content.totalLabel, 'Total amount due');
  assert.doesNotMatch(content.title + content.fileName, /receipt/i);
  assert.equal(valueOf(content.settlement, 'Payment method'), undefined);
});

test('missing values say "Not recorded" instead of inventing data', () => {
  const content = settlementDocumentContent({ ...receipt, documentNumber: null, transactionReference: null, paidAt: null, student: null });
  assert.equal(valueOf(content.details, 'Document number'), 'Not recorded');
  assert.equal(valueOf(content.details, 'Student'), 'Not recorded');
  assert.equal(valueOf(content.settlement, 'Paid on'), 'Not recorded');
});

test('the PDF is a valid one-page file containing the document text', () => {
  const pdf = buildSettlementPdf(confirmation);
  assert.ok(pdf.startsWith('%PDF-1.4'));
  assert.ok(pdf.trimEnd().endsWith('%%EOF'));
  assert.match(pdf, /\/Count 1/);
  const hex = (s) => [...s].map((c) => c.charCodeAt(0).toString(16).padStart(2, '0')).join('').toUpperCase();
  assert.ok(pdf.includes(hex('Deferred-payment confirmation')));
  assert.ok(pdf.includes(hex('Spring 2027 installment')));
  // R94: the "not a paid receipt" note is printed in full, never cut off.
  const note = settlementDocumentContent(confirmation).note;
  assert.match(note, /not a paid receipt/);
  for (const line of wrap(note, 100)) assert.ok(pdf.includes(hex(line)), line);
  // The xref offset points at the xref table.
  const start = Number(pdf.match(/startxref\n(\d+)/)[1]);
  assert.equal(pdf.slice(start, start + 4), 'xref');
});

test('wrap keeps every word and respects the line length', () => {
  const lines = wrap('This is a deferred-payment confirmation, not a paid receipt. The amount is due with the installment below.', 40);
  assert.ok(lines.every((line) => line.length <= 40));
  assert.equal(lines.join(' '), 'This is a deferred-payment confirmation, not a paid receipt. The amount is due with the installment below.');
  assert.deepEqual(wrap('', 10), ['']);
});
