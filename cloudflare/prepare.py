"""Stage only the application modules and read-only datasets in the Worker bundle."""

from pathlib import Path
from shutil import copyfile

here = Path(__file__).resolve().parent
for name in (
    "api.py",
    "university.py",
    "campus_schedule.py",
    "explanations.py",
    "policies.py",
    "alliance_policies.json",
    "data/university_intelligence.db",
    "demo/calendar.db",
):
    dest = here / "src" / name
    dest.parent.mkdir(parents=True, exist_ok=True)
    copyfile(here.parent / name, dest)
