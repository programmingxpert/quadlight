import json
import math
import os
import re
import sqlite3
import sys
import time
from contextlib import closing
from pathlib import Path

import httpx
from dotenv import dotenv_values
from fastapi import FastAPI, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from university import (
    Query,
    StudentCount,
    connect,
    exam_by_attendance,
    fee_count_plan,
    plan,
    student_count,
)
from explanations import explain_comparison, explain_department_fees
from policies import PASSAGES, policy_evidence
from campus_schedule import (
    EventWindow,
    FeeWindow,
    calendar_events,
    campus_today,
    direct_schedule,
    fee_deadlines,
)

app = FastAPI()
ENV = Path(__file__).with_name(".env")
TABLES = {
    "students",
    "courses",
    "attendance",
    "assessments",
    "fee_payments",
    "enrollments",
}
FUNCTIONS = set(
    "count sum avg min max round coalesce nullif abs lower upper like substr length total date strftime cast row_number rank dense_rank".split()
)
ENROLLMENT = "SELECT department, COUNT(*) AS students FROM students GROUP BY department ORDER BY students DESC, department"
ATTENDANCE = """SELECT s.department, SUM(a.classes_attended) AS classes_attended, SUM(a.total_classes) AS total_classes,
    100.0 * SUM(a.classes_attended) / NULLIF(SUM(a.total_classes), 0) AS attendance_pct
FROM attendance a JOIN students s USING (student_id) GROUP BY s.department ORDER BY attendance_pct DESC, s.department"""
DEPARTMENT_FEES = """WITH accounts AS (
    SELECT student_id, SUM(total_fees) AS assessed, SUM(amount_paid) AS paid
    FROM fee_payments
    GROUP BY student_id
)
SELECT s.department,
       ROUND(SUM(MAX(a.assessed - a.paid, 0)), 2) AS outstanding_fees,
       ROUND(SUM(a.assessed), 2) AS fees_assessed,
       ROUND(SUM(a.paid), 2) AS fees_paid,
       COUNT(CASE WHEN a.assessed > a.paid THEN 1 END) AS students_owing
FROM accounts a JOIN students s USING (student_id)
GROUP BY s.department
ORDER BY outstanding_fees DESC, s.department"""
LOCAL = {
    "how many students are in each department": ENROLLMENT,
    "compare attendance by department": ATTENDANCE,
    "which department has the most unpaid fees": DEPARTMENT_FEES,
    "compare unpaid fees by department": DEPARTMENT_FEES,
}


def direct_fee_ranking(request):
    question = " ".join(request.question.casefold().split()).rstrip("?.!")
    return (
        not request.history
        and not request.clarifications
        and LOCAL.get(question) == DEPARTMENT_FEES
    )


DEPARTMENT_METRICS = {
    "attendance": ATTENDANCE,
    "exam marks": """SELECT s.department, ROUND(AVG(a.exam_marks), 1) AS average_exam_marks
FROM assessments a JOIN students s USING(student_id) GROUP BY s.department ORDER BY AVG(a.exam_marks) DESC, s.department""",
}


class ClarificationTurn(BaseModel):
    question: str = Field(min_length=1, max_length=1600)
    prompt: str = Field(min_length=1, max_length=1600)


class Context(BaseModel):
    question: str = Field(max_length=1600)
    sql: str = Field(default="", max_length=10000)
    policy_ids: list[str] = Field(default_factory=list, max_length=16)
    parameters: dict[str, int | float | str] = Field(
        default_factory=dict, max_length=20
    )
    clarifications: list[ClarificationTurn] = Field(default_factory=list, max_length=8)


class Request(BaseModel):
    question: str = Field(min_length=1, max_length=1600)
    history: list[Context] = Field(default_factory=list, max_length=4)
    clarifications: list[ClarificationTurn] = Field(default_factory=list, max_length=8)


def settings():
    if sys.platform == "emscripten":
        from workers import env

        return {
            key: getattr(env, key, None)
            for key in ("DEEPSEEK_API_KEY", "DEEPSEEK_MODEL")
        }
    return {**dotenv_values(ENV), **os.environ}


