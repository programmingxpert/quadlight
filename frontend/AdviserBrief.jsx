import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import AttendanceRecovery from "./AttendanceRecovery.jsx";
import "./adviser-brief.css";

const number = new Intl.NumberFormat("en", { maximumFractionDigits: 2 });
const rate = (course) => (100 * course.attended) / course.scheduled;
const percent = (course) => rate(course).toFixed(1) + "%";

function ExamMarksChart({ courses }) {
  const scores = courses
    .flatMap((course) => {
      const marks = course.assessments
        .map((a) => a.exam_marks)
        .filter(Number.isFinite);
      if (!marks.length) return [];
      const mean = marks.reduce((sum, mark) => sum + mark, 0) / marks.length;
      return [
        {
          id: course.course_id,
          name: course.course_name ?? course.course_id,
          score: Number(mean.toFixed(2)),
          count: marks.length,
        },
      ];
    })
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  if (!scores.length) return null;

  const highest = scores[0].score,
    lowest = scores.at(-1).score;
  const start = Math.min(0, 10 * Math.floor(lowest / 10));
  const end = Math.max(start === 0 ? 10 : 0, 10 * Math.ceil(highest / 10));
  return (
    <figure className="examMarksChart" aria-label="Exam marks by course">
      <figcaption>
        <h3>Exam marks by course</h3>
      </figcaption>
      {scores.some((course) => course.count > 1) && (
        <p>Mean of recorded exam marks for each course.</p>
      )}
      <ul>
        {scores.map(({ id, name, score }) => {
          const rank =
            highest === lowest
              ? ""
              : score === highest
                ? "Highest"
                : score === lowest
                  ? "Lowest"
                  : "";
          return (
            <li key={id} data-rank={rank}>
              <div className="examMarkLabel">
                <span>{name}</span>
                <span>
                  {rank && <small>{rank}</small>}
                  <b>{number.format(score)}</b>
                </span>
              </div>
              <div className="examMarkTrack" aria-hidden="true">
                <i
                  style={{
                    left:
                      (100 * (Math.min(0, score) - start)) / (end - start) +
                      "%",
                    width: (100 * Math.abs(score)) / (end - start) + "%",
                  }}
                />
              </div>
            </li>
          );
        })}
      </ul>
      <div className="examMarkAxis" aria-hidden="true">
        <span>{start}</span>
        <span>{end} marks</span>
      </div>
    </figure>
  );
}

function BriefBody({ brief }) {
  const { fees, courses } = brief;
  const feeSection = useRef(null);
  const courseSections = useRef(new Map());
  const recorded = courses.filter(
    (course) => course.scheduled > 0 && course.attended != null,
  );
  const lowest = recorded.reduce(
    (low, course) => (!low || rate(course) < rate(low) ? course : low),
    null,
  );
  const tied =
    lowest &&
    recorded.some(
      (course) => course !== lowest && rate(course) === rate(lowest),
    );

  return (
    <>
      <p className="briefSummary">
        {fees.balance == null ? (
          "No fee record is available."
        ) : (
          <>
            {fees.balance < 0 ? "Fee credit" : "Outstanding fees"} total{" "}
            <button onClick={() => feeSection.current.focus()}>
              {number.format(Math.abs(fees.balance))}
            </button>
            .
          </>
        )}
        {lowest && (
          <>
            {" "}
            {tied ? "Joint lowest" : "Lowest"} recorded attendance is{" "}
            <button
              onClick={() =>
                courseSections.current.get(lowest.course_id)?.focus()
              }
            >
              {percent(lowest)} in {lowest.course_name ?? lowest.course_id}
            </button>
            .
          </>
        )}
      </p>
      {fees.balance != null && (
        <section
          className="briefFees"
          tabIndex={-1}
          ref={feeSection}
          aria-label="Fee balance"
        >
          <h3>Fee balance</h3>
          <dl>
            <div>
              <dt>Assessed</dt>
              <dd>{number.format(fees.assessed)}</dd>
            </div>
            <div>
              <dt>Paid</dt>
              <dd>{number.format(fees.paid)}</dd>
            </div>
            <div>
              <dt>{fees.balance < 0 ? "Credit" : "Outstanding"}</dt>
              <dd>{number.format(Math.abs(fees.balance))}</dd>
            </div>
          </dl>
        </section>
      )}
      <ExamMarksChart courses={courses} />
      <section className="briefCourses" aria-label="Course records">
        <h3>Course records</h3>
        {courses.length === 0 && <p>No courses recorded.</p>}
        {courses.map((course) => (
          <article
            className="briefCourse"
            key={course.course_id}
            tabIndex={-1}
            aria-label={course.course_name ?? course.course_id}
            ref={(node) => {
              if (node) courseSections.current.set(course.course_id, node);
              else courseSections.current.delete(course.course_id);
            }}
          >
            <span className="briefCourseId">{course.course_id}</span>
            <h4>{course.course_name ?? course.course_id}</h4>
            <AttendanceRecovery
              course={course}
              department={brief.student.department}
            />
            {course.assessments.length ? (
              <table aria-label="Recorded marks">
                <thead>
                  <tr>
                    <th>Internal</th>
                    <th>Exam</th>
                    <th>Assignment</th>
                  </tr>
                </thead>
                <tbody>
                  {course.assessments.map((marks, index) => (
                    <tr key={index}>
                      <td>{marks.internal_marks}</td>
                      <td>{marks.exam_marks}</td>
                      <td>{marks.assignment_score}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p>No marks recorded.</p>
            )}
          </article>
        ))}
      </section>
    </>
  );
}

export default function AdviserBrief({ student, onDismiss }) {
  const dialog = useRef(null);
  const [brief, setBrief] = useState(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const panel = dialog.current;
    const opener = document.activeElement;
    panel.showModal();
    return () => {
      panel.close();
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(
          `/api/students/${encodeURIComponent(student.id)}/brief`,
          { signal: controller.signal },
        );
        if (!response.ok)
          throw Error(
            response.status === 404
              ? "This student is no longer in the database."
              : "Could not load the student records.",
          );
        const data = await response.json();
        if (!controller.signal.aborted) setBrief(data);
      } catch (err) {
        if (!controller.signal.aborted) setError(err.message);
      }
    }
    load();
    return () => controller.abort();
  }, [student.id, attempt]);
  return createPortal(
    <dialog
      ref={dialog}
      className="adviserBrief"
      aria-labelledby="brief-title"
      onCancel={(event) => {
        event.preventDefault();
        onDismiss();
      }}
      onClick={(event) => {
        if (
          event.target === dialog.current &&
          event.clientX < dialog.current.getBoundingClientRect().left
        )
          onDismiss();
      }}
    >
      <header className="briefHeader">
        <div>
          <span className="briefKicker">Adviser brief</span>
          <h2 id="brief-title">{brief?.student.full_name ?? student.name}</h2>
          <p>
            {student.id}
            {brief &&
              ` · ${brief.student.department} · Semester ${brief.student.semester}`}
          </p>
        </div>
        <button
          className="briefClose"
          type="button"
          aria-label="Close adviser brief"
          onClick={onDismiss}
        >
          <X size={20} />
        </button>
      </header>
      <div className="briefBody">
        {brief ? (
          <BriefBody brief={brief} />
        ) : error ? (
          <div role="alert">
            <p>{error}</p>
            <button
              className="briefRetry"
              onClick={() => {
                setError("");
                setAttempt(attempt + 1);
              }}
            >
              Try again
            </button>
          </div>
        ) : (
          <p role="status">Loading student records…</p>
        )}
      </div>
    </dialog>,
    document.body,
  );
}
