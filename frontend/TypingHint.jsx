import React, { useEffect, useState } from "react";

import { topics } from "./topics.js";

export default function TypingHint({ onTopic }) {
  const [text, setText] = useState(topics[0].hint);
  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    let topic = 0,
      length = topics[0].hint.length,
      deleting = true,
      timer;
    function tick() {
      length += deleting ? -1 : 1;
      setText(topics[topic].hint.slice(0, length));
      if (length === 0) {
        topic = (topic + 1) % topics.length;
        onTopic(topics[topic].id);
        deleting = false;
        timer = setTimeout(tick, 220);
      } else if (length === topics[topic].hint.length) {
        deleting = true;
        timer = setTimeout(tick, 1900);
      } else {
        timer = setTimeout(tick, deleting ? 29 : 61);
      }
    }
    function resume() {
      clearTimeout(timer);
      if (reduced.matches) {
        topic = 0;
        onTopic(topics[0].id);
        length = topics[0].hint.length;
        deleting = true;
        setText(topics[0].hint);
      } else if (!document.hidden) timer = setTimeout(tick, 1600);
    }
    onTopic(topics[0].id);
    resume();
    reduced.addEventListener("change", resume);
    document.addEventListener("visibilitychange", resume);
    return () => {
      clearTimeout(timer);
      reduced.removeEventListener("change", resume);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [onTopic]);
  return (
    <span className="typingHint" aria-hidden="true">
      <span>Ask about </span>
      <b>{text}</b>
      <i />
    </span>
  );
}