@app.get("/api/students/{student_id}/brief")
async def adviser_brief(student_id: str):
    with closing(connect()) as db:
        db.execute("BEGIN")
        params = (student_id,)
        student = db.execute(
            "SELECT student_id, full_name, department, semester FROM students WHERE student_id = ?",
            params,
        ).fetchone()
        if student is None:
            raise HTTPException(404, "This student is no longer in the database.")
        fees = db.execute(
            """SELECT SUM(total_fees) AS assessed, SUM(amount_paid) AS paid,
                      SUM(total_fees) - SUM(amount_paid) AS balance
               FROM fee_payments WHERE student_id = ?""",
            params,
        ).fetchone()
        # Include courses with partial records. Aggregate attendance separately
        # from assessments so extra assessment rows cannot multiply class counts.
        courses = {
            row["course_id"]: {**dict(row), "assessments": []}
            for row in db.execute(
                """WITH course_ids AS (
                       SELECT course_id FROM enrollments WHERE student_id = :id
                       UNION SELECT course_id FROM attendance WHERE student_id = :id
                       UNION SELECT course_id FROM assessments WHERE student_id = :id
                   )
                   SELECT ids.course_id, c.course_name, SUM(a.classes_attended) AS attended,
                          SUM(a.total_classes) AS scheduled
                   FROM course_ids ids LEFT JOIN courses c USING (course_id)
                   LEFT JOIN attendance a ON a.course_id = ids.course_id AND a.student_id = :id
                   GROUP BY ids.course_id, c.course_name ORDER BY c.course_name, ids.course_id""",
                {"id": student_id},
            )
        }
        for row in db.execute(
            """SELECT course_id, internal_marks, exam_marks, assignment_score
               FROM assessments WHERE student_id = ? ORDER BY course_id, assessment_id""",
            params,
        ):
            record = dict(row)
            courses[record.pop("course_id")]["assessments"].append(record)
        return {
            "student": dict(student),
            "fees": dict(fees),
            "courses": list(courses.values()),
        }


@app.get("/api/fee-deadlines")
async def deadline_tracker():
    return fee_deadlines(campus_today(), 14)["deadlines"]


@app.get("/api/overview")
async def overview():
    with closing(connect()) as db:
        counts = {
            name: db.execute(f"SELECT COUNT(*) FROM {name}").fetchone()[0]
            for name in sorted(TABLES)
        }
        rate = db.execute(
            "SELECT 100.0 * SUM(classes_attended)/NULLIF(SUM(total_classes),0) FROM attendance"
        ).fetchone()[0]
        return dict(
            counts=counts,
            rate=rate,
            departments=[dict(row) for row in db.execute(ENROLLMENT)],
            attendance=[dict(row) for row in db.execute(ATTENDANCE)],
            fees=[
                dict(row)
                for row in db.execute(
                    "SELECT payment_status AS status, COUNT(*) AS records FROM fee_payments GROUP BY payment_status ORDER BY records DESC"
                )
            ],
            deepseek=bool(settings().get("DEEPSEEK_API_KEY")),
        )


