from fractions import Fraction
from statistics import mean


def explain_exam_groups(records, cutoff):
    comparable = [r for r in records if r["below_count"] and r["at_or_above_count"]]
    method = (
        f"Attendance groups are below {cutoff:g}% and at least {cutoff:g}% within the same course. "
        "Each student contributes once per course. The summary gives equal weight to each course with both groups. "
        "These observational records cannot establish whether attendance caused a difference in marks."
    )
    if not comparable:
        return {
            "headline": "No course had scored students in both attendance groups.",
            "evidence": [],
            "method": method,
        }
    below = mean(r["below_mean_exam_marks"] for r in comparable)
    above = mean(r["at_or_above_mean_exam_marks"] for r in comparable)
    gap = below - above
    direction = "higher" if gap > 0 else "lower"
    headline = (
        f"The below-{cutoff:g}% group averaged {abs(gap):.2f} marks {direction} after giving each course equal weight."
        if gap
        else "Both groups had the same course-adjusted mean exam mark."
    )
    higher = sum(
        r["below_mean_exam_marks"] > r["at_or_above_mean_exam_marks"]
        for r in comparable
    )
    lower = sum(
        r["below_mean_exam_marks"] < r["at_or_above_mean_exam_marks"]
        for r in comparable
    )
    evidence = [
        f"Below {cutoff:g}% attendance: {below:.2f} mean marks across {sum(r['below_count'] for r in comparable):,} student-course records.",
        f"At least {cutoff:g}% attendance: {above:.2f} mean marks across {sum(r['at_or_above_count'] for r in comparable):,} student-course records.",
        f"Of {len(comparable)} comparable courses, the below-cutoff mean was higher in {higher}, lower in {lower} and equal in {len(comparable) - higher - lower}.",
    ]
    return {"headline": headline, "evidence": evidence, "method": method}


def explain_department_fees(result):
    records = [dict(zip(result["columns"], row)) for row in result["rows"]]
    if result["truncated"] or not records:
        return None

    def amount(value):
        return f"{value:,.2f}".rstrip("0").rstrip(".")

    method = "Unpaid fees are the sum of positive student balances, including partial payments, regardless of due date. Each student is counted once in their department."
    ranked = sorted(records, key=lambda r: r["outstanding_fees"], reverse=True)
    top = ranked[0]
    maximum = top["outstanding_fees"]
    if maximum == 0:
        return {
            "headline": "All recorded student accounts have zero outstanding fees.",
            "evidence": [],
            "method": method,
        }
    leaders = [r for r in ranked if r["outstanding_fees"] == maximum]
    names = ", ".join(r["department"] for r in leaders)
    headline = (
        f"{names} has the most unpaid fees"
        if len(leaders) == 1
        else f"{names} tie for the most unpaid fees"
    )
    evidence = [
        f"{r['department']}: {amount(r['fees_assessed'])} assessed, {amount(r['fees_paid'])} paid, and {r['students_owing']:,} students with a balance."
        for r in leaders
    ]
    if len(leaders) == 1 and len(ranked) > 1:
        runner_up = ranked[1]
        evidence.append(
            f"{runner_up['department']} follows with {amount(runner_up['outstanding_fees'])} outstanding, a difference of {amount(maximum - runner_up['outstanding_fees'])}."
        )
    return {
        "headline": f"{headline} at {amount(maximum)}.",
        "evidence": evidence,
        "method": method,
    }


def explain_comparison(result, parameters=None):
    """Describe only comparisons supported by complete grouped query results."""
    if result["truncated"]:
        return None
    columns = [name.casefold() for name in result["columns"]]
    records = [dict(zip(columns, row)) for row in result["rows"]]
    if (
        parameters
        and "cutoff" in parameters
        and {
            "course_name",
            "below_count",
            "at_or_above_count",
            "below_mean_exam_marks",
            "at_or_above_mean_exam_marks",
        }
        <= set(columns)
    ):
        return explain_exam_groups(records, parameters["cutoff"])
    if len(records) < 2:
        return None
    if {"department", "attendance_pct"} <= set(columns) and "attendance" in result[
        "tables"
    ]:
        if not {"classes_attended", "total_classes"} <= set(columns):
            raise ValueError(
                "Include classes_attended and total_classes sums alongside each department's attendance_pct."
            )
        ranked = []
        seen = set()
        for record in records:
            name = record["department"]
            attended, total = record["classes_attended"], record["total_classes"]
            if not isinstance(name, str) or name in seen:
                return None  # A finer breakdown than one row per department.
            seen.add(name)
            if total in (None, 0):
                return None
            if (
                not isinstance(total, int)
                or not isinstance(attended, int)
                or not 0 <= attended <= total
            ):
                raise ValueError("Attendance totals must be valid class counts.")
            rate = Fraction(100 * attended, total)
            reported = record["attendance_pct"]
            if (
                not isinstance(reported, (float, int))
                or abs(float(rate) - reported) > 0.050001
            ):
                raise ValueError(
                    "The displayed attendance rate disagrees with the class counts."
                )
            ranked.append((rate, name, attended, total))
        ranked.sort(key=lambda row: row[0], reverse=True)
        best, second = ranked[:2]
        tied = [name for rate, name, _, _ in ranked if rate == best[0]]
        if len(tied) > 1:
            headline = f"{', '.join(tied)} share the highest attendance at {float(best[0]):.2f}%."
        else:
            gap = float(best[0] - second[0])
            margin = (
                f"{gap:.2f} percentage points"
                if gap >= 0.005
                else "less than 0.01 percentage points"
            )
            headline = f"{best[1]} leads {second[1]} by {margin}."
        evidence = [
            f"{name}: {attended:,} of {total:,} classes attended ({float(rate):.2f}%)."
            for rate, name, attended, total in ranked
            if rate >= second[0]
        ]
        return {
            "headline": headline,
            "evidence": evidence,
            "method": "Rates use total attended divided by total scheduled. The gap uses the unrounded rates.",
        }

    # Pure grouped counts can be explained without inferring what other numeric fields mean.
    if (
        len(columns) == 2
        and columns[0] in {"department", "course_name"}
        and columns[1]
        in {
            "students",
            "student_count",
            "enrollments",
            "enrollment_count",
            "students_owing",
        }
    ):
        pairs = result["rows"]
        if all(
            isinstance(k, str) and isinstance(n, int) and n >= 0 for k, n in pairs
        ) and len({k for k, _ in pairs}) == len(pairs):
            maximum = max(n for _, n in pairs)
            leaders = [k for k, n in pairs if n == maximum]
            if columns == ["department", "students_owing"]:
                if maximum == 0:
                    headline = (
                        "No students in these departments have an outstanding balance."
                    )
                elif len(leaders) == 1:
                    headline = f"{leaders[0]} has the most students who still owe fees ({maximum:,})."
                else:
                    headline = f"{', '.join(leaders)} tie at {maximum:,} students with outstanding fees each."
                return {
                    "headline": headline,
                    "evidence": [],
                    "method": "Each student with a positive fee balance counts once in their department.",
                }
            unit = "students" if "student" in columns[1] else "enrollments"
            headline = (
                f"{leaders[0]} has the highest count"
                if len(leaders) == 1
                else f"{', '.join(leaders)} tie for the highest count"
            )
            return {
                "headline": f"{headline} at {maximum:,} {unit}.",
                "evidence": [],
                "method": "Compared all groups in the result below.",
            }
    return None
