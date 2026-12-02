import React, { useEffect, useState } from "react";
import { ArrowLeft, ChevronRight } from "lucide-react";
import ResultExplorer from "./ResultExplorer.jsx";
import AdviserBrief from "./AdviserBrief.jsx";
import { classesNeeded } from "./AttendanceRecovery.jsx";
import {
  attendanceTone,
  attendanceTitle,
  strongAttendance,
} from "./attendance.js";
import "./investigations.css";

const rate = (student) => (100 * student.attended) / student.held;
const isBelow = (student, target) =>
  100 * student.attended < target * student.held;

function AttendanceKey({ target }) {
  const boundary = Math.max(target, strongAttendance);
  return (
    <span className="attendanceKey" aria-label="Attendance colour key">
      <span data-tone="below">Below {target}%</span>
      {target < boundary && (
        <span data-tone="met">
          {target}% to under {boundary}%
        </span>
      )}
      <span data-tone="strong">{boundary}% and above</span>
    </span>
  );
}

function AttendancePlot({ students, target }) {
  const [selected, setSelected] = useState(null);
  const [cursor, setCursor] = useState(0);
  const points = students.filter((s) => Number.isFinite(s.exam));
  if (!points.length)
    return <p>No paired attendance and exam records for this course.</p>;
  const top = Math.max(
    20,
    Math.ceil(Math.max(...points.map((s) => s.exam)) / 20) * 20,
  );
  const bottom = Math.min(
    0,
    Math.floor(Math.min(...points.map((s) => s.exam)) / 20) * 20,
  );
  const x = (pct) => 40 + 3.5 * pct;
  const y = (marks) => 170 - (136 * (marks - bottom)) / (top - bottom);
  return (
    <figure className="examPlot">
      <svg
        viewBox="0 0 410 211"
        role="group"
        aria-label={`Attendance versus mean exam marks for ${points.length} students. Target ${target}%. Use left and right arrow keys to explore students.`}
      >
        <text x="4" y="14">
          Mean exam marks
        </text>
        {[bottom, (bottom + top) / 2, top].map((n) => (
          <g key={n}>
            <line className="plotGrid" x1="40" x2="390" y1={y(n)} y2={y(n)} />
            <text x="31" y={y(n) + 4} textAnchor="end">
              {n}
            </text>
          </g>
        ))}
        {[0, 25, 50, 75, 100].map((n) => (
          <text key={n} x={x(n)} y="187" textAnchor="middle">
            {n}%
          </text>
        ))}
        <line
          className="targetLine"
          x1={x(target)}
          x2={x(target)}
          y1="26"
          y2="170"
        />
        <text
          className="targetCaption"
          x={x(target)}
          y="18"
          textAnchor="middle"
        >
          {target}% target
        </text>
        {points.map((s, index) => (
          <circle
            key={s.student_id}
            cx={x(rate(s))}
            cy={y(s.exam)}
            r="3.7"
            data-tone={attendanceTone(rate(s), target)}
            role="button"
            tabIndex={cursor === index ? 0 : -1}
            aria-haspopup="dialog"
            aria-label={`Open ${s.full_name}, ${s.student_id}, ${rate(s).toFixed(1)}% attendance, ${attendanceTitle(rate(s), target)}, ${s.exam.toFixed(1)} exam marks`}
            onFocus={() => setCursor(index)}
            onClick={() => setSelected(s)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                setSelected(s);
              } else if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
                e.preventDefault();
                const next =
                  (index + (e.key === "ArrowRight" ? 1 : -1) + points.length) %
                  points.length;
                e.currentTarget.ownerSVGElement
                  .querySelectorAll("circle")
                  [next].focus();
              }
            }}
          >
            <title>
              {s.full_name} ({s.student_id}) · {s.attended}/{s.held} classes ·{" "}
              {s.exam.toFixed(1)} exam marks ·{" "}
              {attendanceTitle(rate(s), target)}
            </title>
          </circle>
        ))}
        <text x="214" y="207" textAnchor="middle">
          Course attendance
        </text>
      </svg>
      <figcaption>
        <AttendanceKey target={target} />
        <span>{points.length} students · Select a point to open a brief</span>
      </figcaption>
      {selected && (
        <AdviserBrief
          student={{ id: selected.student_id, name: selected.full_name }}
          onDismiss={() => setSelected(null)}
        />
      )}
    </figure>
  );
}

const thresholds = [65, 75, 80, 85];
function reviewHref(target, courseId) {
  const query = new URLSearchParams();
  if (target !== 75) query.set("target", target);
  if (courseId) query.set("course", courseId);
  return "#/attendance" + (query.size ? "?" + query : "");
}