@app.get("/api/course-review")
async def course_review(
    target: int = 75, course_id: str | None = None, summary_only: bool = False
):
    if target not in (65, 75, 80, 85):
        raise HTTPException(422, "Choose a listed attendance target.")
    attendance = """WITH counted AS (
        SELECT student_id, course_id, SUM(classes_attended) AS attended,
               SUM(total_classes) AS held
        FROM attendance GROUP BY student_id, course_id
        HAVING MIN(classes_attended) >= 0 AND MIN(total_classes - classes_attended) >= 0
           AND SUM(total_classes) > 0
    )"""
    with closing(connect()) as db:
        db.execute("BEGIN")
        courses = [
            dict(r)
            for r in db.execute(
                attendance
                + """
            SELECT c.course_id, c.course_name, COUNT(*) AS observed,
                   SUM(100 * a.attended < :target * a.held) AS below,
                   SUM(100 * a.attended >= MAX(:target, 85) * a.held) AS strong
            FROM counted a JOIN courses c USING(course_id) JOIN students s USING(student_id)
            GROUP BY c.course_id, c.course_name
            ORDER BY below DESC, c.course_name, c.course_id""",
                {"target": target},
            )
        ]
        if not courses or summary_only:
            return dict(target=target, courses=courses, course_id=None, students=[])
        selected = courses[0]["course_id"] if course_id is None else course_id
        if not any(c["course_id"] == selected for c in courses):
            raise HTTPException(404, "No recorded attendance for that course.")
        students = [
            dict(r)
            for r in db.execute(
                attendance
                + """,
            marks AS (
                SELECT student_id, AVG(exam_marks) AS exam FROM assessments
                WHERE course_id = :course GROUP BY student_id
            ), balances AS (
                SELECT student_id, SUM(total_fees) - SUM(amount_paid) AS outstanding_fees
                FROM fee_payments GROUP BY student_id
            )
            SELECT s.student_id, s.full_name, s.semester, a.attended, a.held,
                   m.exam, b.outstanding_fees
            FROM counted a JOIN students s USING(student_id)
            LEFT JOIN marks m USING(student_id) LEFT JOIN balances b USING(student_id)
            WHERE a.course_id = :course
            ORDER BY 1.0*a.attended/a.held, s.student_id""",
                {"course": selected},
            )
        ]
        return dict(
            target=target, courses=courses, course_id=selected, students=students
        )


def authorize(action, arg1, arg2, database, source):
    if (
        action == sqlite3.SQLITE_SELECT
        or (
            action == sqlite3.SQLITE_READ
            and arg1 in TABLES
            and database in ("main", None)
        )
        or (action == sqlite3.SQLITE_FUNCTION and arg2 in FUNCTIONS)
    ):
        return sqlite3.SQLITE_OK
    return sqlite3.SQLITE_DENY


def retrieve(db, sql, parameters):
    deadline = time.monotonic() + 2
    remaining_batches = 5000

    def over_budget():
        # Workers can hold the clock still during CPU-only work.
        nonlocal remaining_batches
        remaining_batches -= 1
        return remaining_batches <= 0 or time.monotonic() > deadline

    db.setlimit(sqlite3.SQLITE_LIMIT_SQL_LENGTH, 10000)
    db.setlimit(sqlite3.SQLITE_LIMIT_LENGTH, 500000)
    tables = set()

    def track_read(action, arg1, arg2, database, source):
        decision = authorize(action, arg1, arg2, database, source)
        if (
            action == sqlite3.SQLITE_READ
            and arg1 in TABLES
            and decision == sqlite3.SQLITE_OK
        ):
            tables.add(arg1)
        return decision

    db.set_authorizer(track_read)
    db.set_progress_handler(over_budget, 1000)
    cursor = db.execute(sql, parameters)
    if not cursor.description:
        raise ValueError("The question requires a data retrieval query.")
    rows = cursor.fetchmany(501)
    return dict(
        columns=[c[0] for c in cursor.description],
        rows=[list(r) for r in rows[:500]],
        truncated=len(rows) > 500,
        tables=sorted(tables),
    )


class InvalidPlan(ValueError):
    """The model response could not be interpreted as a single query plan."""


def decode_plan(content):
    # A stray closing quote can follow an otherwise complete JSON object.
    # Decode the object intact so quotes and escapes inside SQL are preserved.
    content = content.strip()
    proposal, end = json.JSONDecoder().raw_decode(content)
    if not isinstance(proposal, dict) or content[end:].strip() not in ("", "'", '"'):
        raise ValueError("Expected one JSON plan.")
    return proposal


