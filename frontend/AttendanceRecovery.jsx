import React, { useState } from "react";
import policySources from "../alliance_policies.json";
import {
  attendanceTone,
  attendanceLabel,
  programTarget,
} from "./attendance.js";

// Solve 100(a + n) >= target(t + n) using the original class counts.
export function classesNeeded(attended, total, target) {
  return Math.max(
    0,
    Math.ceil((target * total - 100 * attended) / (100 - target)),
  );
}

export default function AttendanceRecovery({ course, department }) {
  const [target, setTarget] = useState(programTarget(department));
  const [remaining, setRemaining] = useState("");
  const { attended, scheduled } = course;
  if (
    !Number.isSafeInteger(attended) ||
    !Number.isSafeInteger(scheduled) ||
    scheduled <= 0 ||
    attended < 0 ||
    attended > scheduled
  ) {
    return (
      <p className="briefAttendance">Attendance · No usable class count</p>
    );
  }

  const needed = classesNeeded(attended, scheduled, target);
  const valid =
    /^\d+$/.test(remaining) && Number.isSafeInteger(Number(remaining));
  const left = valid ? Number(remaining) : null;
  const limited = left !== null && left < needed;
  const currentPct = (100 * attended) / scheduled;
  const tone = attendanceTone(currentPct, target, limited);
  const status =
    tone === "below" && left !== null ? "Recoverable" : attendanceLabel[tone];
  const projected = limited ? left : needed;
  const nextAttended = attended + projected,
    nextTotal = scheduled + projected;
  const projectedPct = ((100 * nextAttended) / nextTotal).toFixed(1);

  return (
    <div className="recovery">
      <div className="attendanceLine" data-tone={tone}>
        <span>
          <strong>{currentPct.toFixed(1)}%</strong> attendance · {attended} of{" "}
          {scheduled}
        </span>
        <span className="attendanceStatus" data-tone={tone}>
          {status}
        </span>
      </div>
      <details>
        <summary>Attendance recovery calculator</summary>
        <div className="recoveryFields">
          <label>
            Target attendance
            <select
              value={target}
              onChange={(e) => setTarget(Number(e.target.value))}
            >
              {[75, 80, 85, 90, 95].map((n) => (
                <option value={n} key={n}>
                  {n}%
                </option>
              ))}
            </select>
          </label>
          <label>
            Classes left <small>(optional)</small>
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              value={remaining}
              placeholder="Unknown"
              aria-invalid={remaining !== "" && !valid}
              onChange={(e) => setRemaining(e.target.value.trim())}
            />
          </label>
        </div>
        {remaining !== "" && !valid && (
          <p role="alert">Enter a whole number of classes, zero or more.</p>
        )}
        <div className="recoveryResult" aria-live="polite">
          <strong>
            {needed
              ? `Attend ${needed} consecutive ${needed === 1 ? "class" : "classes"} to reach ${target}%.`
              : `Already at or above ${target}%. No recovery classes needed.`}
          </strong>
          {needed > 0 && (
            <figure
              className="recoveryProjection"
              aria-label="Attendance projection"
            >
              {[
                ["Now", currentPct],
                [`After ${projected} more`, (100 * nextAttended) / nextTotal],
              ].map(([label, value]) => (
                <div
                  key={label}
                  data-tone={attendanceTone(value, target, limited)}
                >
                  <span>{label}</span>
                  <i className="projectionTrack">
                    <i style={{ width: value + "%" }} />
                    <b style={{ left: target + "%" }} />
                  </i>
                  <strong>{value.toFixed(1)}%</strong>
                </div>
              ))}
              <figcaption>
                Marker at {target}% · assumes every additional class is attended
              </figcaption>
            </figure>
          )}
          {needed > 0 && (
            <p>
              {limited
                ? `With ${left} left, the best possible finish is ${nextAttended} of ${nextTotal} (${projectedPct}%).`
                : `That would bring attendance to ${nextAttended} of ${nextTotal} (${projectedPct}%).`}
            </p>
          )}
          {needed > 0 && left === null && (
            <p>
              The database has no remaining timetable. Enter classes left to
              check feasibility.
            </p>
          )}
        </div>
        <p className="recoveryNote">
          Planning targets use recorded classes. Alliance lists 75% for UG and
          80% for PG.{" "}
          <a
            href={policySources.attendance.url}
            target="_blank"
            rel="noreferrer"
          >
            Attendance policy ↗
          </a>
        </p>
      </details>
    </div>
  );
}
