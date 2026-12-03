import React, {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { createRoot } from "react-dom/client";
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  MousePointer2,
  GraduationCap,
  History,
  Landmark,
  ArrowLeft,
  CornerDownRight,
  MessageSquare,
  Terminal,
  Users,
} from "lucide-react";
import "@fontsource-variable/source-sans-3";
import "@fontsource-variable/bricolage-grotesque";
import "@fontsource/ibm-plex-mono/latin-500.css";
import "./style.css";
import QuestionHistory from "./QuestionHistory.jsx";
import ThemeSwitch from "./ThemeSwitch.jsx";
import CourseReview from "./CourseReview.jsx";
import CohortBalances from "./CohortBalances.jsx";
import { CampusCalendar, Deadlines, HomeDeadlines } from "./CampusSchedule.jsx";
import HeroArtwork from "./HeroArtwork.jsx";
import { topics } from "./topics.js";
import TypingHint from "./TypingHint.jsx";
import ResultExplorer, { pretty, displayValue } from "./ResultExplorer.jsx";
import {
  discardPendingQuestion,
  forgetQuestions,
  watchQuestions,
  readQuestions,
  rememberQuestion,
  questionHref,
  readRoute,
  subscribeRoute,
} from "./navigation.js";
import { runQuery } from "./query.js";
import {
  attendanceTone,
  attendanceTitle,
  isAttendanceRate,
  programTarget,
} from "./attendance.js";

const prompts = [
  ["Enrollment by department", "How many students are in each department?"],
  ["Rank departments", "Which department is doing best?"],
  ["Ask the campus calendar", "Are there any technical workshops next week?"],
  [
    "Attendance & fees",
    "Which students are below 75% attendance in at least one course and still owe fees?",
  ],
];
function FeeBreakdown({ rows, onCompare }) {
  const [view, setView] = useState("Payments");
  const total = rows.reduce((sum, row) => sum + row.records, 0);
  const statusColor = (status) =>
    ({
      paid: "var(--status-strong)",
      partial: "var(--status-below)",
      unpaid: "var(--status-below)",
      overdue: "var(--status-short)",
    })[String(status).toLowerCase()] ?? "var(--muted)";
  let position = 0;
  const stops = rows.map(({ records, status }) => {
    const start = position;
    position += (100 * records) / total;
    return statusColor(status) + " " + start + "% " + position + "%";
  });
  return (
    <section className="panel feePanel">
      <div className="panelHead">
        <h2>Fee payments</h2>
        <div className="feeViews" role="group" aria-label="Fee payments view">
          {["Payments", "Deadlines"].map((name) => (
            <button
              key={name}
              aria-pressed={name === view}
              onClick={() => setView(name)}
            >
              {name}
            </button>
          ))}
        </div>
      </div>
      {view === "Deadlines" ? (
        <HomeDeadlines />
      ) : (
        <>
          <div className="feeBody">
            <div
              className="feeRing"
              aria-hidden="true"
              style={{
                background: stops.length
                  ? "conic-gradient(" + stops.join(", ") + ")"
                  : undefined,
              }}
            >
              <div>
                <strong>{total}</strong>
                <span>records</span>
              </div>
            </div>
            <ul>
              {rows.map(({ status, records }) => (
                <li key={status}>
                  <i style={{ background: statusColor(status) }} />
                  <span>{status}</span>
                  <b>{records}</b>
                </li>
              ))}
            </ul>
          </div>
          {onCompare && (
            <button className="feeCompare" onClick={onCompare}>
              Compare unpaid fees by department <ArrowUpRight size={15} />
            </button>
          )}
        </>
      )}
    </section>
  );
}