async def propose(config, schema, request, correction):
    prompt = """Plan one SQLite read-only SELECT using the supplied schema. Return JSON such as
{"sql":"SELECT COUNT(*) AS students FROM students"} or {"clarification":"Which semester do you mean?"}.
If the supplied schema lacks a fact needed to answer even a clear question, return {"unavailable":"Explain the specific missing information briefly."} and stop. Do not substitute another metric. Use clarification only for an ambiguity the user could resolve using available data. Prior questions and SQL can resolve follow-ups.
For an unspecified performance metric such as best department, ask which measure to compare before writing SQL.
After a clarification, keep the grouping, filters and intent from the original question. Treat a brief reply as the missing detail and generate SQL once it resolves that detail.
For department rankings return all departments sorted by the metric, unless a single row is explicitly requested.
Use students.department for student outcomes. For group attendance calculate 100.0 * SUM(classes_attended) / NULLIF(SUM(total_classes),0).
Order by the unrounded rate and display one decimal place as attendance_pct. Keep clarification prompts short.
For comparisons of department attendance, include each department's SUM(a.classes_attended) AS classes_attended and SUM(a.total_classes) AS total_classes in the same SELECT, respecting all filters. Alias the group as department.
Use descriptive unique column aliases. Count distinct students for student counts. Match course-specific records on both IDs.
The interface automatically charts numeric result rows. Return numeric measures as numbers, including percentages on a 0–100 scale (e.g. attendance_pct); do not concatenate units. For a per-student attendance-versus-marks question, return student_id, full_name, attendance_pct and mean_exam_marks at the requested level. When a chart is requested, provide the underlying observations or grouped data for it. Use ISO dates for date-based trends. Keep single-count questions as counts.
For a request to compare exam scores below an attendance cutoff with the remaining students across the same courses, use the built-in analysis by returning {"analysis":"exam_by_attendance","cutoff":75} with the actual requested percentage. This tool groups within every course, uses exam_marks and includes both group counts. Use SQL instead if the user or prior context specifies additional filters, a different mark, or another grouping.
For an unfiltered ranking of departments by unpaid or outstanding fee amount, use {"analysis":"department_fees"}. This returns assessed fees, paid fees, outstanding balances and counts of students owing. For filtered cohorts, overdue balances, percentages, or rankings by number of students, use SQL respecting those distinctions and the question's context. Do not infer a currency.
When ranking departments by the number of students who owe fees, total each student's assessed fees and payments first. Return department and the count of students with a positive balance AS students_owing, ordered by that count descending.
For a single count of matching students (including follow-ups that switch the semester), use {"analysis":"student_count","filters":{"department":"BCA","semester":4,"owes_fees":true}} with the user's actual filters. This returns a count and the exact matching student records. Supported optional filters are department, semester (integer), owes_fees (true for positive balances), and attendance_below (percentage in at least one course). Omit unused filters. Preserve inherited restrictions, reading parameter values from previous_completed_queries. A new semester replaces the previous semester. Use SQL for conditions the tool cannot express, such as overdue-only or fully paid accounts, grouped results, or a specific course.
Attendance is 100.0 * classes_attended / NULLIF(total_classes,0). A fee balance is total_fees minus amount_paid.
Never invent grading rules, currency, dates or data. Do not select email unless asked. Return SQL with literal filters and no placeholders.
SQLite is primary for student records and statistics. official_policy_passages are secondary reference material.
For a university rule or procedure, select only the passages that directly answer the current question by returning {"policy_ids":["scripts.viewing"]}. The application displays the selected passages with their official citations.
For a database calculation using a published rule, return sql or analysis as usual AND policy_ids identifying the rule used. UG includes BCA and BSc; MCA is PG. Never decide individual exam eligibility based on attendance alone.
Use the prior question and policy_ids to resolve brief follow-ups. If the requested policy detail is absent, return unavailable naming the gap.
For upcoming fee deadlines across all students, return {"analysis":"fee_deadlines","days":14} using the requested window including campus_today. This tool separates overdue balances. Use university SQL for additional cohort filters.
For scheduled campus activities, use the separate demo calendar with {"analysis":"campus_calendar","start":"YYYY-MM-DD","end":"YYYY-MM-DD","kind":"workshop","topic":"technical"}. Dates are inclusive, next week means next Monday through Sunday from campus_today. A missing date range may be clarified. Optional kind and topic are exact lowercase tags (kinds include workshop and symposium, topics include technical and creative). Optional keyword matches a literal substring of title or venue. Omit unused filters. Use previous calendar parameters for follow-ups. Event titles, dates and venues come from demo fixtures; linked official pages identify the original events. Never query the events table in university SQL or use demo events to answer questions about confirmed real events."""
    messages = [
        {"role": "system", "content": prompt},
        {
            "role": "user",
            "content": json.dumps(
                {
                    "schema": schema,
                    "campus_today": campus_today().isoformat(),
                    "official_policy_passages": PASSAGES,
                    "previous_completed_queries": [
                        item.model_dump() for item in request.history
                    ],
                }
            ),
        },
    ]
    for turn in request.clarifications:
        messages.extend(
            [
                {"role": "user", "content": turn.question},
                {
                    "role": "assistant",
                    "content": json.dumps({"clarification": turn.prompt}),
                },
            ]
        )
    messages.append({"role": "user", "content": request.question})
    if correction:
        messages.append(
            {"role": "user", "content": json.dumps({"revise_failed_query": correction})}
        )
    try:
        payload = {
            "model": config.get("DEEPSEEK_MODEL") or "deepseek-flash",
            "thinking": {"type": "disabled"},
            "response_format": {"type": "json_object"},
            "max_tokens": 1500,
            "messages": messages,
        }
        url = "https://api.deepseek.com/chat/completions"
        headers = {"Authorization": "Bearer " + config["DEEPSEEK_API_KEY"]}
        if sys.platform == "emscripten":
            import asyncio
            from js import Object
            from workers import env, fetch

            quota = Object.new()
            quota.key = "quadlight-planner"
            capacity = await env.PLANNER_LIMIT.limit(quota)
            if not capacity.success:
                raise HTTPException(
                    429, "The demo planner is busy. Please try again in a minute."
                )

            try:
                async with asyncio.timeout(35):
                    reply = await fetch(
                        url,
                        method="POST",
                        headers={**headers, "Content-Type": "application/json"},
                        body=json.dumps(payload),
                    )
                    response = httpx.Response(
                        reply.status,
                        content=await reply.text(),
                        request=httpx.Request("POST", url),
                    )
            except Exception as error:
                raise HTTPException(
                    502, "Could not reach DeepSeek. Try the question again."
                ) from error
        else:
            async with httpx.AsyncClient(timeout=35) as client:
                response = await client.post(url, headers=headers, json=payload)
        response.raise_for_status()
        choice = response.json()["choices"][0]
        content = choice["message"]["content"]
        if choice.get("finish_reason") == "length" or not isinstance(content, str):
            raise ValueError()
        proposal = decode_plan(content)
        if (
            isinstance(proposal.get("unavailable"), str)
            and proposal["unavailable"].strip()
        ):
            return {"unavailable": proposal["unavailable"].strip()[:1600]}
        if (
            isinstance(proposal.get("clarification"), str)
            and proposal["clarification"].strip()
        ):
            return {"clarification": proposal["clarification"].strip()[:1600]}
        ids = proposal.get("policy_ids", [])
        if "policy_ids" in proposal:
            policy_evidence(ids)
        if not ids and re.search(
            r"\b(policy|regulations?)\b|\bofficial\b.{0,60}\b(minimum|threshold|requirement|limit|rule)\b",
            request.question,
            re.I,
        ):
            raise ValueError(
                "This question explicitly asks about a rule. Include the supporting policy IDs or return unavailable."
            )
        if proposal.get("analysis") == "campus_calendar":
            return EventWindow.model_validate(proposal)
        if proposal.get("analysis") == "fee_deadlines":
            return FeeWindow.model_validate(proposal)
        if proposal.get("analysis") == "exam_by_attendance":
            query = exam_by_attendance(proposal.get("cutoff"))
        elif proposal.get("analysis") == "department_fees":
            query = Query(DEPARTMENT_FEES, {}, False)
        elif proposal.get("analysis") == "student_count":
            query = student_count(**proposal.get("filters", {}))
        elif isinstance(proposal.get("sql"), str) and proposal["sql"].strip():
            query = Query(proposal["sql"], {}, False)
        elif ids and "analysis" not in proposal and "sql" not in proposal:
            query = None
        else:
            raise ValueError()
        return query, ids
    except httpx.HTTPStatusError as error:
        raise HTTPException(
            502,
            f"DeepSeek returned HTTP {error.response.status_code}. Check the server key, model and account.",
        ) from error
    except httpx.RequestError as error:
        raise HTTPException(
            502, "Could not reach DeepSeek. Try the question again."
        ) from error
    except (ValueError, KeyError, IndexError, TypeError) as error:
        raise InvalidPlan() from error


