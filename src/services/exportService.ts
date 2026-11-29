import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import {
  AttainmentCalculationResult,
  Student,
  StudentMarkRecord,
  SubjectConfig,
  SystemSettings,
} from '../types/academic';

export function exportRowsToCsv(filename: string, headers: string[], rows: (string | number | null)[][]) {
  const escape = (val: string | number | null) => {
    if (val === null || val === undefined) return '';
    const str = String(val);
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

export function exportWorkbookToXlsx(
  filename: string,
  sheets: Array<{ name: string; rows: Record<string, string | number | null>[] }>
) {
  const wb = XLSX.utils.book_new();
  for (const sheet of sheets) {
    const ws = XLSX.utils.json_to_sheet(sheet.rows);
    const safeName = sheet.name.replace(/[\\/?*[\]]/g, '').slice(0, 31) || 'Sheet1';
    XLSX.utils.book_append_sheet(wb, ws, safeName);
  }
  XLSX.writeFile(wb, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
}

export async function parseSpreadsheetFile(
  file: File
): Promise<Record<string, string | number | null>[]> {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array' });
  const firstSheetName = wb.SheetNames[0];
  if (!firstSheetName) return [];
  const ws = wb.Sheets[firstSheetName];
  return XLSX.utils.sheet_to_json<Record<string, string | number | null>>(ws, {
    defval: null,
  });
}

export function exportSubjectPdfReport(params: {
  subject: SubjectConfig;
  settings: SystemSettings | null;
  students: Student[];
  marks: StudentMarkRecord[];
  calc: AttainmentCalculationResult;
}) {
  const { subject, settings, students, marks, calc } = params;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const college = settings?.collegeName || 'SEA College of Engineering and Technology';
  const dept = settings?.department || 'Computer Science & Engineering';

  // Institutional Header
  doc.setFillColor(15, 41, 82);
  doc.rect(0, 0, 210, 28, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14);
  doc.setFont('helvetica', 'bold');
  doc.text(college.toUpperCase(), 14, 11);
  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  doc.text(`Department of ${dept}  |  CO–PO–PSO Attainment Report`, 14, 18);
  doc.text(`Generated: ${new Date().toLocaleString()}`, 14, 24);

  // Subject Metadata Block
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(10);
  const metaRows = [
    ['Subject', `${subject.name} (${subject.code})`, 'Semester / Group', `${subject.semester} · ${subject.studentGroup || 'D Section'}`],
    ['Academic Year', subject.academicYear, 'Assigned Faculty', subject.assignedTeacherName || 'Unassigned'],
    ['Formula Used', calc.formulaUsed, 'Config Version', `v${subject.configVersion}`],
  ];
  autoTable(doc, {
    startY: 32,
    body: metaRows,
    theme: 'grid',
    styles: { fontSize: 8.5, cellPadding: 2.5 },
    columnStyles: {
      0: { fontStyle: 'bold', fillColor: [241, 245, 249], cellWidth: 28 },
      1: { cellWidth: 68 },
      2: { fontStyle: 'bold', fillColor: [241, 245, 249], cellWidth: 32 },
      3: { cellWidth: 54 },
    },
  });

  // 1. Question-wise Attainment Table
  let currentY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('1. Question-wise Direct Attainment', 14, currentY);

  autoTable(doc, {
    startY: currentY + 2,
    head: [['Assessment', 'Question', 'Max', 'CO(s)', 'Attempted', 'Qualified', '%', 'Level']],
    body: calc.questionResults.map((q) => [
      q.assessmentCategory,
      q.questionNo,
      q.maxMarks,
      q.coAllocations.map((a) => `${a.coCode}(${a.allocatedMax})`).join(', '),
      q.enteredCount,
      q.meetingThresholdCount,
      q.attainmentPct !== null ? `${q.attainmentPct.toFixed(2)}%` : 'NULL',
      q.level !== null ? q.level : 'Pending',
    ]),
    styles: { fontSize: 8, cellPadding: 2 },
    headStyles: { fillColor: [29, 78, 216] },
  });

  // 2. CO Attainment Table
  currentY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
  doc.setFont('helvetica', 'bold');
  doc.text('2. Course Outcome (CO) & Final CO Attainment', 14, currentY);

  autoTable(doc, {
    startY: currentY + 2,
    head: [['CO', 'Internal Lvl', 'External Lvl', 'Direct Lvl', 'Indirect Lvl', 'Final CO', 'Status']],
    body: calc.coResults.map((c) => [
      c.coCode,
      c.internalLevel !== null ? c.internalLevel.toFixed(2) : 'Pending',
      c.externalLevel !== null ? c.externalLevel.toFixed(2) : 'Pending',
      c.directLevel !== null ? c.directLevel.toFixed(2) : 'Pending',
      c.indirectLevel !== null ? c.indirectLevel.toFixed(2) : '—',
      c.finalCoLevel !== null ? c.finalCoLevel.toFixed(2) : 'Incomplete',
      c.completionStatus,
    ]),
    styles: { fontSize: 8.5, cellPadding: 2.2 },
    headStyles: { fillColor: [15, 41, 82] },
  });

  // 3. PO & PSO Tables
  currentY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
  if (currentY > 235) {
    doc.addPage();
    currentY = 16;
  }
  doc.setFont('helvetica', 'bold');
  doc.text('3. PO & PSO Attainment Summary (Weighted Σ(M×CO) / ΣM)', 14, currentY);

  const poPsoRows = [
    ...calc.poResults.map((p) => [
      p.code,
      p.title,
      p.mappedCos.map((m) => `${m.coCode}(${m.mappingLevel})`).join(', ') || '—',
      p.weightedSum !== null && p.weightedSum !== undefined ? p.weightedSum.toFixed(2) : '—',
      p.mappingWeightSum !== null && p.mappingWeightSum !== undefined ? String(p.mappingWeightSum) : '—',
      p.attainmentValue !== null ? p.attainmentValue.toFixed(2) : 'N/A',
    ]),
    ...calc.psoResults.map((p) => [
      p.code,
      p.title.slice(0, 40),
      p.mappedCos.map((m) => `${m.coCode}(${m.mappingLevel})`).join(', ') || '—',
      p.weightedSum !== null && p.weightedSum !== undefined ? p.weightedSum.toFixed(2) : '—',
      p.mappingWeightSum !== null && p.mappingWeightSum !== undefined ? String(p.mappingWeightSum) : '—',
      p.attainmentValue !== null ? p.attainmentValue.toFixed(2) : 'N/A',
    ]),
  ];

  autoTable(doc, {
    startY: currentY + 2,
    head: [['Outcome', 'Title', 'Mapped COs', 'Σ(M×CO)', 'Σ(M)', 'Attainment (0–3)']],
    body: poPsoRows,
    styles: { fontSize: 8, cellPadding: 2 },
    headStyles: { fillColor: [13, 148, 136] },
  });

  // 4. Student Marks Snapshot (Page 2+)
  const activeStudents = students.filter((s) => s.status !== 'ARCHIVED');
  const activeAssessments = subject.assessments.filter(
    (a) => String(a.category).toUpperCase() !== 'IA3' && a.id.toLowerCase() !== 'ia3'
  );
  if (activeStudents.length > 0) {
    doc.addPage();
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text(`4. Student Assessment Marks Register (${subject.code})`, 14, 16);

    const markMap = new Map(marks.map((m) => [`${m.studentId}__${m.assessmentId}`, m]));
    const asmHeaders = activeAssessments.map((a) => `${a.category} (/${a.scaledMax})`);

    autoTable(doc, {
      startY: 20,
      head: [['#', 'USN', 'Student Name', 'Batch', ...asmHeaders]],
      body: activeStudents.map((stu) => [
        stu.serialNo,
        stu.usn || 'NULL',
        stu.name,
        stu.section,
        ...activeAssessments.map((a) => {
          const rec = markMap.get(`${stu.id}__${a.id}`);
          if (!rec || rec.status === 'NOT_ENTERED') return 'NULL';
          if (rec.status === 'ABSENT') return 'AB';
          return rec.scaledTotal !== null ? rec.scaledTotal : 'NULL';
        }),
      ]),
      styles: { fontSize: 7.5, cellPadding: 1.8 },
      headStyles: { fillColor: [15, 41, 82] },
    });
  }

  doc.save(`${subject.code}_CO_PO_PSO_Report.pdf`);
}
