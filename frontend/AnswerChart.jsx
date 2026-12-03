import React, { useEffect, useMemo, useRef, useState } from "react";
import { init, use } from "echarts/core";
import {
  BarChart,
  BoxplotChart,
  HeatmapChart,
  LineChart,
  PieChart,
  ScatterChart,
} from "echarts/charts";
import {
  GridComponent,
  LegendComponent,
  TooltipComponent,
  VisualMapComponent,
} from "echarts/components";
import { SVGRenderer } from "echarts/renderers";
import {
  buildPlot,
  fieldLabel,
  plotChoices,
  plotNames,
  profileAnswer,
  requestedPlot,
} from "./answerPlots.js";
import "./answer-chart.css";

use([
  BarChart,
  BoxplotChart,
  HeatmapChart,
  LineChart,
  PieChart,
  ScatterChart,
  GridComponent,
  LegendComponent,
  TooltipComponent,
  VisualMapComponent,
  SVGRenderer,
]);

const palettes = {
  light: {
    ink: "#172f3a",
    muted: "#4c6069",
    line: "#cbd7db",
    surface: "#eff4f6",
    track: "#d2e5e2",
    below: "#bd7217",
    met: "#82aa56",
    strong: "#207049",
    series: [
      "#15766c",
      "#397d9c",
      "#a27a46",
      "#776b9c",
      "#a26071",
      "#72833c",
      "#61818a",
      "#9c684b",
    ],
  },
  dark: {
    ink: "#e9edf0",
    muted: "#adb8c3",
    line: "#37434b",
    surface: "#141c23",
    track: "#273e41",
    below: "#f2b35b",
    met: "#b4da83",
    strong: "#449c70",
    series: [
      "#65b9ad",
      "#88a6d0",
      "#c9a575",
      "#b7a1d7",
      "#d99da6",
      "#afc786",
      "#9bbac2",
      "#d7ab91",
    ],
  },
};

function PlotView({ profile: p, cutoff, question, truncated, onSelect }) {
  const [metricName, setMetric] = useState(p.preferred.name);
  const [otherName, setOther] = useState(null);
  const [view, setView] = useState(null);
  const [pair, setPair] = useState(0);
  const [theme, setTheme] = useState(document.documentElement.dataset.theme);
  const host = useRef(null),
    chart = useRef(null),
    click = useRef(onSelect);
  const m = p.measures.find((f) => f.name === metricName) ?? p.preferred;
  const available = plotChoices(p, m);
  const kind = available.includes(view)
    ? view
    : requestedPlot(question, available);
  const otherFields = p.measures.filter(
    (f) =>
      f !== m &&
      p.rows.filter(
        (row) => Number.isFinite(row[m.index]) && Number.isFinite(row[f.index]),
      ).length >= 2,
  );
  const other =
    otherFields.find((f) => f.name === otherName) ??
    otherFields.find((f) => f === p.exam) ??
    otherFields[0];
  const plot = useMemo(
    () =>
      buildPlot(
        p,
        kind,
        m,
        other,
        palettes[theme] ?? palettes.light,
        cutoff,
        pair,
      ),
    [p, kind, m, other, theme, cutoff, pair],
  );
  useEffect(() => {
    click.current = onSelect;
  }, [onSelect]);
  useEffect(() => {
    const instance = init(host.current, null, { renderer: "svg" });
    chart.current = instance;
    instance.on("click", (e) => {
      if (e.data?.ids?.length)
        click.current({ label: e.data.name, indices: new Set(e.data.ids) });
    });
    const size = new ResizeObserver(() => {
      if (host.current?.clientWidth > 0) instance.resize();
    });
    size.observe(host.current);
    const mode = new MutationObserver(() =>
      setTheme(document.documentElement.dataset.theme),
    );
    mode.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    return () => {
      size.disconnect();
      mode.disconnect();
      instance.dispose();
      chart.current = null;
    };
  }, []);
  useEffect(() => {
    chart.current?.setOption(plot.option, { notMerge: true });
  }, [plot]);
  const select = (setter, value) => {
    setter(value);
    onSelect(null);
  };
  return (
    <section className="answerChart" aria-label="Answer chart">
      <div className="answerChartHead">
        <div>
          <h2>{plot.title}</h2>
          <p>
            {[
              truncated
                ? "First " + p.rows.length + " returned rows"
                : p.rows.length + " returned rows",
              plot.caption,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        <div className="answerChartControls">
          <label>
            Chart
            <select
              value={kind}
              onChange={(e) => select(setView, e.target.value)}
            >
              {available.map((k) => (
                <option key={k} value={k}>
                  {plotNames[k]}
                </option>
              ))}
            </select>
          </label>
          {kind === "grouped" && p.pairs.length > 1 && (
            <label>
              Measure
              <select
                value={pair}
                onChange={(e) => select(setPair, Number(e.target.value))}
              >
                {p.pairs.map(([f], i) => (
                  <option key={f.name} value={i}>
                    {fieldLabel(f.name.replace(/^below_/, ""))}
                  </option>
                ))}
              </select>
            </label>
          )}
          {kind !== "grouped" && p.measures.length > 1 && (
            <label>
              {kind === "scatter" ? "X axis" : "Measure"}
              <select
                value={m.name}
                onChange={(e) => select(setMetric, e.target.value)}
              >
                {p.measures.map((f) => (
                  <option key={f.name} value={f.name}>
                    {fieldLabel(f.name)}
                  </option>
                ))}
              </select>
            </label>
          )}
          {kind === "scatter" && (
            <label>
              Y axis
              <select
                value={other.name}
                onChange={(e) => select(setOther, e.target.value)}
              >
                {otherFields.map((f) => (
                  <option key={f.name} value={f.name}>
                    {fieldLabel(f.name)}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      </div>
      <div
        ref={host}
        className="answerChartCanvas"
        role="img"
        aria-label={
          plotNames[kind] +
          ": " +
          plot.title +
          ". Values are available in the results table."
        }
        style={{ height: plot.height }}
      />
    </section>
  );
}

export default function AnswerChart({ columns, rows, ...props }) {
  const profile = useMemo(() => profileAnswer(columns, rows), [columns, rows]);
  return profile && <PlotView profile={profile} {...props} />;
}
