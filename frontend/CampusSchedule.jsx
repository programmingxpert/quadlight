import React, { useEffect, useState } from "react";
import { ArrowUpRight, CalendarDays, ChevronDown, MapPin } from "lucide-react";
import ResultExplorer, { displayValue } from "./ResultExplorer.jsx";
import "./campus-schedule.css";

const dates = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});
const dayLabel = (iso) =>
  dates.format(new Date(iso.slice(0, 10) + "T00:00:00Z"));
const amount = (n) => displayValue("outstanding_fees", n);

export function Deadlines({ data }) {
  return (
    <div className="deadlines">
      <p className="scheduleRange">
        <CalendarDays size={16} />
        {dayLabel(data.start)} – {dayLabel(data.end)}
      </p>
      {[
        ["upcoming", "Due in the next " + data.days + " days"],
        ["overdue", "Overdue"],
      ].map(([key, title]) => {
        const entries = data[key];
        const total = entries.reduce((sum, entry) => sum + entry.total, 0);
        return (
          <section className="deadlineBucket" key={key} aria-label={title}>
            <div className="bucketHead">
              <h3>{title}</h3>
              <b data-overdue={key === "overdue" && total > 0}>
                {amount(total)}
              </b>
            </div>
            {entries.length === 0 && (
              <p>
                {key === "overdue"
                  ? "No overdue balances."
                  : "No balances due in this period."}
              </p>
            )}
            {entries.map((entry) => (
              <details key={entry.date} className="deadlineDate">
                <summary>
                  <ChevronDown size={15} />
                  <span>{dayLabel(entry.date)}</span>
                  <small>
                    {entry.rows.length}{" "}
                    {entry.rows.length === 1 ? "student" : "students"}
                  </small>
                  <strong>{amount(entry.total)}</strong>
                </summary>
                <ResultExplorer
                  columns={["student_id", "full_name", "outstanding_fees"]}
                  rows={entry.rows}
                  studentBriefs
                />
              </details>
            ))}
          </section>
        );
      })}
    </div>
  );
}

export function HomeDeadlines() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/fee-deadlines", {
      signal: controller.signal,
      cache: "no-store",
    })
      .then((response) => {
        if (!response.ok) throw Error();
        return response.json();
      })
      .then((result) => {
        if (!controller.signal.aborted) setData(result);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, [attempt]);
  if (error)
    return (
      <p role="alert">
        Couldn’t load fee deadlines.{" "}
        <button
          onClick={() => {
            setError(false);
            setAttempt((n) => n + 1);
          }}
        >
          Retry
        </button>
      </p>
    );
  if (!data) return <p role="status">Loading deadlines…</p>;
  return <Deadlines data={data} />;
}

export function CampusCalendar({ data }) {
  return (
    <section className="campusCalendar" aria-label="Demo campus calendar">
      <h2>
        {data.events.length} matching{" "}
        {data.events.length === 1 ? "event" : "events"}
      </h2>
      <p className="scheduleRange">
        <CalendarDays size={16} />
        {dayLabel(data.start)} – {dayLabel(data.end)} · IST
      </p>
      <p className="calendarNote">
        Demo calendar · Sessions, dates and venues are simulated. Links open the
        original Alliance events.
      </p>
      {data.events.length === 0 && (
        <p>No matching sessions in the demo schedule for these dates.</p>
      )}
      <ul>
        {data.events.map((event) => (
          <li key={event.starts_at + event.title}>
            <time dateTime={event.starts_at + "+05:30"}>
              {dayLabel(event.starts_at)} · {event.starts_at.slice(11, 16)} IST
            </time>
            <h3>{event.title}</h3>
            <p>
              <MapPin size={14} />
              {event.venue}
            </p>
            <a href={event.source_url} target="_blank" rel="noreferrer">
              {event.source_title}
              <ArrowUpRight size={14} />
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
