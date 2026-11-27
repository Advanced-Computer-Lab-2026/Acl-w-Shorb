const PAGE_WIDTH = 595;
const PAGE_HEIGHT = 842;
const PAGE_MARGIN = 36;
const CONTENT_WIDTH = PAGE_WIDTH - PAGE_MARGIN * 2;
const FOOTER_Y = PAGE_HEIGHT - 30;
const BODY_BOTTOM = FOOTER_Y - 18;

const TAB_DETAILS = {
  completed: {
    title: 'Completed',
    columns: [
      { key: 'code', label: 'COURSE CODE', width: 84 },
      { key: 'name', label: 'COURSE NAME', width: 190 },
      { key: 'creditHours', label: 'CREDITS', width: 53, align: 'center' },
      { key: 'term', label: 'ACADEMIC TERM', width: 130 },
      { key: 'grade', label: 'GRADE', width: 66, align: 'center' },
    ],
  },
  'in-progress': {
    title: 'In progress',
    columns: [
      { key: 'code', label: 'COURSE CODE', width: 96 },
      { key: 'name', label: 'COURSE NAME', width: 345 },
      { key: 'creditHours', label: 'CREDITS', width: 82, align: 'center' },
    ],
  },
  failed: {
    title: 'Failed / To repeat',
    columns: [
      { key: 'code', label: 'COURSE CODE', width: 84 },
      { key: 'name', label: 'COURSE NAME', width: 170 },
      { key: 'creditHours', label: 'CREDITS', width: 52, align: 'center' },
      { key: 'term', label: 'LAST ATTEMPTED', width: 142 },
      { key: 'grade', label: 'GRADE', width: 75, align: 'center' },
    ],
  },
  unattended: {
    title: 'Unattended',
    columns: [
      { key: 'code', label: 'COURSE CODE', width: 84 },
      { key: 'name', label: 'COURSE NAME', width: 170 },
      { key: 'creditHours', label: 'CREDITS', width: 52, align: 'center' },
      { key: 'term', label: 'TERM', width: 142 },
      { key: 'grade', label: 'GRADE', width: 75, align: 'center' },
    ],
  },
  'not-taken': {
    title: 'Not yet taken',
    columns: [
      { key: 'code', label: 'COURSE CODE', width: 82 },
      { key: 'name', label: 'COURSE NAME', width: 145 },
      { key: 'creditHours', label: 'CREDITS', width: 52, align: 'center' },
      { key: 'offeredIn', label: 'OFFERED IN', width: 92 },
      { key: 'prerequisites', label: 'PREREQUISITES', width: 152 },
    ],
  },
};

const WIN_ANSI = new Map([
  ['€', 0x80], ['‚', 0x82], ['ƒ', 0x83], ['„', 0x84], ['…', 0x85], ['†', 0x86],
  ['‡', 0x87], ['ˆ', 0x88], ['‰', 0x89], ['Š', 0x8a], ['‹', 0x8b], ['Œ', 0x8c],
  ['Ž', 0x8e], ['‘', 0x91], ['’', 0x92], ['“', 0x93], ['”', 0x94], ['•', 0x95],
  ['–', 0x96], ['—', 0x97], ['˜', 0x98], ['™', 0x99], ['š', 0x9a], ['›', 0x9b],
  ['œ', 0x9c], ['ž', 0x9e], ['Ÿ', 0x9f],
]);

function toWinAnsiHex(value) {
  return [...String(value ?? '')]
    .map((character) => {
      const code = character.codePointAt(0);
      if (code <= 0x7f || (code >= 0xa0 && code <= 0xff)) return code.toString(16).padStart(2, '0');
      return (WIN_ANSI.get(character) ?? 0x3f).toString(16).padStart(2, '0');
    })
    .join('')
    .toUpperCase();
}

function color(hex) {
  const value = hex.replace('#', '');
  return [0, 2, 4].map((offset) => (parseInt(value.slice(offset, offset + 2), 16) / 255).toFixed(3)).join(' ');
}

function asText(value) {
  if (Array.isArray(value)) return value.join(', ');
  if (value === undefined || value === null) return '—';
  if (value === '') return '';
  return String(value);
}

