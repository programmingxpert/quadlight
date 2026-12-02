"""Compare the running Quadlight API with the two repository SQLite fixtures."""

import argparse
import json
import sqlite3
from contextlib import closing
from datetime import date, timedelta
from pathlib import Path
from urllib.request import Request, urlopen


ROOT = Path(__file__).resolve().parents[1]


def check(base, use_planner):
    def api(path, payload=None):
        request = Request(
            base.rstrip("/") + path,
            data=json.dumps(payload).encode() if payload is not None else None,
            headers={
                "Content-Type": "application/json",
                "User-Agent": "Quadlight-check/1",
            },
        )
        with urlopen(request, timeout=60) as response:
            if path.endswith("/stream"):
                events = [json.loads(line) for line in response if line.strip()]
                assert (
                    events[0]["type"] == "activity" and events[-1]["type"] == "result"
                ), events[-1]
                return events[-1]["data"]
            return json.load(response)

    def fixture(relative):
        return closing(
            sqlite3.connect((ROOT / relative).as_uri() + "?mode=ro", uri=True)
        )

    with fixture("data/university_intelligence.db") as db:
        overview = api("/api/overview")
        for (table,) in db.execute(
            "SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%'"
        ):
            assert (
                overview["counts"][table]
                == db.execute(f'SELECT COUNT(*) FROM "{table}"').fetchone()[0]
            )
        print("Overview matches all six university tables.")

        history = []
        for question, semester in (
            ("How many BCA students still owe fees?", None),
            ("Of those, how many are in semester 3?", 3),
            ("What about semester 4?", 4),
        ):
            result = api("/api/ask/stream", {"question": question, "history": history})
            expected = dict(
                db.execute(
                    """SELECT s.student_id, SUM(f.total_fees - f.amount_paid) AS balance
                   FROM students s JOIN fee_payments f USING(student_id)
                   WHERE s.department = 'BCA' AND (? IS NULL OR s.semester = ?)
                   GROUP BY s.student_id HAVING balance > 0""",
                    (semester, semester),
                )
            )
            details = result["matching_students"]
            id_col = details["columns"].index("student_id")
            balance_col = details["columns"].index("outstanding_fees")
            assert result["rows"] == [[len(expected)]]
            assert {
                row[id_col]: row[balance_col] for row in details["rows"]
            } == expected
            print(
                f"{question} {len(expected)} students, balance {sum(expected.values()):,.2f}."
            )
            history.append(
                {
                    "question": question,
                    "sql": result["sql"],
                    "parameters": result["parameters"],
                }
            )

        student_id = next(iter(expected))
        brief = api(f"/api/students/{student_id}/brief")
        assert brief["fees"]["balance"] == expected[student_id]
        for course in brief["courses"]:
            params = (student_id, course["course_id"])
            totals = db.execute(
                "SELECT SUM(classes_attended), SUM(total_classes) FROM attendance WHERE student_id=? AND course_id=?",
                params,
            ).fetchone()
            assert totals == (course["attended"], course["scheduled"])
            marks = db.execute(
                "SELECT exam_marks FROM assessments WHERE student_id=? AND course_id=? ORDER BY assessment_id",
                params,
            )
            assert [item["exam_marks"] for item in course["assessments"]] == [
                row[0] for row in marks
            ]
        review = api("/api/course-review?target=75")
        assert (
            len(review["students"])
            == db.execute(
                "SELECT COUNT(DISTINCT student_id) FROM attendance WHERE course_id=?",
                (review["course_id"],),
            ).fetchone()[0]
        )
        print("Adviser balance, attendance, exam marks and course-review roster match.")

        ledger = api("/api/fee-deadlines")
        assert (
            ledger
            == api("/api/ask", {"question": "What's due in the next 14 days?"})[
                "deadlines"
            ]
        )
        expected_lines = set(
            db.execute(
                """SELECT due_date, student_id, SUM(total_fees - amount_paid) AS balance FROM fee_payments
               WHERE due_date <= ? GROUP BY due_date, student_id HAVING balance > 0""",
                (ledger["end"],),
            )
        )
        observed_lines = set()
        for group in ("overdue", "upcoming"):
            for entry in ledger[group]:
                assert (entry["date"] < ledger["start"]) == (group == "overdue")
                assert entry["total"] == sum(row[2] for row in entry["rows"])
                observed_lines.update(
                    (entry["date"], row[0], row[2]) for row in entry["rows"]
                )
        assert observed_lines == expected_lines
        print("Fee-deadline dates, students, balances and totals match.")

        if use_planner:
            result = api(
                "/api/ask",
                {
                    "question": "How many students are enrolled in each semester across the entire university? Return semester then student count."
                },
            )
            expected_counts = db.execute(
                "SELECT semester, COUNT(*) FROM students GROUP BY semester"
            ).fetchall()
            assert result["planner"] == "DeepSeek" and sorted(
                map(tuple, result["rows"])
            ) == sorted(expected_counts)
            print("DeepSeek-generated SQL returned the verified semester counts.")

    with fixture("demo/calendar.db") as db:
        result = api(
            "/api/ask", {"question": "Are there any technical workshops next week?"}
        )["calendar"]
        today = date.fromisoformat(ledger["start"])
        monday = today + timedelta(days=7 - today.weekday())
        assert (result["start"], result["end"]) == (
            monday.isoformat(),
            (monday + timedelta(days=6)).isoformat(),
        )
        rows = db.execute(
            """SELECT title, starts_at, venue, source_url FROM events WHERE kind='workshop'
                             AND topic='technical' AND DATE(starts_at) BETWEEN ? AND ?""",
            (result["start"], result["end"]),
        )
        assert sorted(
            tuple(event[key] for key in ("title", "starts_at", "venue", "source_url"))
            for event in result["events"]
        ) == sorted(rows)
        print(
            f"Campus calendar matches the demo fixture ({len(result['events'])} workshops)."
        )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("url", help="Root URL of the local or hosted application")
    parser.add_argument(
        "--with-planner",
        action="store_true",
        help="Also make one live DeepSeek request",
    )
    args = parser.parse_args()
    check(args.url, args.with_planner)
