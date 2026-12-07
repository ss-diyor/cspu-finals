import React, { useMemo, useState } from 'react';
import { useI18n } from '../i18n';
import type { GroupRosterStudent, SessionStatistics } from '../types/quiz';
import { computeFivePointGrade, matchAbsentRosterStudents } from '../lib/backupAndRoster';
import { formatDateTime, formatDurationMs } from '../lib/format';
import { ToggleSwitch } from './ToggleSwitch';

interface ExamStatementPrintViewProps {
  stats: SessionStatistics;
  groupRoster?: GroupRosterStudent[];
  defaultSubject?: string;
  onClose: () => void;
}

export const ExamStatementPrintView: React.FC<ExamStatementPrintViewProps> = ({
  stats,
  groupRoster = [],
  defaultSubject = '',
  onClose,
}) => {
  const { t, locale } = useI18n();
  const [institution, setInstitution] = useState(t.examSheet.defaultInstitution);
  const [faculty, setFaculty] = useState('');
  const [department, setDepartment] = useState('');
  const [subjectName, setSubjectName] = useState(defaultSubject || stats.quiz_title);
  const [academicYear, setAcademicYear] = useState('2025–2026');
  const [examKind, setExamKind] = useState<'final' | 'midterm' | 'current'>('final');
  const [statementNo, setStatementNo] = useState(() =>
    `${stats.group_code.replace(/[^A-Za-z0-9]/g, '').slice(0, 8).toUpperCase() || 'DOC'}-${new Date()
      .toISOString()
      .slice(5, 10)
      .replace('-', '')}`
  );
  const [teacherName, setTeacherName] = useState('');
  const [approverName, setApproverName] = useState('');
  const [showFivePoint, setShowFivePoint] = useState(true);
  const [showAbsent, setShowAbsent] = useState(true);
  const [sortAlphabetical, setSortAlphabetical] = useState(false);

  const absentStudents = useMemo(
    () => matchAbsentRosterStudents(groupRoster, stats.leaderboard),
    [groupRoster, stats.leaderboard]
  );

  const rows = useMemo(() => {
    const base = [...stats.leaderboard];
    if (sortAlphabetical) {
      base.sort((a, b) => a.display_name.localeCompare(b.display_name));
    }
    return base;
  }, [stats.leaderboard, sortAlphabetical]);

  const gradeDistribution = useMemo(() => {
    const counts = { 5: 0, 4: 0, 3: 0, 2: 0 };
    for (const r of stats.leaderboard) {
      const g = computeFivePointGrade(r.accuracy_pct);
      counts[g] += 1;
    }
    return counts;
  }, [stats.leaderboard]);

  const examKindLabel =
    examKind === 'final'
      ? t.examSheet.kindFinal
      : examKind === 'midterm'
        ? t.examSheet.kindMidterm
        : t.examSheet.kindCurrent;

  const examDateText = formatDateTime(stats.finished_at ?? stats.started_at ?? new Date().toISOString(), locale);
  const totalRosterCount = groupRoster.length > 0 ? groupRoster.length : stats.summary.participant_count;
  const hasVariants = rows.some((r) => Boolean(r.assigned_variant));

  return (
    <div className="space-y-6 pb-12">
      {/* Screen-Only Metadata Configuration Bar */}
      <section className="no-print sheet rounded-2xl p-5 sm:p-7 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <button type="button" onClick={onClose} className="btn-ghost text-xs px-0 mb-1">
              {t.examSheet.backToStats}
            </button>
            <h1 className="font-academic text-2xl sm:text-3xl font-semibold text-[#181A1F]">
              {t.examSheet.configTitle}
            </h1>
            <p className="text-xs sm:text-sm text-[#4E5563] max-w-2xl leading-relaxed">
              {t.examSheet.configLead}
            </p>
          </div>

          <button
            type="button"
            onClick={() => window.print()}
            className="btn-primary min-h-[42px] text-xs sm:text-sm px-5"
          >
            {t.examSheet.printBtn}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div className="sm:col-span-2 lg:col-span-2">
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#4E5563] mb-1.5">
              {t.examSheet.institutionLabel}
            </label>
            <input
              type="text"
              value={institution}
              onChange={(e) => setInstitution(e.target.value)}
              className="field-input text-sm"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#4E5563] mb-1.5">
              {t.examSheet.statementNoLabel}
            </label>
            <input
              type="text"
              value={statementNo}
              onChange={(e) => setStatementNo(e.target.value)}
              className="field-input font-mono-tabular text-sm"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#4E5563] mb-1.5">
              {t.examSheet.facultyLabel}
            </label>
            <input
              type="text"
              value={faculty}
              onChange={(e) => setFaculty(e.target.value)}
              placeholder={t.examSheet.facultyPlaceholder}
              className="field-input text-sm"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#4E5563] mb-1.5">
              {t.examSheet.departmentLabel}
            </label>
            <input
              type="text"
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              placeholder={t.examSheet.departmentPlaceholder}
              className="field-input text-sm"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#4E5563] mb-1.5">
              {t.examSheet.subjectLabel}
            </label>
            <input
              type="text"
              value={subjectName}
              onChange={(e) => setSubjectName(e.target.value)}
              className="field-input text-sm"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#4E5563] mb-1.5">
              {t.examSheet.examKindLabel}
            </label>
            <select
              value={examKind}
              onChange={(e) => setExamKind(e.target.value as 'final' | 'midterm' | 'current')}
              className="field-input text-sm cursor-pointer"
            >
              <option value="final">{t.examSheet.kindFinal}</option>
              <option value="midterm">{t.examSheet.kindMidterm}</option>
              <option value="current">{t.examSheet.kindCurrent}</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#4E5563] mb-1.5">
              {t.examSheet.academicYearLabel}
            </label>
            <input
              type="text"
              value={academicYear}
              onChange={(e) => setAcademicYear(e.target.value)}
              className="field-input font-mono-tabular text-sm"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#4E5563] mb-1.5">
              {t.examSheet.teacherLabel}
            </label>
            <input
              type="text"
              value={teacherName}
              onChange={(e) => setTeacherName(e.target.value)}
              placeholder={t.examSheet.teacherPlaceholder}
              className="field-input text-sm"
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-3">
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#4E5563] mb-1.5">
              {t.examSheet.approverLabel}
            </label>
            <input
              type="text"
              value={approverName}
              onChange={(e) => setApproverName(e.target.value)}
              placeholder={t.examSheet.approverPlaceholder}
              className="field-input text-sm max-w-md"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
          <ToggleSwitch
            checked={showFivePoint}
            onChange={setShowFivePoint}
            label={t.examSheet.toggleFivePoint}
          />
          <ToggleSwitch
            checked={sortAlphabetical}
            onChange={setSortAlphabetical}
            label={t.examSheet.toggleAlphabetical}
          />
          <ToggleSwitch
            checked={showAbsent}
            onChange={setShowAbsent}
            label={t.examSheet.toggleAbsent}
          />
        </div>
      </section>

      {/* Official Printable A4 Exam Statement (Vedomost) */}
      <article className="print-sheet bg-[#FFFFFF] text-[#111111] rounded-2xl shadow-sm p-7 sm:p-10 max-w-[900px] mx-auto space-y-6">
        {/* Official Institutional Header */}
        <header className="text-center space-y-1.5 pb-4 border-b-2 border-[#111111]">
          <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#444444]">
            {t.examSheet.ministryLine}
          </div>
          <div className="font-academic text-lg sm:text-xl font-bold uppercase tracking-wide text-[#111111]">
            {institution}
          </div>
          <div className="pt-2">
            <h2 className="font-academic text-xl sm:text-2xl font-bold uppercase tracking-wider text-[#111111]">
              {t.examSheet.docHeading} № {statementNo}
            </h2>
            <div className="text-xs font-medium text-[#444444] mt-0.5">
              {examKindLabel} · {academicYear}
            </div>
          </div>
        </header>

        {/* Formal Metadata Grid */}
        <div className="grid grid-cols-2 gap-x-6 gap-y-2 text-xs sm:text-[13px] leading-snug">
          <div>
            <span className="text-[#555555]">{t.examSheet.metaGroup}: </span>
            <strong className="text-[#111111]">
              {stats.group_name} ({stats.group_code})
            </strong>
          </div>
          <div>
            <span className="text-[#555555]">{t.examSheet.metaDate}: </span>
            <strong className="font-mono-tabular text-[#111111]">{examDateText}</strong>
          </div>
          <div>
            <span className="text-[#555555]">{t.examSheet.metaSubject}: </span>
            <strong className="text-[#111111]">{subjectName}</strong>
          </div>
          <div>
            <span className="text-[#555555]">{t.examSheet.metaSession}: </span>
            <strong className="text-[#111111]">
              {stats.session_title} ({stats.summary.total_questions})
            </strong>
          </div>
          {faculty.trim() && (
            <div>
              <span className="text-[#555555]">{t.examSheet.facultyLabel}: </span>
              <strong className="text-[#111111]">{faculty.trim()}</strong>
            </div>
          )}
          {department.trim() && (
            <div>
              <span className="text-[#555555]">{t.examSheet.departmentLabel}: </span>
              <strong className="text-[#111111]">{department.trim()}</strong>
            </div>
          )}
        </div>

        {/* Formal Student Results Table */}
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs sm:text-[13px]">
            <thead>
              <tr className="bg-[#F2F0EA] text-[#111111]">
                <th className="border border-[#333333] px-2.5 py-2 font-semibold w-10 text-center">
                  №
                </th>
                <th className="border border-[#333333] px-2.5 py-2 font-semibold">
                  {t.stats.student}
                </th>
                <th className="border border-[#333333] px-2.5 py-2 font-semibold w-28">
                  {t.examSheet.colId}
                </th>
                {hasVariants && (
                  <th className="border border-[#333333] px-2 py-2 font-semibold w-16 text-center">
                    {t.admin.variantLabel}
                  </th>
                )}
                <th className="border border-[#333333] px-2.5 py-2 font-semibold text-center w-24">
                  {t.stats.correct}
                </th>
                <th className="border border-[#333333] px-2.5 py-2 font-semibold text-center w-20">
                  {t.examSheet.colPercent}
                </th>
                {showFivePoint && (
                  <th className="border border-[#333333] px-2.5 py-2 font-semibold text-center w-16">
                    {t.examSheet.colGrade}
                  </th>
                )}
                <th className="border border-[#333333] px-2.5 py-2 font-semibold text-right w-20">
                  {t.stats.totalTime}
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={hasVariants ? (showFivePoint ? 8 : 7) : showFivePoint ? 7 : 6}
                    className="border border-[#333333] px-3 py-6 text-center text-[#555555]"
                  >
                    {t.app.noData}
                  </td>
                </tr>
              ) : (
                rows.map((row, idx) => {
                  const grade = computeFivePointGrade(row.accuracy_pct);
                  return (
                    <tr key={row.participant_id} className="print-avoid-break">
                      <td className="border border-[#333333] px-2 py-1.5 text-center font-mono-tabular">
                        {idx + 1}
                      </td>
                      <td className="border border-[#333333] px-2.5 py-1.5 font-medium text-[#111111]">
                        {row.display_name}
                      </td>
                      <td className="border border-[#333333] px-2.5 py-1.5 font-mono-tabular text-[#333333]">
                        {row.student_identifier ?? '—'}
                      </td>
                      {hasVariants && (
                        <td className="border border-[#333333] px-2 py-1.5 text-center font-mono-tabular">
                          {row.assigned_variant ?? '—'}
                        </td>
                      )}
                      <td className="border border-[#333333] px-2.5 py-1.5 text-center font-mono-tabular">
                        {row.correct_count} / {row.total_questions}
                      </td>
                      <td className="border border-[#333333] px-2.5 py-1.5 text-center font-mono-tabular font-semibold">
                        {row.accuracy_pct}%
                      </td>
                      {showFivePoint && (
                        <td className="border border-[#333333] px-2.5 py-1.5 text-center font-mono-tabular font-bold">
                          {grade}
                        </td>
                      )}
                      <td className="border border-[#333333] px-2.5 py-1.5 text-right font-mono-tabular text-[#333333]">
                        {formatDurationMs(row.total_time_ms)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Summary & Grade Distribution Strip */}
        <div className="print-avoid-break grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs pt-1">
          <div className="border border-[#333333] rounded p-2.5">
            <div className="text-[#555555]">{t.examSheet.summaryRoster}</div>
            <div className="font-mono-tabular text-base font-bold mt-0.5">{totalRosterCount}</div>
          </div>
          <div className="border border-[#333333] rounded p-2.5">
            <div className="text-[#555555]">{t.examSheet.summaryAttended}</div>
            <div className="font-mono-tabular text-base font-bold mt-0.5">
              {stats.summary.participant_count}
            </div>
          </div>
          <div className="border border-[#333333] rounded p-2.5">
            <div className="text-[#555555]">{t.examSheet.summaryAbsent}</div>
            <div className="font-mono-tabular text-base font-bold mt-0.5">
              {groupRoster.length > 0 ? absentStudents.length : 0}
            </div>
          </div>
          <div className="border border-[#333333] rounded p-2.5">
            <div className="text-[#555555]">{t.stats.avgAccuracy}</div>
            <div className="font-mono-tabular text-base font-bold mt-0.5">
              {stats.summary.avg_accuracy_pct}%
            </div>
          </div>
        </div>

        {showFivePoint && (
          <div className="print-avoid-break text-xs text-[#333333] flex flex-wrap items-center gap-x-5 gap-y-1 border-t border-[#CCCCCC] pt-3">
            <strong className="text-[#111111]">{t.examSheet.gradeSummaryLabel}:</strong>
            <span className="font-mono-tabular">«5» (86–100%): <strong>{gradeDistribution[5]}</strong></span>
            <span className="font-mono-tabular">«4» (71–85%): <strong>{gradeDistribution[4]}</strong></span>
            <span className="font-mono-tabular">«3» (56–70%): <strong>{gradeDistribution[3]}</strong></span>
            <span className="font-mono-tabular">«2» (0–55%): <strong>{gradeDistribution[2]}</strong></span>
          </div>
        )}

        {/* Absent Students Block from Permanent Group Roster */}
        {showAbsent && absentStudents.length > 0 && (
          <div className="print-avoid-break space-y-2 pt-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#111111]">
              {t.examSheet.absentSectionTitle} ({absentStudents.length})
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs">
              {absentStudents.map((st, idx) => (
                <div
                  key={st.id}
                  className="border border-[#CCCCCC] rounded px-2.5 py-1.5 flex items-center justify-between gap-2"
                >
                  <span>
                    <span className="font-mono-tabular mr-1.5">{idx + 1}.</span>
                    {st.full_name}
                  </span>
                  {st.student_identifier && (
                    <span className="font-mono-tabular text-[#555555]">{st.student_identifier}</span>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Official Signatures Footer */}
        <footer className="print-avoid-break pt-6 mt-4 border-t border-[#CCCCCC] space-y-5 text-xs sm:text-[13px]">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            <div className="space-y-2">
              <div className="text-[#555555]">{t.examSheet.signTeacher}</div>
              <div className="flex items-end justify-between gap-3 pt-4">
                <span className="border-b border-[#333333] flex-1 h-4" />
                <span className="font-medium text-[#111111] shrink-0">
                  {teacherName.trim() || '______________________'}
                </span>
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-[#555555]">{t.examSheet.signApprover}</div>
              <div className="flex items-end justify-between gap-3 pt-4">
                <span className="border-b border-[#333333] flex-1 h-4" />
                <span className="font-medium text-[#111111] shrink-0">
                  {approverName.trim() || '______________________'}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between text-[11px] text-[#555555] pt-2">
            <span>{t.examSheet.stampNote}</span>
            <span className="font-mono-tabular">CSPU Finals · {examDateText}</span>
          </div>
        </footer>
      </article>
    </div>
  );
};
