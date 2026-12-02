import React, { useState } from "react";
import AdviserBrief from "./AdviserBrief.jsx";

const amount = new Intl.NumberFormat("en", { maximumFractionDigits: 2 });

export default function CohortBalances({ result }) {
  const [student, setStudent] = useState(null);
  const { columns, rows, truncated } = result;
  const balance = columns.indexOf("outstanding_fees");
  const name = columns.indexOf("full_name"),
    id = columns.indexOf("student_id");
  // A truncated list cannot establish either the top balances or the cohort total.
  if (
    truncated ||
    rows.length < 2 ||
    [balance, name, id].includes(-1) ||
    rows.some((row) => !Number.isFinite(row[balance]) || row[balance] < 0) ||
    new Set(rows.map((row) => row[id])).size !== rows.length
  )
    return null;
  const total = rows.reduce((sum, row) => sum + row[balance], 0);
  if (!total) return null;
  const leaders = [...rows]
    .sort(
      (a, b) =>
        b[balance] - a[balance] || String(a[id]).localeCompare(String(b[id])),
    )
    .slice(0, 5);
  const shown = leaders.reduce((sum, row) => sum + row[balance], 0);
  return (
    <section className="cohortBalances" aria-label="Outstanding balances">
      <h2>Largest outstanding balances</h2>
      <p>
        <strong>{amount.format(total)}</strong> outstanding across {rows.length}{" "}
        matching students.
        {leaders.length < rows.length && (
          <>
            {" "}
            These {leaders.length} account for{" "}
            <strong>{((100 * shown) / total).toFixed(1)}%</strong> of that
            balance.
          </>
        )}
      </p>
      <div className="balanceBars">
        {leaders.map((row) => (
          <button
            key={row[id]}
            onClick={() => setStudent({ id: row[id], name: row[name] })}
            aria-label={`Open adviser brief for ${row[name]}, ${row[id]}, balance ${amount.format(row[balance])}`}
          >
            <span>
              {row[name]} <small>{row[id]}</small>
            </span>
            <b>{amount.format(row[balance])}</b>
            <i>
              <i
                style={{
                  width: (100 * row[balance]) / leaders[0][balance] + "%",
                }}
              />
            </i>
          </button>
        ))}
      </div>
      {student && (
        <AdviserBrief student={student} onDismiss={() => setStudent(null)} />
      )}
    </section>
  );
}
