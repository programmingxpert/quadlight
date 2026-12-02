import React, { useMemo, useState } from "react";
import { ArrowRight, ChevronRight, Trash2, X } from "lucide-react";
import { groupQuestions, questionHref, questionTitle } from "./navigation.js";

const formatDate = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  year: "numeric",
});
const statusText = {
  running: "In progress",
  clarification: "Awaiting your reply",
  error: "Needs attention",
  unavailable: "Data unavailable",
};

export default function QuestionHistory({
  dialog,
  items,
  currentId,
  onRemove,
}) {
  const groups = useMemo(() => groupQuestions(items), [items]);
  const [confirmId, setConfirmId] = useState(null);
  const [error, setError] = useState("");
  return (
    <dialog
      ref={dialog}
      className="recentDialog"
      aria-labelledby="history-title"
      onClick={(e) => {
        if (e.target === dialog.current) dialog.current.close();
      }}
      onClose={() => {
        setConfirmId(null);
        setError("");
      }}
    >
      <div className="recentBody">
        <div className="panelHead">
          <h2 id="history-title">History</h2>
          <button
            aria-label="Close history"
            onClick={() => dialog.current.close()}
          >
            <X size={18} />
          </button>
        </div>
        <p className="historyHint">
          {groups.length
            ? "Saved in this browser. Open a conversation to pick up where you left off."
            : "Your questions and follow-ups will appear here."}
        </p>
        {error && <p role="alert">{error}</p>}
        <ul>
          {groups.map(({ id, entries, latest }) => {
            const title = questionTitle(entries[0]);
            const active = entries.some((entry) => entry.status === "running");
            return (
              <li key={id} className="conversation">
                <a
                  className="conversationLink"
                  href={questionHref(latest.id)}
                  onClick={() => dialog.current.close()}
                >
                  <strong>{title}</strong>
                  <ArrowRight size={16} aria-hidden="true" />
                  {latest.id !== id && (
                    <small>Latest: {questionTitle(latest)}</small>
                  )}
                </a>
                <div className="historyMeta">
                  <time
                    dateTime={new Date(
                      latest.updated ?? latest.created,
                    ).toISOString()}
                  >
                    {formatDate.format(latest.updated ?? latest.created)}
                  </time>
                  {statusText[latest.status] && (
                    <span>{statusText[latest.status]}</span>
                  )}
                  <button
                    className="forget"
                    aria-label={"Delete conversation: " + title}
                    disabled={active}
                    onClick={() => setConfirmId(id)}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
                {entries.length > 1 && (
                  <details className="historyTurns">
                    <summary>
                      <ChevronRight size={14} />
                      View {entries.length} questions
                    </summary>
                    <ol>
                      {entries.map((entry) => (
                        <li key={entry.id}>
                          <a
                            href={questionHref(entry.id)}
                            aria-current={
                              entry.id === currentId ? "page" : undefined
                            }
                            onClick={() => dialog.current.close()}
                          >
                            {questionTitle(entry)}
                          </a>
                        </li>
                      ))}
                    </ol>
                  </details>
                )}
                {entries.some((entry) => entry.unsaved) && (
                  <small className="historyHint">
                    Browser storage is unavailable or full. This conversation
                    may only last for this tab.
                  </small>
                )}
                {confirmId === id && (
                  <div className="removePrompt">
                    <p>
                      Delete this conversation and its saved answers from this
                      browser?
                    </p>
                    <button onClick={() => setConfirmId(null)}>Cancel</button>
                    <button
                      disabled={active}
                      onClick={() => {
                        try {
                          onRemove(entries);
                          setConfirmId(null);
                          setError("");
                        } catch {
                          setError(
                            "Could not remove the saved conversation from browser storage.",
                          );
                        }
                      }}
                    >
                      Delete
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </dialog>
  );
}