function Reply({ pending, question, setQuestion, run, busy }) {
  const last = pending.turns.at(-1);
  const field = useRef();
  useEffect(() => {
    field.current?.focus();
  }, [last]);
  return (
    <section className="replyCard">
      <div className="replyHead">
        <MessageSquare size={19} />
        <h2>Clarify your question</h2>
      </div>
      <blockquote>{pending.turns[0].question}</blockquote>
      <label htmlFor="clarify-reply">{last.prompt}</label>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          run(question);
        }}
      >
        <input
          id="clarify-reply"
          ref={field}
          value={question}
          maxLength={1600}
          disabled={busy}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Your reply"
        />
        <button disabled={busy || !question.trim()}>
          Reply <ArrowRight size={16} />
        </button>
      </form>
    </section>
  );
}
function Composer({ question, setQuestion, run, busy, compact, field }) {
  const [focused, setFocused] = useState(false);
  const [hintTopic, setHintTopic] = useState(topics[0].id);
  const artTopic =
    topics.find((topic) => topic.matches.test(question))?.id ?? hintTopic;
  const showHint = !compact && !question && !focused && !busy;
  return (
    <section className={"composer" + (compact ? " compact" : "")}>
      <div className="contours" aria-hidden="true" />
      {!compact && <HeroArtwork topic={artTopic} />}
      <div className="composerBody">
        <h2>
          <span className="headlineTarget">
            <span className="revealTitle">Ask your campus data.</span>
            <span className="selectionFrame" aria-hidden="true">
              <i />
              <i />
              <i />
              <i />
              <span className="revealCursor">
                <MousePointer2 fill="currentColor" size={30} />
              </span>
            </span>
          </span>
        </h2>
        <p>Ask about campus records, policies and events.</p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            run(question);
          }}
        >
          <MessageSquare size={19} />
          <div className="questionField">
            <input
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              ref={field}
              disabled={busy}
              aria-label={
                compact ? "Follow-up question" : "University question"
              }
              placeholder={
                compact
                  ? "Ask a follow-up about this result…"
                  : showHint
                    ? ""
                    : "Ask a question about the university…"
              }
              value={question}
              maxLength={1600}
              onChange={(e) => setQuestion(e.target.value)}
            />
            {showHint && <TypingHint onTopic={setHintTopic} />}
          </div>
          <button
            type="submit"
            aria-label="Run question"
            disabled={busy || !question.trim()}
          >
            <ArrowRight size={19} />
          </button>
        </form>
        <div className="prompts">
          {prompts.map(([name, q]) => (
            <button
              disabled={busy}
              key={name}
              onClick={() => {
                setQuestion(q);
                run(q);
              }}
            >
              {name}
              <ArrowUpRight size={13} />
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}

function DepartmentChart({ data }) {
  const [metric, setMetric] = useState("Enrollment");
  const enrollment = metric === "Enrollment";
  const rows = enrollment ? data.departments : data.attendance;
  const max = enrollment ? Math.max(1, ...rows.map((r) => r.students)) : 100;
  return (
    <section className="panel">
      <div className="panelHead">
        <div>
          <h2>Department comparison</h2>
        </div>
        <select
          aria-label="Department metric"
          value={metric}
          onChange={(e) => setMetric(e.target.value)}
        >
          <option>Enrollment</option>
          <option>Attendance</option>
        </select>
      </div>
      <div className="bars">
        {rows.map((row, i) => {
          const v = enrollment ? row.students : row.attendance_pct;
          const target = programTarget(row.department);
          return (
            <div
              key={row.department}
              data-tone={enrollment ? undefined : attendanceTone(v, target)}
              title={enrollment ? undefined : attendanceTitle(v, target)}
            >
              <div className="barTitle">
                <span>{row.department}</span>
                <b>
                  {enrollment
                    ? v + " students"
                    : v == null
                      ? "—"
                      : v.toFixed(1) + "%"}
                </b>
              </div>
              <div className="track">
                <div
                  style={{
                    width: (100 * v) / max + "%",
                    background: enrollment
                      ? ["var(--chart-a)", "var(--chart-b)", "var(--chart-c)"][
                          i % 3
                        ]
                      : "var(--tone-fill)",
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function ActivityLog({ events, running = false }) {
  return (
    <ol className="activityLog" aria-label="Agent activity stages">
      {events.map(({ title, detail, ms }, i) => (
        <li
          key={i}
          aria-current={running && i === events.length - 1 ? "step" : undefined}
        >
          <div>
            <strong>{title}</strong>
            <time>{(ms / 1000).toFixed(2)} s</time>
          </div>
          <p>{detail}</p>
        </li>
      ))}
    </ol>
  );
}

function Result({ item }) {
  const { rows, columns, sql, parameters, truncated } = item;
  const parent = item.prior.at(-1);
  const parentQuestion =
    parent?.clarifications?.[0]?.question ?? parent?.question;
  return (
    <section className="panel result">
      {parent && (
        <p className="parentQuestion">
          <CornerDownRight size={15} /> Following up on{" "}
          {item.parentId ? (
            <a href={questionHref(item.parentId)}>{parentQuestion}</a>
          ) : (
            parentQuestion
          )}
        </p>
      )}
      <h1>{item.clarifications?.[0]?.question ?? item.question}</h1>
      {item.active_filters && (
        <div className="cohortFilters">
          <span>Active filters</span>
          <ul aria-label="Active filters">
            {(item.active_filters.length
              ? item.active_filters
              : ["All students"]
            ).map((filter) => (
              <li key={filter}>{filter}</li>
            ))}
          </ul>
        </div>
      )}
      {item.clarifications?.length > 0 && (
        <div className="contextTrail">
          {item.clarifications.map((turn, i) => (
            <p key={i}>
              <CornerDownRight size={15} />
              <span>
                {turn.prompt}{" "}
                <b>{item.clarifications[i + 1]?.question ?? item.question}</b>
              </span>
            </p>
          ))}
        </div>
      )}
      {item.explanation && (
        <section className="finding" aria-label="Finding">
          <h2>{item.explanation.headline}</h2>
          {item.explanation.evidence.length > 0 && (
            <ul>
              {item.explanation.evidence.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          )}
          <p>{item.explanation.method}</p>
        </section>
      )}
      {item.policy_sources?.map((source) => (
        <section
          className="policyAnswer"
          key={source.url}
          aria-label="University policy reference"
        >
          {source.passages.map((text) => (
            <p key={text}>{text}</p>
          ))}
          <a href={source.url} target="_blank" rel="noreferrer">
            {source.title} ↗
          </a>
        </section>
      ))}
      {item.deadlines && <Deadlines data={item.deadlines} />}
      {item.calendar && <CampusCalendar data={item.calendar} />}
      {!rows ? null : rows.length === 0 ? (
        <p>No matching records.</p>
      ) : rows.length === 1 && columns.length === 1 ? (
        <p className="answer">
          <strong
            className="resultValue"
            data-tone={
              isAttendanceRate(columns[0])
                ? attendanceTone(rows[0][0], parameters.cutoff)
                : undefined
            }
          >
            {displayValue(columns[0], rows[0][0])}
          </strong>{" "}
          {item.matching_students
            ? rows[0][0] === 1
              ? "matching student"
              : "matching students"
            : pretty(columns[0])}
        </p>
      ) : (
        <ResultExplorer
          columns={columns}
          rows={rows}
          truncated={truncated}
          cutoff={parameters.cutoff}
          chartQuestion={[...(item.clarifications ?? []).map(turn => turn.question), item.question].join(" ")}
        />
      )}
      {item.matching_students && (
        <CohortBalances result={item.matching_students} />
      )}
      {item.matching_students && (
        <details className="matchingStudents">
          <summary>
            <Users size={16} /> View matching students
          </summary>
          {item.matching_students.rows.length ? (
            <ResultExplorer {...item.matching_students} studentBriefs />
          ) : (
            <p>No students match these filters.</p>
          )}
        </details>
      )}
      <details>
        <summary>
          <Activity size={16} /> Agent activity
        </summary>
        <ActivityLog events={item.activity} />
      </details>
      {sql && (
        <details>
          <summary>
            <Terminal size={16} /> Inspect SQL
          </summary>
          <pre>
            {sql}
            {Object.keys(parameters).length
              ? "\n\n" + JSON.stringify(parameters)
              : ""}
          </pre>
        </details>
      )}
    </section>
  );
}

function App() {
  const [data, setData] = useState(null),
    [loadError, setLoadError] = useState("");
  const field = useRef(null),
    recent = useRef(null);
  const route = useSyncExternalStore(subscribeRoute, readRoute);
  const [intro, setIntro] = useState(() => readRoute() === "#/");
  useEffect(() => {
    if (route !== "#/") setIntro(false);
  }, [route]);
  const [items, setItems] = useState(readQuestions);
  const [drafts, setDrafts] = useState({});
  const main = useRef(null);
  const inFlight = useRef(new Map());
  const item = items.find((entry) => questionHref(entry.id) === route);
  const home = route === "#/";
  const attendance = route.split("?")[0] === "#/attendance";
  const question = drafts[route] ?? "";
  const setQuestion = (value) =>
    setDrafts((previous) => ({ ...previous, [route]: value }));
  useEffect(() => {
    window.scrollTo(0, 0);
    if (recent.current?.open) recent.current.close();
    if (!main.current?.contains(document.activeElement))
      main.current?.focus({ preventScroll: true });
  }, [route]);
  useEffect(() => {
    document.title = home
      ? "Quadlight · Campus overview"
      : attendance
        ? "Quadlight · Attendance review"
        : "Quadlight · Question results";
  }, [home, attendance]);
  useEffect(() => {
    fetch("/api/overview")
      .then((r) => {
        if (!r.ok) throw Error();
        return r.json();
      })
      .then(setData)
      .catch(() =>
        setLoadError(
          "Could not load SQLite. Check the API server and database path, then refresh.",
        ),
      );
  }, []);
  function updateEntry(next) {
    setItems((entries) =>
      entries.some((entry) => entry.id === next.id)
        ? entries.map((entry) => (entry.id === next.id ? next : entry))
        : [...entries, next],
    );
  }
  useEffect(
    () =>
      watchQuestions((id, entry) => {
        if (entry) {
          if (!inFlight.current.has(id)) updateEntry(entry);
        } else {
          const removed = new Set([id]);
          for (const [pendingId, parentId] of inFlight.current) {
            if (id === null || pendingId === id || parentId === id) {
              inFlight.current.delete(pendingId);
              discardPendingQuestion(pendingId);
              removed.add(pendingId);
            }
          }
          setItems((entries) =>
            entries.filter((saved) =>
              id === null ? saved.unsaved : !removed.has(saved.id),
            ),
          );
        }
      }),
    [],
  );

  function removeConversation(entries) {
    forgetQuestions(entries);
    const removed = new Set(entries.map((entry) => entry.id));
    setItems((previous) => previous.filter((entry) => !removed.has(entry.id)));
    if (removed.has(item?.id)) window.location.hash = "#/";
  }

  async function run(text) {
    const q = text.trim();
    if (!q || readRoute() !== route || item?.status === "running") return;
    const resume = item?.status === "clarification" || item?.status === "error";
    const id = resume ? item.id : crypto.randomUUID();
    if (inFlight.current.has(id)) return;
    const parentId = resume ? item.parentId : item?.id;
    inFlight.current.set(id, parentId);
    const turns = resume ? item.clarifications : [];
    const prior = resume
      ? item.prior
      : item
        ? [...item.prior, item]
            .slice(-4)
            .map(
              ({ question, sql, parameters, clarifications, policy_ids }) => ({
                question,
                sql,
                parameters,
                clarifications,
                policy_ids,
              }),
            )
        : [];
    const entry = {
      id,
      parentId,
      created: resume ? item.created : Date.now(),
      question: q,
      prior,
      clarifications: turns,
      status: "running",
      activity: [],
    };
    updateEntry(entry);
    rememberQuestion(entry);
    setQuestion("");
    if (!resume) window.location.hash = questionHref(id);
    let next;
    let lastActivity = [];
    try {
      const result = await runQuery(
        q,
        prior,
        (activity) => {
          lastActivity = activity;
          if (inFlight.current.has(id)) updateEntry({ ...entry, activity });
        },
        turns,
      );
      if (result.unavailable) {
        next = { ...entry, ...result, status: "unavailable" };
      } else if (result.clarification) {
        if (turns.length >= 8)
          throw Error(
            "Start a new question from Home with the details you have provided.",
          );
        next = {
          ...entry,
          status: "clarification",
          clarifications: [
            ...turns,
            { question: q, prompt: result.clarification },
          ],
          activity: result.activity,
        };
      } else {
        next = { ...entry, ...result, status: "result" };
      }
    } catch (e) {
      next = {
        ...entry,
        status: "error",
        error: e.message,
        activity: lastActivity,
      };
    }
    if (!inFlight.current.delete(id)) return;
    next.updated = Date.now();
    const saved = rememberQuestion(next);
    updateEntry(saved ? next : { ...next, unsaved: true });
  }
  const dashboard = data && (
    <>
      <div className="metrics">
        {[
          [Users, "Students", data.counts.students, "teal"],
          [BookOpen, "Courses", data.counts.courses, "blue"],
          [GraduationCap, "Enrollments", data.counts.enrollments, "gold"],
          [
            Activity,
            "Overall attendance",
            data.rate == null ? "—" : data.rate.toFixed(1) + "%",
            "",
          ],
        ].map(([Icon, name, value, color]) => (
          <article
            key={name}
            data-tone={
              name === "Overall attendance"
                ? attendanceTone(data.rate)
                : undefined
            }
            title={
              name === "Overall attendance"
                ? attendanceTitle(data.rate)
                : undefined
            }
          >
            <div className={"metricIcon " + color}>
              <Icon size={18} />
            </div>
            <span>{name}</span>
            <div className="metricReading">
              <strong>{value}</strong>
              {name === "Overall attendance" && (
                <a className="attendanceKpiLink" href="#/attendance">
                  By course <ArrowRight size={13} aria-hidden="true" />
                </a>
              )}
            </div>
          </article>
        ))}
      </div>

      <div className="split">
        <DepartmentChart data={data} />
        <FeeBreakdown
          rows={data.fees ?? []}
          onCompare={() => run("Which department has the most unpaid fees?")}
        />
      </div>
    </>
  );
  return (
    <div className={"shell" + (intro && home ? " entering" : "")}>
      <header className="topbar">
        <a className="brand" href="#/" aria-label="Quadlight home">
          <img src="/quadlight.png" width="38" height="38" alt="" />
          <span>Quadlight</span>
        </a>
        <span className="institution">
          <Landmark size={15} />
          Alliance University
        </span>
        <nav className="tools" aria-label="Main navigation">
          <button
            aria-haspopup="dialog"
            onClick={() => recent.current.showModal()}
          >
            <History size={16} />
            History
          </button>
          <ThemeSwitch />
        </nav>
      </header>
      <QuestionHistory
        dialog={recent}
        items={items}
        currentId={item?.id}
        onRemove={removeConversation}
      />
      <main ref={main} tabIndex={-1}>
        {!home && !attendance && (
          <a className="pageBack" href="#/">
            <ArrowLeft size={16} aria-hidden="true" /> Back to home
          </a>
        )}
        {home ? (
          <>
            <div className="heading">
              <h1>Campus overview</h1>
            </div>
            {loadError && <p role="alert">{loadError}</p>}
            <Composer
              question={question}
              setQuestion={setQuestion}
              run={run}
              field={field}
            />
            {dashboard}
          </>
        ) : attendance ? (
          <CourseReview route={route} />
        ) : !item ? (
          <section className="panel">
            <h1>Question unavailable</h1>
            <p>
              Open History to find a saved conversation or return home to ask a
              new one.
            </p>
          </section>
        ) : item.status === "running" ? (
          <section className="panel running">
            <h1>{item.question}</h1>
            <p aria-live="polite">
              {item.activity.at(-1)?.title ?? "Starting query…"}
            </p>
            <ActivityLog events={item.activity} running />
          </section>
        ) : item.status === "error" ? (
          <section className="panel running">
            <h1>{item.question}</h1>
            <p role="alert">{item.error}</p>
            <ActivityLog events={item.activity} />
            <button className="retryButton" onClick={() => run(item.question)}>
              Retry question
            </button>
          </section>
        ) : item.status === "unavailable" ? (
          <section className="panel result">
            <h1>{item.clarifications[0]?.question ?? item.question}</h1>
            <section className="finding">
              <h2>Data unavailable</h2>
              <p>{item.unavailable}</p>
            </section>
            <details>
              <summary>
                <Activity size={16} /> Agent activity
              </summary>
              <ActivityLog events={item.activity} />
            </details>
          </section>
        ) : item.status === "clarification" ? (
          <Reply
            key={item.id}
            pending={{ turns: item.clarifications }}
            question={question}
            setQuestion={setQuestion}
            run={run}
          />
        ) : (
          <>
            <Result key={item.id} item={item} />
            <Composer
              key={route}
              compact
              question={question}
              setQuestion={setQuestion}
              run={run}
              field={field}
            />
          </>
        )}
      </main>
    </div>
  );
}
createRoot(document.getElementById("root")).render(<App />);
