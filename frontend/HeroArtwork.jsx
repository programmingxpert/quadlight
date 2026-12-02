import React, { useEffect, useRef, useState } from "react";
import { topics } from "./topics.js";
import "./hero-art.css";

const sheets = {
  attendance: (
    <div className="calendarSheet">
      <div className="calendarRings">
        <i />
        <i />
        <i />
      </div>
      <div className="calendarGrid">
        {Array.from({ length: 12 }, (_, i) => (
          <i key={i} />
        ))}
      </div>
      <div className="checkSeal">
        <i />
      </div>
    </div>
  ),
  fees: (
    <>
      <div className="feeSlip">
        <div className="receiptLines" />
        <i />
      </div>
      <div className="coinStack rearCoins" />
      <div className="coinStack frontCoins" />
    </>
  ),
  marks: (
    <>
      <div className="bookStack" />
      <div className="examSheet">
        <i className="gradeCircle" />
        <div className="examLines" />
      </div>
      <div className="artPencil" />
    </>
  ),
  enrollment: (
    <>
      <div className="studentCard backCard" />
      <div className="studentCard frontCard">
        <div className="cardSlot" />
        <div className="idPortrait" />
        <div className="idLines" />
        <div className="idBarcode" />
      </div>
    </>
  ),
};

export default function HeroArtwork({ topic }) {
  const [shown, setShown] = useState(topic);
  const since = useRef(Date.now());
  useEffect(() => {
    if (shown === topic) return;
    const timer = setTimeout(
      () => {
        since.current = Date.now();
        setShown(topic);
      },
      Math.max(0, 12000 - (Date.now() - since.current)),
    );
    return () => clearTimeout(timer);
  }, [topic, shown]);

  return (
    <div className="heroArt" aria-hidden="true">
      <div className="artFloat">
        {topics.map(({ id }) => (
          <div
            key={id}
            data-art={id}
            className={"artScene" + (id === shown ? " visible" : "")}
          >
            {sheets[id]}
          </div>
        ))}
      </div>
    </div>
  );
}