def validate_result(result):
    columns = [name.strip().casefold() for name in result["columns"]]
    if not result["tables"]:
        raise ValueError("Retrieve the answer from a supplied table.")
    if "" in columns or len(set(columns)) != len(columns):
        raise ValueError("Use a unique, nonempty label for each result column.")
    for row in result["rows"]:
        for value in row:
            if isinstance(value, bytes) or (
                isinstance(value, float) and not math.isfinite(value)
            ):
                raise ValueError("Return displayable text or finite numbers.")


async def query_events(request):
    start = time.monotonic()

    def stage(title, detail):
        return dict(
            type="activity",
            title=title,
            detail=detail,
            ms=round((time.monotonic() - start) * 1000),
        )

    today = campus_today()

    def schedule_result(plan):
        if isinstance(plan, FeeWindow):
            yield stage(
                "Read fee ledger",
                "Grouping outstanding balances by due date and student.",
            )
            result = fee_deadlines(today, plan.days)
        else:
            yield stage(
                "Read demo calendar",
                "Looking up matching sessions in the secondary events database.",
            )
            result = calendar_events(plan)
        yield dict(type="result", data=result)

    config = settings()
    fee_ranking = direct_fee_ranking(request)
    try:
        schedule = (
            direct_schedule(request.question, today)
            if not request.clarifications
            else None
        )
        if schedule:
            for item in schedule_result(schedule):
                yield item
            return
        yield stage(
            "Inspect database", "Opening the university database in read-only mode."
        )
        with closing(connect()) as db:
            schema = [
                sql
                for name, sql in db.execute(
                    "SELECT name, sql FROM sqlite_schema WHERE type='table'"
                )
                if name in TABLES
            ]
            cohort_plan = None
            if not request.clarifications:
                departments = (
                    r[0] for r in db.execute("SELECT DISTINCT department FROM students")
                )
                cohort_plan = fee_count_plan(
                    request.question,
                    departments,
                    request.history[-1]
                    if request.history and request.history[-1].sql
                    else None,
                )
        remote = bool(config.get("DEEPSEEK_API_KEY")) and not (
            fee_ranking or cohort_plan
        )
        planner = (
            "Student count"
            if cohort_plan
            else "Department fee comparison"
            if fee_ranking
            else "DeepSeek"
            if remote
            else "Local parser"
        )
        yield stage(
            "Plan query",
            f"{planner} Â· {len(schema)} tables available Â· {len(request.history)} prior queries in context.",
        )
        correction = None
        for attempt in range(2 if remote else 1):
            policy = {}
            if cohort_plan:
                query = cohort_plan
            elif fee_ranking:
                query = Query(DEPARTMENT_FEES, {}, False)
            elif remote:
                try:
                    proposal = await propose(config, schema, request, correction)
                except InvalidPlan as error:
                    if attempt == 0:
                        correction = {
                            "error": "Return one complete supported JSON plan. Include valid policy_ids when using a rule, including alongside analysis or sql. If none of the source passages answers the rule question, return unavailable."
                        }
                        yield stage(
                            "Revise plan",
                            "Requesting a complete JSON plan from DeepSeek.",
                        )
                        continue
                    raise HTTPException(
                        502,
                        "DeepSeek did not return a usable plan. Try the question again.",
                    ) from error
                if isinstance(proposal, (FeeWindow, EventWindow)):
                    for item in schedule_result(proposal):
                        yield item
                    return
                if isinstance(proposal, dict):
                    if "unavailable" in proposal:
                        yield dict(type="unavailable", reason=proposal["unavailable"])
                    else:
                        yield dict(
                            type="clarification", prompt=proposal["clarification"]
                        )
                    return
                query, ids = proposal
                if ids:
                    references = policy_evidence(ids)
                    policy = {"policy_ids": ids, "policy_sources": references}
                    yield stage(
                        "Retrieve policy references",
                        " Â· ".join(r["title"] for r in references),
                    )
                if query is None:
                    yield dict(type="result", data=dict(**policy, planner=planner))
                    return
            else:
                question = request.question.casefold().strip().rstrip("?.!")
                original = (
                    request.clarifications[0].question
                    if request.clarifications
                    else request.question
                )
                if (
                    original.casefold().strip().rstrip("?.!")
                    == "which department is doing best"
                ):
                    if question not in DEPARTMENT_METRICS:
                        yield dict(
                            type="clarification",
                            prompt="Would you like to rank departments by attendance or exam marks?",
                        )
                        return
                    query = Query(DEPARTMENT_METRICS[question], {}, False)
                else:
                    try:
                        query = (
                            Query(LOCAL[question], {}, False)
                            if question in LOCAL
                            else plan(request.question)
                        )
                    except ValueError as error:
                        raise HTTPException(422, str(error)) from error
            yield stage(
                "Execute SQL", f"Running read-only query Â· attempt {attempt + 1}."
            )
            try:
                with closing(connect()) as db:
                    # Pin count and evidence to the same read snapshot.
                    db.execute("BEGIN")
                    result = retrieve(db, query.sql, query.parameters)
                    cohort = {}
                    if isinstance(query, StudentCount):
                        details = retrieve(db, query.detail_sql, query.parameters)
                        validate_result(details)
                        count = result["rows"][0][0]
                        if len(details["rows"]) != min(count, 500) or details[
                            "truncated"
                        ] != (count > 500):
                            raise ValueError(
                                "The matching student rows disagree with the count."
                            )
                        cohort = {
                            "active_filters": query.active_filters,
                            "matching_students": details,
                        }
                yield stage(
                    "Check result",
                    f"Tables read: {', '.join(result['tables']) or 'none'}. Checking column labels and returned values.",
                )
                validate_result(result)
                if query.sql == DEPARTMENT_FEES:
                    explanation = explain_department_fees(result)
                else:
                    explanation = explain_comparison(result, query.parameters)
            except (ValueError, sqlite3.Error) as error:
                if remote and attempt == 0:
                    correction = {"sql": query.sql, "error": str(error)}
                    yield stage(
                        "Revise query",
                        f"DeepSeek is revising the query after this check: {error}",
                    )
                    continue
                raise HTTPException(
                    422, f"Query could not be completed: {error}"
                ) from error
            size = len(result["rows"])
            count = (
                "Showing the first 500 rows"
                if result["truncated"]
                else f"{size} result row{'s' if size != 1 else ''}"
            )
            yield stage(
                "Result ready", f"{count} Â· {len(result['columns'])} column(s)."
            )
            yield dict(
                type="result",
                data=dict(
                    **result,
                    **cohort,
                    **policy,
                    explanation=explanation,
                    sql=query.sql,
                    parameters=query.parameters,
                    planner=planner,
                    repaired=bool(attempt),
                ),
            )
            return
    except HTTPException as error:
        yield dict(type="error", status=error.status_code, detail=error.detail)
    except ValueError as error:
        yield dict(type="error", status=422, detail=str(error))
    except sqlite3.Error:
        yield dict(
            type="error",
            status=503,
            detail="Unable to read the university database. Check the database path and try again.",
        )


@app.post("/api/ask")
async def ask(request: Request):
    activity = []
    async for event in query_events(request):
        if event["type"] == "error":
            raise HTTPException(event["status"], event["detail"])
        if event["type"] == "result":
            return dict(**event["data"], activity=activity)
        if event["type"] in ("clarification", "unavailable"):
            return dict(**event, activity=activity)
        activity.append(event)


@app.post("/api/ask/stream")
async def ask_stream(request: Request):
    async def lines():
        async for event in query_events(request):
            yield json.dumps(event, allow_nan=False) + "\n"

    return StreamingResponse(
        lines(),
        media_type="application/x-ndjson",
        headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"},
    )
