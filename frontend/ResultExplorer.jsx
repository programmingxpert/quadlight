import React, { lazy, Suspense, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ChevronsUpDown,
  PanelRightOpen,
  Search,
} from "lucide-react";
import AdviserBrief from "./AdviserBrief.jsx";
import {
  attendanceTone,
  attendanceTitle,
  isAttendanceRate,
  programTarget,
} from "./attendance.js";

export const pretty = (name) =>
  String(name).replace(/_pct$/i, " (%)").replaceAll("_", " ");
const feeNumber = new Intl.NumberFormat("en", { maximumFractionDigits: 2 });
export const displayValue = (name, value) =>
  typeof value === "number" && /_pct$/i.test(name)
    ? value.toFixed(1) + "%"
    : typeof value === "number" && /mean_exam_marks$/.test(name)
      ? value.toFixed(2)
      : typeof value === "number" &&
          ["outstanding_fees", "fees_assessed", "fees_paid"].includes(name)
        ? feeNumber.format(value)
        : String(value ?? "—");
const perPage = 12;
const compareText = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: "base",
});

function compareValues(a, b) {
  if (a == null || b == null) return Number(a == null) - Number(b == null);
  return typeof a === "number" && typeof b === "number"
    ? a - b
    : compareText.compare(String(a), String(b));
}

const AnswerChart = lazy(() => import("./AnswerChart.jsx"));

export default function ResultExplorer({
  columns,
  rows,
  truncated,
  cutoff,
  chartQuestion,
  studentBriefs = false,
  attendanceTarget,
}) {
  const [student, setStudent] = useState(null);
  const idColumn = columns.indexOf("student_id");
  const deptColumn = columns.indexOf("department");
  const targetFor = (row) =>
    attendanceTarget ?? cutoff ?? programTarget(row[deptColumn]);
  const [page, setPage] = useState(0),
    [search, setSearch] = useState(""),
    [selected, setSelected] = useState(null);
  const [sort, setSort] = useState(null);
  const marksLabels = {
    below_mean_exam_marks: `Mean marks · <${cutoff}%`,
    at_or_above_mean_exam_marks: `Mean marks · ≥${cutoff}%`,
    below_count: `Students · <${cutoff}%`,
    at_or_above_count: `Students · ≥${cutoff}%`,
  };
  const labelFor = (column) =>
    (Number.isFinite(cutoff) && marksLabels[column]) || pretty(column);
  const term = search.trim().toLocaleLowerCase();
  const visible = rows.filter(
    (row, index) =>
      (selected === null || selected.indices.has(index)) &&
      (!term ||
        row.some((v, i) =>
          displayValue(columns[i], v).toLocaleLowerCase().includes(term),
        )),
  );
  if (sort)
    visible.sort(
      (a, b) => sort.direction * compareValues(a[sort.column], b[sort.column]),
    );
  function order(column) {
    setSort(
      sort?.column !== column
        ? { column, direction: 1 }
        : sort.direction === 1
          ? { column, direction: -1 }
          : null,
    );
    setPage(0);
  }
  return (
    <div className="explorer">
      {typeof chartQuestion === "string" && rows.length > 1 && (
        <Suspense fallback={null}>
          <AnswerChart
            columns={columns}
            rows={rows}
            cutoff={cutoff}
            question={chartQuestion}
            truncated={truncated}
            onSelect={(selection) => {
              setSelected(selection);
              setSearch("");
              setPage(0);
            }}
          />
        </Suspense>
      )}
      {rows.length > perPage && (
        <label className="rowSearch">
          <Search size={16} />
          <input
            type="search"
            placeholder="Search returned rows"
            aria-label="Search returned rows"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(0);
            }}
          />
        </label>
      )}
      {selected !== null && (
        <button
          className="clearFilter"
          onClick={() => {
            setSelected(null);
            setPage(0);
          }}
        >
          Clear filter · {selected.label} ×
        </button>
      )}
      <div className="scroll">
        <table>
          <thead>
            <tr>
              {columns.map((c, i) => {
                const active = sort?.column === i,
                  Icon = active
                    ? sort.direction === 1
                      ? ArrowUp
                      : ArrowDown
                    : ChevronsUpDown;
                return (
                  <th
                    key={i}
                    aria-sort={
                      active
                        ? sort.direction === 1
                          ? "ascending"
                          : "descending"
                        : "none"
                    }
                  >
                    <button className="sortColumn" onClick={() => order(i)}>
                      {labelFor(c)}
                      <Icon size={13} aria-hidden="true" />
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {visible
              .slice(page * perPage, (page + 1) * perPage)
              .map((row, i) => (
                <tr key={i}>
                  {row.map((v, j) => (
                    <td key={j}>
                      {studentBriefs &&
                      columns[j] === "full_name" &&
                      row[idColumn] != null ? (
                        <button
                          type="button"
                          className="briefLink"
                          aria-haspopup="dialog"
                          aria-label={`Open adviser brief for ${v}`}
                          onClick={() =>
                            setStudent({ id: row[idColumn], name: v })
                          }
                        >
                          {v} <PanelRightOpen size={14} aria-hidden="true" />
                        </button>
                      ) : isAttendanceRate(columns[j]) && Number.isFinite(v) ? (
                        <span
                          className="attendanceValue"
                          data-tone={attendanceTone(v, targetFor(row))}
                          title={attendanceTitle(v, targetFor(row))}
                        >
                          {displayValue(columns[j], v)}
                        </span>
                      ) : (
                        displayValue(columns[j], v)
                      )}
                    </td>
                  ))}
                </tr>
              ))}
          </tbody>
        </table>
      </div>
      {student && (
        <AdviserBrief student={student} onDismiss={() => setStudent(null)} />
      )}
      <div className="paging">
        <span aria-live="polite">
          {visible.length
            ? page * perPage +
              1 +
              "–" +
              Math.min((page + 1) * perPage, visible.length) +
              " of " +
              visible.length +
              " rows"
            : "No matching rows"}
          {truncated ? " · First " + rows.length + " returned rows" : ""}
        </span>
        {visible.length > perPage && (
          <div>
            <button disabled={page === 0} onClick={() => setPage(page - 1)}>
              Previous
            </button>
            <button
              disabled={(page + 1) * perPage >= visible.length}
              onClick={() => setPage(page + 1)}
            >
              Next
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
