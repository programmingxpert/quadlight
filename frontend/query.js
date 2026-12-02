export async function runQuery(
  question,
  history,
  onActivity,
  clarifications = [],
) {
  const response = await fetch("/api/ask/stream", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ question, history, clarifications }),
  });
  if (!response.ok || !response.body) throw Error("Could not start the query.");

  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  const activity = [];
  let pending = "";
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done)
        throw Error("Connection ended before the query finished. Try again.");
      const lines = (pending + value).split("\n");
      pending = lines.pop();
      for (const line of lines) {
        if (!line.trim()) continue;
        const event = JSON.parse(line);
        if (event.type === "error") throw Error(event.detail);
        if (event.type === "unavailable")
          return { unavailable: event.reason, activity };
        if (event.type === "clarification")
          return { clarification: event.prompt, activity };
        if (event.type === "result") return { ...event.data, activity };
        if (event.type === "activity") {
          activity.push(event);
          onActivity([...activity]);
        }
      }
    }
  } finally {
    reader.releaseLock();
  }
}
