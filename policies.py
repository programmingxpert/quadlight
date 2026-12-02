import json
from pathlib import Path


SOURCES = json.loads(
    Path(__file__).with_name("alliance_policies.json").read_text(encoding="utf-8")
)
PASSAGES = {
    f"{topic}.{key}": text
    for topic, source in SOURCES.items()
    for key, text in source["passages"].items()
}


def policy_evidence(ids):
    if (
        not isinstance(ids, list)
        or not ids
        or any(not isinstance(i, str) or i not in PASSAGES for i in ids)
    ):
        raise ValueError("Select existing IDs from the policy references.")
    grouped = {}
    for key in dict.fromkeys(ids):
        topic = key.split(".")[0]
        source = SOURCES[topic]
        group = grouped.setdefault(
            topic, {"title": source["title"], "url": source["url"], "passages": []}
        )
        group["passages"].append(PASSAGES[key])
    return list(grouped.values())
