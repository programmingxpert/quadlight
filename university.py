import os
import re
import sqlite3
from contextlib import closing
from dataclasses import dataclass
from pathlib import Path

from dotenv import dotenv_values


EXAMPLE = (
    "Which students are below 75% attendance in at least one course and still owe fees?"
)
DEFAULT_DB = Path(__file__).resolve().with_name("data") / "university_intelligence.db"


@dataclass
class Query:
    sql: str
    parameters: dict
    count_only: bool


@dataclass
class StudentCount(Query):
    detail_sql: str
    active_filters: list[str]


def student_count(
    *, department=None, semester=None, owes_fees=False, attendance_below=None
):
    """Build both views from one row per student and the same bound predicates."""
    parameters, predicates, labels = {}, [], []
    columns = "s.student_id, s.full_name, s.department, s.semester"
    source = "FROM students AS s"
    if department is not None:
        if not isinstance(department, str) or not department.strip():
            raise ValueError("Expected a department name.")
        parameters["department"] = department.strip()
        predicates.append("s.department = :department COLLATE NOCASE")
        labels.append(parameters["department"])
    if semester is not None:
        if type(semester) is not int or semester < 1:
            raise ValueError("Expected a positive semester number.")
        parameters["semester"] = semester
        predicates.append("s.semester = :semester")
        labels.append(f"Semester {semester}")
    if type(owes_fees) is not bool:
        raise ValueError("Expected a boolean fee filter.")
    if owes_fees:
        source += """
JOIN (SELECT student_id, SUM(total_fees) AS fees_assessed, SUM(amount_paid) AS fees_paid
      FROM fee_payments GROUP BY student_id) AS f USING (student_id)"""
        columns += ", f.fees_assessed, f.fees_paid, f.fees_assessed - f.fees_paid AS outstanding_fees"
        predicates.append("f.fees_assessed > f.fees_paid")
        labels.append("Owes fees")
    if attendance_below is not None:
        if (
            type(attendance_below) not in (int, float)
            or not 0 <= attendance_below <= 100
        ):
            raise ValueError("Expected an attendance percentage between 0 and 100.")
        parameters["cutoff"] = attendance_below
        predicates.append("""EXISTS (SELECT 1 FROM attendance a WHERE a.student_id = s.student_id
            GROUP BY a.course_id HAVING SUM(a.total_classes) > 0 AND
            100.0 * SUM(a.classes_attended) / SUM(a.total_classes) < :cutoff)""")
        labels.append(f"Attendance below {attendance_below:g}% in at least one course")
    if predicates:
        source += "\nWHERE " + "\n  AND ".join(predicates)
    return StudentCount(
        f"SELECT COUNT(*) AS student_count\n{source}",
        parameters,
        True,
        f"SELECT {columns}\n{source}\nORDER BY s.student_id",
        labels,
    )


def fee_count_plan(question, departments, previous=None):
    text = " ".join(question.casefold().strip().rstrip("?.!").split())
    if previous is None:
        names = {name.casefold(): name for name in departments if name}
        options = "|".join(re.escape(name) for name in names)
        match = re.fullmatch(
            rf"how many (?:(?P<department>{options}) )?students (?:still owe fees|owe fees|have unpaid fees)"
            r"(?: in semester (?P<semester>\d+))?",
            text,
        )
        if match:
            return student_count(
                department=names.get(match["department"]),
                semester=int(match["semester"]) if match["semester"] else None,
                owes_fees=True,
            )
        return None
    change = re.fullmatch(
        r"(?:of those,? how many are in|what about|how about|and) semester (\d+)", text
    )
    if not change:
        return None
    # Only inherit filters from a plan we can reconstruct exactly. Other
    # histories (including earlier free-form SQL) go to the general planner.
    params = previous.parameters
    if params.keys() - {"department", "semester", "cutoff"}:
        return None
    filters = dict(
        department=params.get("department"),
        semester=params.get("semester"),
        attendance_below=params.get("cutoff"),
        owes_fees=True,
    )
    if student_count(**filters).sql != previous.sql:
        return None
    filters["semester"] = int(change[1])
    return student_count(**filters)


def exam_by_attendance(cutoff):
    if type(cutoff) not in (float, int) or not 0 <= cutoff <= 100:
        raise ValueError("The attendance cutoff must be between 0 and 100.")
    sql = """WITH student_attendance AS (
    SELECT student_id, course_id,
           100.0 * SUM(classes_attended) / SUM(total_classes) AS attendance_pct
    FROM attendance
    GROUP BY student_id, course_id
    HAVING SUM(total_classes) > 0
), student_exams AS (
    SELECT student_id, course_id, AVG(exam_marks) AS score
    FROM assessments
    WHERE exam_marks IS NOT NULL
    GROUP BY student_id, course_id
)
SELECT c.course_name,
       COUNT(CASE WHEN a.attendance_pct < :cutoff THEN 1 END) AS below_count,
       AVG(CASE WHEN a.attendance_pct < :cutoff THEN e.score END) AS below_mean_exam_marks,
       COUNT(CASE WHEN a.attendance_pct >= :cutoff THEN 1 END) AS at_or_above_count,
       AVG(CASE WHEN a.attendance_pct >= :cutoff THEN e.score END) AS at_or_above_mean_exam_marks
FROM student_attendance AS a
JOIN student_exams AS e USING (student_id, course_id)
JOIN courses AS c ON c.course_id = a.course_id
GROUP BY c.course_id, c.course_name
ORDER BY c.course_name, c.course_id"""
    return Query(sql, {"cutoff": cutoff}, False)


def plan(question: str) -> Query:
    text = " ".join(question.casefold().strip().rstrip("?.!").split())
    exam_question = re.fullmatch(
        r"do students with attendance (?:below|under) (\d+(?:\.\d+)?)\s*(?:%|percent) "
        r"score (?:lower|higher|differently) (?:on|in) exams",
        text,
    )
    if exam_question:
        return exam_by_attendance(float(exam_question[1]))
    match = re.fullmatch(
        r"(?P<action>which students|show students|list students|how many students)"
        r"(?: who)?(?: are| have| with)?(?: attendance)? (?:below|under|less than) "
        r"(?P<cutoff>\d+(?:\.\d+)?)\s*(?:%|percent)(?: attendance)?"
        r"(?: in (?:at least one|any) course)?"
        r"(?P<fees> and (?:still owe fees|owe fees|have unpaid fees))?"
        r"(?: in semester (?P<semester>\d{1,2}))?",
        text,
    )
    if not match:
        raise ValueError(
            "Ask which students fall below an attendance percentage. You can add ‘and still owe fees’ or ‘in semester 3’."
        )
    cohort = student_count(
        attendance_below=float(match["cutoff"]),
        owes_fees=bool(match["fees"]),
        semester=int(match["semester"]) if match["semester"] else None,
    )
    if match["action"] == "how many students":
        return cohort
    sql = f"SELECT student_id, full_name, department, semester FROM ({cohort.detail_sql}) ORDER BY full_name, student_id"
    return Query(sql, cohort.parameters, False)


def connect():
    configured = os.getenv("UNIVERSITY_DB_PATH") or dotenv_values(
        Path(__file__).with_name(".env")
    ).get("UNIVERSITY_DB_PATH")
    path = Path(configured or DEFAULT_DB).resolve()
    db = sqlite3.connect(path.as_uri() + "?mode=ro", uri=True)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA query_only = ON")
    return db


def execute(query: Query):
    with closing(connect()) as db:
        return [dict(row) for row in db.execute(query.sql, query.parameters)]
