import React, { useState } from "react";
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

function chartFields(columns, rows) {
  if (rows.length < 2 || rows.length > 20) return null;
  const group = columns.findIndex(
    (name, i) =>
      !/(^|_)(id|email)$|^(name|full_name|student_name)$/i.test(name) &&
      rows.every((row) => typeof row[i] === "string" && row[i].length > 0) &&
      new Set(rows.map((row) => row[i])).size === rows.length,
  );
  if (
    group < 0 ||
    columns.some((name) => /^(student_id|full_name|email)$/i.test(name))
  )
    return null;
  const measures = columns.filter(
    (name, i) =>
      !/(^|_)(id|year|semester|rank)$/i.test(name) &&
      rows.every((row) => typeof row[i] === "number" && row[i] >= 0),
  );
  return measures.length ? { group, measures } : null;
}

export default function ResultExplorer({
  columns,
  rows,
  truncated,
  cutoff,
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
  const [sort, setSort] = useState(null),
    [choice, setChoice] = useState(null);
  const fields = chartFields(columns, rows);
  const paired =
    Number.isFinite(cutoff) &&
    ["below_mean_exam_marks", "at_or_above_mean_exam_marks"].every((c) =>
      fields?.measures.includes(c),
    );
  const marksLabels = {
    below_mean_exam_marks: `Mean marks · <${cutoff}%`,
    at_or_above_mean_exam_marks: `Mean marks · ≥${cutoff}%`,
    below_count: `Students · <${cutoff}%`,
    at_or_above_count: `Students · ≥${cutoff}%`,
  };
  const labelFor = (column) =>
    (Number.isFinite(cutoff) && marksLabels[column]) || pretty(column);
  const metric =
    choice ??
    (paired
      ? "below_mean_exam_marks"
      : fields?.measures.includes("attendance_pct")
        ? "attendance_pct"
        : fields?.measures[0]);
  const metricIndex = columns.indexOf(metric);
  const peerIndex = paired
    ? columns.indexOf(metric.replace(/^below_/, "at_or_above_"))
    : -1;
  const ceiling = fields
    ? Math.max(
        /_pct$/i.test(metric) ? 100 : 1,
        ...rows.map((row) => row[metricIndex]),
        ...(paired ? rows.map((row) => row[peerIndex]) : []),
      )
    : 1;
  const term = search.trim().toLocaleLowerCase();
  const visible = rows.filter(
    (row) =>
      (selected === null || row[fields.group] === selected) &&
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
      {fields && (
        <section className="resultPlot" aria-label="Interactive comparison">
          <div className="plotHeading">
            <h2>
              {paired
                ? metric === "below_count"
                  ? "Group sizes by course"
                  : "Mean exam marks by course"
                : pretty(metric) + " by " + pretty(columns[fields.group])}
            </h2>
            {fields.measures.length > 1 && (
              <select
                aria-label="Chart measure"
                value={metric}
                onChange={(e) => setChoice(e.target.value)}
              >
                {(paired
                  ? ["below_mean_exam_marks", "below_count"]
                  : fields.measures
                ).map((m) => (
                  <option key={m} value={m}>
                    {paired
                      ? m === "below_count"
                        ? "Group sizes"
                        : "Mean marks"
                      : labelFor(m)}
                  </option>
                ))}
              </select>
            )}
          </div>
          {paired && (
            <div className="marksKey">
              <span data-tone="below">Below {cutoff}% attendance</span>
              <span data-tone="met">At least {cutoff}% attendance</span>
            </div>
          )}
          <div className="plotBars">
            {rows.map((row) => {
              const label = row[fields.group],
                value = row[metricIndex];
              return (
                <button
                  key={label}
                  type="button"
                  className="plotBar"
                  aria-pressed={selected === label}
                  title={[
                    "Filter table to " + label,
                    isAttendanceRate(metric) &&
                      attendanceTitle(value, targetFor(row)),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                  onClick={() => {
                    setSelected(selected === label ? null : label);
                    setSearch("");
                    setPage(0);
                  }}
                >
                  <span className="barTitle">
                    <span>{label}</span>
                    {!paired && <b>{displayValue(metric, value)}</b>}
                  </span>
                  {paired ? (
                    [metricIndex, peerIndex].map((index) => (
                      <span
                        key={index}
                        className="marksBar"
                        data-tone={index === metricIndex ? "below" : "met"}
                      >
                        <span className="plotTrack">
                          <i
                            style={{
                              width: (100 * row[index]) / ceiling + "%",
                            }}
                          />
                        </span>
                        <b>{displayValue(columns[index], row[index])}</b>
                      </span>
                    ))
                  ) : (
                    <span
                      className="plotTrack"
                      data-tone={
                        isAttendanceRate(metric)
                          ? attendanceTone(value, targetFor(row))
                          : undefined
                      }
                    >
                      <i style={{ width: (100 * value) / ceiling + "%" }} />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </section>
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
          Clear filter · {selected} ×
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
