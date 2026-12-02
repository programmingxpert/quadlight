const storagePrefix = "quadlight.question.v1.";

export const questionHref = (id) => "#/questions/" + id;
export const readRoute = () => window.location.hash || "#/";
export const questionTitle = (entry) =>
  entry.clarifications[0]?.question ?? entry.question;

export function subscribeRoute(notify) {
  window.addEventListener("hashchange", notify);
  return () => window.removeEventListener("hashchange", notify);
}

function parseEntry(key, json) {
  if (!key?.startsWith(storagePrefix) || !json) return null;
  try {
    const entry = JSON.parse(json);
    if (
      key === storagePrefix + entry.id &&
      typeof entry.question === "string" &&
      Number.isFinite(entry.created) &&
      Array.isArray(entry.prior) &&
      Array.isArray(entry.clarifications) &&
      Array.isArray(entry.activity)
    ) {
      return entry;
    }
  } catch {
    // An unreadable entry does not affect other conversations.
  }
  return null;
}

export function rememberQuestion(entry) {
  const key = storagePrefix + entry.id;
  const json = JSON.stringify(entry);
  if (entry.status !== "running") {
    try {
      localStorage.setItem(key, json);
      discardPendingQuestion(entry.id);
      return true;
    } catch {
      // Keep the current tab usable if persistent storage is unavailable.
    }
  }
  try {
    sessionStorage.setItem(key, json);
  } catch {
    /* keep the live entry */
  }
  return entry.status === "running";
}

export function discardPendingQuestion(id) {
  try {
    sessionStorage.removeItem(storagePrefix + id);
  } catch {
    // The tab cache is optional when the profile blocks storage.
  }
}

export function readQuestions() {
  const entries = new Map();
  for (const area of ["localStorage", "sessionStorage"]) {
    try {
      const storage = window[area];
      for (const key of Object.keys(storage)) {
        if (!key.startsWith(storagePrefix)) continue;
        const entry = parseEntry(key, storage.getItem(key));
        if (!entry) continue;
        if (entry.status === "running") {
          entry.status = "error";
          entry.error =
            "This question was interrupted. Retry to retrieve its result.";
        }
        if (area === "sessionStorage" && !rememberQuestion(entry))
          entry.unsaved = true;
        entries.set(entry.id, entry);
      }
    } catch {
      // Some browser profiles disable one or both storage areas.
    }
  }
  return [...entries.values()].sort((a, b) => a.created - b.created);
}

export function watchQuestions(onChange) {
  function handle(event) {
    if (event.storageArea !== window.localStorage) return;
    if (event.key === null) return onChange(null, null);
    if (!event.key.startsWith(storagePrefix)) return;
    const entry = parseEntry(event.key, event.newValue);
    if (entry || !event.newValue)
      onChange(event.key.slice(storagePrefix.length), entry);
  }
  window.addEventListener("storage", handle);
  return () => window.removeEventListener("storage", handle);
}

export function forgetQuestions(entries) {
  for (const entry of entries) {
    const key = storagePrefix + entry.id;
    localStorage.removeItem(key);
    discardPendingQuestion(entry.id);
  }
}

export function groupQuestions(entries) {
  const groups = new Map();
  const roots = new Map();
  const ordered = [...entries].sort((a, b) => a.created - b.created);
  for (const entry of ordered) {
    const id = roots.get(entry.parentId) ?? entry.id;
    roots.set(entry.id, id);
    if (!groups.has(id)) groups.set(id, { id, entries: [] });
    const group = groups.get(id);
    group.entries.push(entry);
    if (
      !group.latest ||
      (entry.updated ?? entry.created) >=
        (group.latest.updated ?? group.latest.created)
    )
      group.latest = entry;
  }
  return [...groups.values()].sort(
    (a, b) =>
      (b.latest.updated ?? b.latest.created) -
      (a.latest.updated ?? a.latest.created),
  );
}