function wrapText(value, maxChars) {
  const words = asText(value).split(/\s+/).filter(Boolean);
  if (!words.length) return [''];
  const lines = [];
  let line = '';
  words.forEach((word) => {
    let remaining = word;
    while (remaining.length > maxChars) {
      if (line) {
        lines.push(line);
        line = '';
      }
      lines.push(remaining.slice(0, maxChars));
      remaining = remaining.slice(maxChars);
    }
    if (!remaining) return;
    if (!line) line = remaining;
    else if (`${line} ${remaining}`.length <= maxChars) line += ` ${remaining}`;
    else {
      lines.push(line);
      line = remaining;
    }
  });
  if (line) lines.push(line);
  return lines.length ? lines : [''];
}

function termGroups(courses, semesterSummaries = []) {
  const summaries = new Map(semesterSummaries.map((item) => [`${item.academicYear}-${item.season}`, item]));
  const groups = new Map();
  courses.forEach((course) => {
    const attemptType = course.attemptType || 'regular';
    const key = `${course.academicYear || course.term || 'unknown'}-${course.season || ''}-${attemptType}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(course);
  });
  return [...groups.entries()].map(([key, rows]) => {
    const course = rows[0];
    const summaryKey = `${course.academicYear}-${course.season}`;
    return {
      key,
      title: course.term || 'Term not available',
      rows,
      summary: (course.attemptType || 'regular') === 'regular' ? summaries.get(summaryKey) : undefined,
    };
  });
}

function recommendedGroups(courses = []) {
  const groups = new Map();
  courses.forEach((course) => {
    const semester = course.recommendedSemester;
    if (!groups.has(semester)) groups.set(semester, []);
    groups.get(semester).push(course);
  });
  return [...groups.entries()]
    .sort(([left], [right]) => Number(left) - Number(right))
    .map(([semester, rows]) => ({ title: `Recommended semester ${semester}`, rows }));
}

function serializePdf(pages) {
  const objects = [];
  const addObject = (contents) => {
    objects.push(contents);
    return objects.length;
  };

  const catalogId = addObject('');
  const pagesId = addObject('');
  const regularFontId = addObject('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const boldFontId = addObject('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  const pageIds = [];

  pages.forEach((commands) => {
    const stream = commands.join('\n');
    const contentId = addObject(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    const pageId = addObject('');
    pageIds.push(pageId);
    objects[pageId - 1] = `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] /Resources << /Font << /F1 ${regularFontId} 0 R /F2 ${boldFontId} 0 R >> >> /Contents ${contentId} 0 R >>`;
  });

  objects[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
  objects[pagesId - 1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;

  let pdf = '%PDF-1.4\n%AcademicHistory\n';
  const offsets = [0];
  objects.forEach((object, index) => {
    offsets.push(pdf.length);
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  offsets.slice(1).forEach((offset) => { pdf += `${String(offset).padStart(10, '0')} 00000 n \n`; });
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return new Blob([pdf], { type: 'application/pdf' });
}

// scope (optional): what part of the tab is shown, e.g. "Academic year 2024/2025" (Req 55, 56).
export function downloadAcademicHistoryPdf({ history, tabId, scope }) {
  const tab = TAB_DETAILS[tabId];
  if (!tab || !history?.student) throw new Error('Academic history is not ready to export.');
  const heading = scope ? `${tab.title} · ${scope}` : tab.title;

  const records = {
    completed: history.completed || [],
    'in-progress': history.inProgress || [],
    failed: history.failed || [],
    unattended: history.unattended || [],
    'not-taken': history.notTaken || [],
  }[tabId];

  const groups = tabId === 'completed'
    ? termGroups(records, history.semesterSummaries)
    : tabId === 'in-progress'
      ? termGroups(records)
      : tabId === 'not-taken'
        ? recommendedGroups(records)
        : [{ title: '', rows: records }];

  const pages = [];
  let commands;
  let y;
  let pageNumber = 0;

  const text = (value, x, top, options = {}) => {
    const { size = 9, fill = '#374151', bold = false, align = 'left' } = options;
    const string = asText(value);
    const estimatedWidth = string.length * size * 0.5;
    const actualX = align === 'center' ? x - estimatedWidth / 2 : align === 'right' ? x - estimatedWidth : x;
    const baseline = PAGE_HEIGHT - top - size;
    commands.push(`BT /${bold ? 'F2' : 'F1'} ${size} Tf ${color(fill)} rg 1 0 0 1 ${actualX.toFixed(2)} ${baseline.toFixed(2)} Tm <${toWinAnsiHex(string)}> Tj ET`);
  };

  const rect = (x, top, width, height, fill) => {
    commands.push(`${color(fill)} rg ${x} ${PAGE_HEIGHT - top - height} ${width} ${height} re f`);
  };

  const line = (x1, top1, x2, top2, stroke = '#E5E7EB', width = 0.7) => {
    commands.push(`${color(stroke)} RG ${width} w ${x1} ${PAGE_HEIGHT - top1} m ${x2} ${PAGE_HEIGHT - top2} l S`);
  };

  const footer = () => {
    line(PAGE_MARGIN, FOOTER_Y - 9, PAGE_WIDTH - PAGE_MARGIN, FOOTER_Y - 9, '#D1D5DB');
    text('ACADEMIC HISTORY', PAGE_MARGIN, FOOTER_Y, { size: 7, fill: '#6B7280', bold: true });
    text(`PAGE ${pageNumber}`, PAGE_WIDTH - PAGE_MARGIN, FOOTER_Y, { size: 7, fill: '#6B7280', align: 'right' });
  };

  const startPage = ({ firstPage = false } = {}) => {
    if (commands) footer();
    commands = [];
    pages.push(commands);
    pageNumber += 1;

    if (firstPage) {
      rect(0, 0, PAGE_WIDTH, 62, '#312E81');
      rect(0, 60, PAGE_WIDTH, 2, '#818CF8');
      text('ACADEMIC HISTORY', PAGE_MARGIN, 14, { size: 17, fill: '#FFFFFF', bold: true });
      text(heading.toUpperCase(), PAGE_MARGIN, 39, { size: 8, fill: '#C7D2FE', bold: true });
      text(new Date().toLocaleDateString('en-GB'), PAGE_WIDTH - PAGE_MARGIN, 23, { size: 8, fill: '#E0E7FF', align: 'right' });

      const student = history.student;
      const summaryItems = [
        ['STUDENT', student.name],
        ['STUDENT ID', student.id],
        ['MAJOR', student.major],
        ['ADVISOR', student.assignedAdvisor],
        ['GPA', student.gpa == null ? String.fromCharCode(0x2014) : Number(student.gpa).toFixed(2)],
        ['COMPLETED HOURS', student.completedHours],
        ['CURRENT SEMESTER', student.currentSemester],
      ];
      const summaryTop = 76;
      const gap = 8;
      const cardWidth = (CONTENT_WIDTH - gap * 3) / 4;
      summaryItems.forEach(([label, value], index) => {
        const row = index < 4 ? 0 : 1;
        const column = row === 0 ? index : index - 4;
        const left = PAGE_MARGIN + column * (cardWidth + gap);
        const top = summaryTop + row * 44;
        rect(left, top, cardWidth, 37, '#F3F4F6');
        text(label, left + 8, top + 6, { size: 6, fill: '#6B7280', bold: true });
        text(value ?? String.fromCharCode(0x2014), left + 8, top + 19, { size: 8.5, fill: '#111827', bold: true });
      });

      y = 177;
      rect(PAGE_MARGIN, y, CONTENT_WIDTH, 28, '#EEF2FF');
      text(heading, PAGE_MARGIN + 10, y + 6, { size: 12, fill: '#312E81', bold: true });
      text(`${records.length} ${records.length === 1 ? 'record' : 'records'}`, PAGE_WIDTH - PAGE_MARGIN - 10, y + 9, { size: 7.5, fill: '#4B5563', align: 'right' });
      y += 38;
    } else {
      rect(0, 0, PAGE_WIDTH, 52, '#312E81');
      rect(0, 50, PAGE_WIDTH, 2, '#818CF8');
      text('ACADEMIC HISTORY', PAGE_MARGIN, 10, { size: 13, fill: '#FFFFFF', bold: true });
      text(`${tab.title.toUpperCase()} - CONTINUED`, PAGE_MARGIN, 31, { size: 7.5, fill: '#C7D2FE', bold: true });
      y = 68;
    }
  };

  const drawColumnHeader = () => {
    rect(PAGE_MARGIN, y, CONTENT_WIDTH, 24, '#F9FAFB');
    let x = PAGE_MARGIN;
    tab.columns.forEach((column) => {
      const tx = column.align === 'center' ? x + column.width / 2 : x + 8;
      text(column.label, tx, y + 7, { size: 7, fill: '#6B7280', bold: true, align: column.align || 'left' });
      x += column.width;
    });
    line(PAGE_MARGIN, y + 24, PAGE_WIDTH - PAGE_MARGIN, y + 24, '#D1D5DB');
    y += 24;
  };

  const drawGroupHeader = (title) => {
    rect(PAGE_MARGIN, y, CONTENT_WIDTH, 24, '#E0E7FF');
    text(title, PAGE_MARGIN + 9, y + 6, { size: 9, fill: '#312E81', bold: true });
    y += 24;
  };

  const drawRow = (row) => {
    const cellLines = tab.columns.map((column) => {
      const maxChars = Math.max(8, Math.floor((column.width - 16) / 4.7));
      return wrapText(row[column.key], maxChars);
    });
    const rowHeight = Math.max(30, Math.max(...cellLines.map((lines) => lines.length)) * 12 + 14);
    if (y + rowHeight > BODY_BOTTOM) {
      startPage();
      const previousGroup = groups.find((group) => group.rows.includes(row));
      drawGroupHeader(`${previousGroup?.title || tab.title} (continued)`);
      drawColumnHeader();
    }
    if ((groups.findIndex((group) => group.rows.includes(row)) + rowIndex(row, groups)) % 2 === 1) {
      rect(PAGE_MARGIN, y, CONTENT_WIDTH, rowHeight, '#FAFAFB');
    }
    let x = PAGE_MARGIN;
    tab.columns.forEach((column, index) => {
      const lines = cellLines[index];
      const textX = column.align === 'center' ? x + column.width / 2 : x + 8;
      lines.forEach((entry, lineIndex) => text(entry, textX, y + 7 + lineIndex * 12, {
        size: 8.5,
        fill: '#1F2937',
        bold: column.key === 'grade' && ['failed', 'unattended'].includes(row.result),
        align: column.align || 'left',
      }));
      x += column.width;
    });
    line(PAGE_MARGIN, y + rowHeight, PAGE_WIDTH - PAGE_MARGIN, y + rowHeight);
    y += rowHeight;
  };

  const rowIndex = (row, groupList) => {
    const group = groupList.find((item) => item.rows.includes(row));
    return group ? group.rows.indexOf(row) : 0;
  };

  startPage({ firstPage: true });
  if (!records.length) {
    rect(PAGE_MARGIN, y + 12, CONTENT_WIDTH, 78, '#F9FAFB');
    text('NO COURSE RECORDS', PAGE_WIDTH / 2, y + 30, { size: 10, fill: '#374151', bold: true, align: 'center' });
    text(`There are no ${tab.title.toLowerCase()} course records for this student.`, PAGE_WIDTH / 2, y + 51, { size: 8.5, fill: '#6B7280', align: 'center' });
  } else {
    groups.forEach((group) => {
      if (y + 48 > BODY_BOTTOM) startPage();
      if (group.title) drawGroupHeader(group.title);
      drawColumnHeader();
      group.rows.forEach((row) => drawRow(row));

      if (tabId === 'completed') {
        const earnedCredits = group.rows.reduce((total, course) => (
          course.result === 'passed' ? total + (Number(course.creditHours) || 0) : total
        ), 0);
        const summary = group.summary;
        const summaryHeight = 26;
        if (y + summaryHeight > BODY_BOTTOM) {
          startPage();
          drawGroupHeader(`${group.title} summary`);
        }
        rect(PAGE_MARGIN, y, CONTENT_WIDTH, summaryHeight, '#F3F4F6');
        text('SEMESTER GPA', PAGE_WIDTH - PAGE_MARGIN - 236, y + 8, { size: 7, fill: '#6B7280', bold: true });
        text(summary?.gpa == null ? '—' : Number(summary.gpa).toFixed(2), PAGE_WIDTH - PAGE_MARGIN - 162, y + 7, { size: 9, fill: '#111827', bold: true });
        text('TOTAL CREDITS', PAGE_WIDTH - PAGE_MARGIN - 120, y + 8, { size: 7, fill: '#6B7280', bold: true });
        text(summary?.totalCredits ?? earnedCredits, PAGE_WIDTH - PAGE_MARGIN - 10, y + 7, { size: 9, fill: '#111827', bold: true, align: 'right' });
        y += summaryHeight + 9;
      } else {
        y += 9;
      }
    });
  }

  footer();
  const blob = serializePdf(pages);
  const slug = String(history.student.name || 'student').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'student';
  const tabSlug = tabId.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${slug}-${tabSlug}-academic-history.pdf`;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