function CourseEvidence({ data }) {
  const [view, setView] = useState("Students");
  const [scope, setScope] = useState("below");
  const { students, target } = data;
  const below = students.filter((s) => isBelow(s, target));
  const groups = {
    below,
    owing: below.filter((s) => s.outstanding_fees > 0),
    near: below.filter((s) => classesNeeded(s.attended, s.held, target) <= 5),
    all: students,
  };
  return (
    <>
      <p className="courseFinding">
        <strong>
          {below.length} of {students.length}
        </strong>{" "}
        students with attendance records are below {target}%.
      </p>
      <div className="reviewViews" role="group" aria-label="Course view">
        {["Students", "Attendance and marks"].map((label) => (
          <button
            key={label}
            aria-pressed={view === label}
            onClick={() => setView(label)}
          >
            {label}
          </button>
        ))}
      </div>
      {view === "Students" ? (
        <div className="courseRoster">
          <label>
            Show
            <select
              aria-label="Show students"
              value={scope}
              onChange={(event) => setScope(event.target.value)}
            >
              <option value="below">
                Below {target}% ({below.length})
              </option>
              <option value="owing">
                Below {target}% and owe fees ({groups.owing.length})
              </option>
              <option value="near">
                Within 5 classes of target ({groups.near.length})
              </option>
              <option value="all">
                All recorded students ({students.length})
              </option>
            </select>
          </label>
          <ResultExplorer
            key={scope}
            studentBriefs
            attendanceTarget={target}
            columns={[
              "full_name",
              "student_id",
              "attendance_pct",
              "classes_to_target",
              "outstanding_fees",
            ]}
            rows={groups[scope].map((s) => [
              s.full_name,
              s.student_id,
              rate(s),
              classesNeeded(s.attended, s.held, target),
              s.outstanding_fees,
            ])}
          />
        </div>
      ) : (
        <AttendancePlot students={students} target={target} />
      )}
    </>
  );
}

export default function CourseReview({ route }) {
  const params = new URLSearchParams(route.split("?")[1]);
  const chosen = Number(params.get("target"));
  const target = thresholds.includes(chosen) ? chosen : 75;
  const courseId = params.get("course") || null;
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({ target });
    if (courseId) query.set("course_id", courseId);
    else query.set("summary_only", "true");
    async function read() {
      setError(false);
      try {
        const response = await fetch("/api/course-review?" + query, {
          signal: controller.signal,
        });
        if (!response.ok) throw Error();
        const result = await response.json();
        if (!controller.signal.aborted) setData(result);
      } catch {
        if (!controller.signal.aborted) setError(true);
      }
    }
    read();
    return () => controller.abort();
  }, [target, courseId, attempt]);
  const current = data?.target === target && data?.course_id === courseId;
  const course = data?.courses.find((row) => row.course_id === courseId);
  return (
    <section className="courseReview" aria-label="Course attendance review">
      <a className="pageBack" href={courseId ? reviewHref(target) : "#/"}>
        <ArrowLeft size={16} aria-hidden="true" /> {courseId ? "All courses" : "Back to home"}
      </a>
      <div className="heading">
        <h1>
          {courseId
            ? (course?.course_name ?? "Course attendance")
            : "Attendance by course"}
        </h1>
      </div>
      <div className="panel reviewPanel">
        <div className="reviewHeader">
          <h2>{courseId ? "Course attendance" : "Students below target"}</h2>
          <label>
            Target
            <select
              aria-label="Attendance target"
              value={target}
              onChange={(e) => {
                window.location.hash = reviewHref(
                  Number(e.target.value),
                  courseId,
                );
              }}
            >
              {thresholds.map((n) => (
                <option key={n} value={n}>
                  {n}%
                </option>
              ))}
            </select>
          </label>
        </div>
        {error ? (
          <p role="alert">
            Could not load course records.{" "}
            <button onClick={() => setAttempt(attempt + 1)}>Retry</button>
          </p>
        ) : !current ? (
          <p role="status">Loading course records…</p>
        ) : !data.courses.length ? (
          <p>No courses have usable attendance records.</p>
        ) : courseId ? (
          <CourseEvidence key={courseId + ":" + target} data={data} />
        ) : (
          <div className="courseRanking">
            <p>
              Select a course to see its students. Bars show the share in each
              attendance range.
            </p>
            <AttendanceKey target={target} />
            {data.courses.map((c) => (
              <a
                className="rankCourse"
                key={c.course_id}
                href={reviewHref(target, c.course_id)}
              >
                <span>{c.course_name}</span>
                <b>
                  {c.below}/{c.observed}
                </b>
                <ChevronRight size={16} aria-hidden="true" />
                <i className="attendanceStack" aria-hidden="true">
                  {[
                    ["below", c.below],
                    ["met", c.observed - c.below - c.strong],
                    ["strong", c.strong],
                  ].map(([tone, count]) => (
                    <i
                      key={tone}
                      data-tone={tone}
                      style={{ width: (100 * count) / c.observed + "%" }}
                    />
                  ))}
                </i>
              </a>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
