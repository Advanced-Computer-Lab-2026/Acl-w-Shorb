// Sprint 3 B4 (Bachleor.md): the topics workbook.
import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { exportFileName, topicExportColumns, topicExportRows, topicsWorkbook } from './bachelorExport.js';

const topic = {
  title: 'Sign Language Recognition', description: 'Recognise signs from video.', majors: ['CS', 'DMET'],
  supervisor: { fullName: 'Dr. Sherif Galal', email: 'sherif.galal@guc.edu.eg' }, coSupervisor: null,
  typeLabel: 'Research', locationLabel: 'GUC Cairo', partner: '', capacity: 2, skills: ['Python', 'OpenCV'],
  recommendedCourses: [{ code: 'DMET 901', name: 'Computer Vision' }], demand: { firstChoice: 3, anywhere: 7 },
  myRank: 2, status: 'open', source: 'catalog', reservedFor: null,
};

test('B4 student columns have My rank; staff columns have status, source and reserved-for', () => {
  const student = topicExportColumns().map((c) => c.header);
  const staff = topicExportColumns({ staff: true }).map((c) => c.header);
  assert.ok(student.includes('My rank') && !student.includes('Status'));
  assert.ok(staff.includes('Status') && staff.includes('Source') && staff.includes('Reserved for') && !staff.includes('My rank'));
  assert.equal(student.at(-1), 'Description', 'the long text is last');
  const [row] = topicExportRows([topic]);
  assert.deepEqual(row.slice(0, 5), ['Sign Language Recognition', 'Dr. Sherif Galal', 'sherif.galal@guc.edu.eg', '', 'CS, DMET']);
  assert.ok(row.includes('DMET 901 Computer Vision') && row.includes(3) && row.includes(7) && row.includes(2));
});

test('B4 the workbook opens in Excel format with a header row and one row per topic', async () => {
  const buffer = await topicsWorkbook([topic, { ...topic, title: 'Second', myRank: null }]);
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(buffer);
  const sheet = book.getWorksheet('Topics');
  assert.equal(sheet.rowCount, 3);
  assert.equal(sheet.getRow(1).getCell(1).value, 'Title');
  assert.equal(sheet.getRow(3).getCell(1).value, 'Second');
  assert.ok(sheet.getRow(1).font.bold);
});

test('B4 file name from the term', () => {
  assert.equal(exportFileName('Spring 2026/2027'), 'bachelor-topics-spring-2026-2027.xlsx');
});
