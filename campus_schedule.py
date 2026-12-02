import re
import sqlite3
from contextlib import closing
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from university import connect


def campus_today():
    return datetime.now(timezone(timedelta(hours=5, minutes=30))).date()


class FeeWindow(BaseModel):
    model_config = ConfigDict(extra="forbid")
    analysis: Literal["fee_deadlines"] = "fee_deadlines"
    days: int = Field(default=14, ge=1, le=366)


class EventWindow(BaseModel):
    model_config = ConfigDict(extra="forbid")
    analysis: Literal["campus_calendar"] = "campus_calendar"
    start: date
    end: date  # inclusive, in campus local time
    kind: str = Field(default="", max_length=80)
    topic: str = Field(default="", max_length=80)
    keyword: str = Field(default="", max_length=100)


def direct_schedule(question, today):
    q = " ".join(question.casefold().replace("’", "'").split()).rstrip("?.!")
    fees = re.fullmatch(
        r"(?:what(?:'s| is| fees are)|which fees are) due (?:in |within )?(?:the )?next (\d{1,3}) days?",
        q,
    )
    if fees:
        return FeeWindow(days=int(fees[1]))
    events = re.fullmatch(
        r"(?:(?:are there|do we have) (?:any )?|(?:show|list) (?:me )?(?:the )?)?"
        r"(?:(technical|creative) )?(workshops?|events?|symposiums?) (this|next) week",
        q,
    )
    if events:
        start = today - timedelta(days=today.weekday())
        if events[3] == "next":
            start += timedelta(days=7)
        kind = events[2].removesuffix("s")
        return EventWindow(
            start=start,
            end=start + timedelta(days=6),
            kind="" if kind == "event" else kind,
            topic=events[1] or "",
        )


FEE_SQL = """SELECT DATE(f.due_date) AS due_date, s.student_id, s.full_name,
       ROUND(SUM(f.total_fees - f.amount_paid), 2) AS outstanding_fees
FROM fee_payments f JOIN students s USING (student_id)
WHERE DATE(f.due_date) <= :through
GROUP BY DATE(f.due_date), s.student_id, s.full_name
HAVING outstanding_fees > 0
ORDER BY due_date, s.full_name, s.student_id"""


def fee_deadlines(today, days):
    through = today + timedelta(days=days - 1)
    start = today.isoformat()
    parameters = {"through": through.isoformat()}
    with closing(connect()) as db:
        dates = {}
        for due_date, student_id, name, amount in db.execute(FEE_SQL, parameters):
            entry = dates.setdefault(
                due_date, {"date": due_date, "rows": [], "total": 0}
            )
            entry["rows"].append([student_id, name, amount])
            entry["total"] += amount
    sections = {"upcoming": [], "overdue": []}
    for entry in dates.values():
        entry["total"] = round(entry["total"], 2)
        sections["overdue" if entry["date"] < start else "upcoming"].append(entry)
    return dict(
        deadlines=dict(start=start, end=parameters["through"], days=days, **sections),
        sql=FEE_SQL,
        parameters=parameters,
    )


EVENT_SQL = """SELECT title, starts_at, venue, source_title, source_url
FROM events
WHERE DATE(starts_at) BETWEEN :start AND :end
  AND (:kind = '' OR kind = :kind)
  AND (:topic = '' OR topic = :topic)
  AND (:keyword = '' OR INSTR(LOWER(title || ' ' || venue), :keyword) > 0)
ORDER BY starts_at, event_id"""


def calendar_events(plan):
    if plan.end < plan.start:
        raise ValueError("The calendar end date must be on or after its start date.")
    parameters = plan.model_dump(mode="json", exclude={"analysis"})
    for key in ("kind", "topic", "keyword"):
        parameters[key] = parameters[key].strip().casefold()
    uri = Path(__file__).resolve().with_name("demo").joinpath("calendar.db").as_uri()
    try:
        with closing(sqlite3.connect(uri + "?mode=ro", uri=True)) as db:
            db.row_factory = sqlite3.Row
            events = [dict(row) for row in db.execute(EVENT_SQL, parameters)]
    except sqlite3.Error as exc:
        raise ValueError("The demo campus calendar could not be read.") from exc
    return dict(
        calendar=dict(start=parameters["start"], end=parameters["end"], events=events),
        sql=EVENT_SQL,
        parameters=parameters,
    )
