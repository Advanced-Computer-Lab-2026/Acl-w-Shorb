/**
 * Sprint 3 B4 (Bachleor.md): topics as an .xlsx workbook (exceljs). Students export what they can see with their
 * filters (with their own rank); staff also get each topic's status and source.
 */
import ExcelJS from 'exceljs';

const majorsText = (majors = []) => majors.join(', ');

/** Column definitions: header, width, value(topic). `staff` adds status / source / reserved-for. */
export function topicExportColumns({ staff = false } = {}) {
  return [
    { header: 'Title', width: 42, value: (t) => t.title },
    { header: 'Supervisor', width: 26, value: (t) => t.supervisor?.fullName || '' },
    { header: 'Supervisor email', width: 30, value: (t) => t.supervisor?.email || '' },
    { header: 'Co-supervisor', width: 26, value: (t) => t.coSupervisor?.fullName || '' },
    { header: 'Majors', width: 12, value: (t) => majorsText(t.majors) },
    { header: 'Type', width: 14, value: (t) => t.typeLabel },
    { header: 'Location', width: 14, value: (t) => t.locationLabel },
    { header: 'Partner', width: 24, value: (t) => t.partner || '' },
    { header: 'Seats', width: 8, value: (t) => t.capacity },
    { header: 'Skills', width: 30, value: (t) => (t.skills || []).join(', ') },
    { header: 'Recommended courses', width: 34, value: (t) => (t.recommendedCourses || []).map((c) => `${c.code} ${c.name}`).join('; ') },
    { header: 'Ranked #1 by', width: 13, value: (t) => t.demand?.firstChoice ?? 0 },
    { header: 'Ranked by', width: 11, value: (t) => t.demand?.anywhere ?? 0 },
    ...(staff ? [
      { header: 'Status', width: 12, value: (t) => t.status },
      { header: 'Source', width: 12, value: (t) => (t.source === 'proposal' ? 'Student proposal' : 'Catalogue') },
      { header: 'Reserved for', width: 26, value: (t) => (t.reservedFor ? `${t.reservedFor.fullName} (${t.reservedFor.studentId})` : '') },
    ] : [
      { header: 'My rank', width: 9, value: (t) => t.myRank ?? '' },
    ]),
    { header: 'Description', width: 80, value: (t) => t.description },
  ];
}

/** Rows as plain arrays (tested without building a workbook). */
export const topicExportRows = (topics, options) => {
  const columns = topicExportColumns(options);
  return topics.map((t) => columns.map((c) => c.value(t)));
};

/** A Buffer holding the .xlsx: one "Topics" sheet, bold frozen header, filters on every column. */
export async function topicsWorkbook(topics, { staff = false, title } = {}) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'GUC Compass';
  workbook.created = new Date();
  const sheet = workbook.addWorksheet('Topics', { views: [{ state: 'frozen', ySplit: 1 }] });
  const columns = topicExportColumns({ staff });
  sheet.columns = columns.map((c) => ({ header: c.header, width: c.width }));
  topicExportRows(topics, { staff }).forEach((row) => sheet.addRow(row));
  sheet.getRow(1).font = { bold: true };
  sheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE8EAF6' } };
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } };
  sheet.getColumn(columns.length).alignment = { wrapText: true, vertical: 'top' };
  if (title) workbook.title = title;
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

/** "Spring 2026/2027" -> bachelor-topics-spring-2026-2027.xlsx */
export const exportFileName = (termName) => `bachelor-topics-${String(termName || 'cycle').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}.xlsx`;

export const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
