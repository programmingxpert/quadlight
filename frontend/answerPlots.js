import { isAttendanceRate } from "./attendance.js";

export const plotNames = {
  histogram: "Histogram",
  scatter: "Scatter plot",
  bar: "Bar chart",
  line: "Line chart",
  donut: "Doughnut chart",
  box: "Box plot",
  grouped: "Grouped bars",
  heatmap: "Heatmap",
};
export const fieldLabel = (name) =>
  String(name)
    .replace(/_/g, " ")
    .replace(/\bpct\b/gi, "(%)");
const key = (name) => name.toLowerCase().replace(/[^a-z0-9]+/g, "_");
const identifier = (name) =>
  /(^|_)(id|code|email|roll|rank)(_|$)/.test(key(name));
const ordinal = (name) =>
  /^(?:academic_|admission_|calendar_|enrollment_)?(?:semester|year|month|week|term)(?:_number)?$/.test(
    key(name),
  );
const percent = (name) => /pct|percent|%/i.test(name);
const amount = (name) => /fee|balance|amount|assessed|paid/i.test(name);
const count = (name) =>
  /count|^students$|^records$|^enrollments$|number_of|^students_(owing|below)|^total_students$/i.test(
    name,
  );
const number = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });
const fmt = (v, m) => number.format(v) + (percent(m) ? "%" : "");
const unique = (arr) => [...new Set(arr)];
const nonempty = (v) => v !== null && v !== undefined && v !== "";

export function profileAnswer(columns, rows) {
  if (rows.length < 2) return null;
  const fields = columns.map((name, index) => {
    const values = rows.map((row) => row[index]).filter(nonempty);
    return {
      name,
      index,
      values,
      distinct: unique(values),
      numeric: values.length > 0 && values.every(Number.isFinite),
    };
  });
  const measures = fields.filter(
    (f) => f.numeric && !identifier(f.name) && !ordinal(f.name),
  );
  if (!measures.length) return null;
  const person = fields.find((f) =>
    /^(full_name|student_name|name_of_student)$/.test(key(f.name)),
  );
  const id = fields.find((f) => /^student_id$/.test(key(f.name)));
  const dimensions = fields.filter(
    (f) =>
      f.values.length && !identifier(f.name) && (!f.numeric || ordinal(f.name)),
  );
  const date = dimensions.find((f) =>
    f.values.every(
      (v) =>
        typeof v === "string" && /^\d{4}-\d\d(?:-\d\d(?:[ T].*)?)?$/.test(v),
    ),
  );
  const group =
    person ?? id ?? dimensions.find((f) => f.distinct.length === rows.length);
  const ordered = [
    date,
    ...dimensions.filter((f) => ordinal(f.name) && f.numeric),
  ].find((f) => f && f.distinct.length === rows.length);
  const cats = dimensions.filter(
    (f) => f !== person && f.distinct.length >= 2 && f.distinct.length <= 16,
  );
  let matrix;
  for (const [i, a] of cats.entries()) {
    const b = cats
      .slice(i + 1)
      .find(
        (b) =>
          unique(rows.map((r) => JSON.stringify([r[a.index], r[b.index]])))
            .length === rows.length &&
          a.distinct.length < rows.length &&
          b.distinct.length < rows.length,
      );
    if (b) {
      matrix = [a, b];
      break;
    }
  }
  const attendance = measures.find((f) => isAttendanceRate(f.name));
  const exam = measures.find(
    (f) => /exam|mark|score/.test(key(f.name)) && !count(f.name),
  );
  const preferred =
    attendance ??
    measures.find((f) => /outstanding|unpaid|balance/.test(key(f.name))) ??
    exam ??
    measures[0];
  const pairs = measures
    .flatMap((f) => {
      if (!f.name.startsWith("below_")) return [];
      const other = measures.find(
        (g) => g.name === f.name.replace(/^below_/, "at_or_above_"),
      );
      return other ? [[f, other]] : [];
    })
    .sort(([a], [b]) => Number(count(a.name)) - Number(count(b.name)));
  const departmentIndex = columns.findIndex((c) => key(c) === "department");
  return {
    rows,
    measures,
    group,
    person,
    id,
    ordered,
    matrix,
    attendance,
    exam,
    preferred,
    pairs,
    departmentIndex,
  };
}

export function plotChoices(p, measure) {
  const points = p.rows.filter((r) => Number.isFinite(r[measure.index]));
  const positiveParts =
    p.group &&
    !p.person &&
    !p.id &&
    points.length >= 2 &&
    points.length <= 8 &&
    (count(measure.name) || amount(measure.name)) &&
    !/mean|avg|average|rate|pct|percent/.test(key(measure.name)) &&
    points.every((r) => r[measure.index] >= 0) &&
    points.some((r) => r[measure.index] > 0);
  const kinds = [];
  if (p.pairs.length && p.group) kinds.push("grouped");
  if (p.matrix) kinds.push("heatmap");
  const canScatter = p.measures.some(
    (f) =>
      f !== measure &&
      points.filter((r) => Number.isFinite(r[f.index])).length >= 2,
  );
  if (p.attendance && p.exam && canScatter) kinds.push("scatter");
  if (p.ordered && !p.person) kinds.push("line");
  if (p.group && !p.person && !p.id) kinds.push("bar");
  kinds.push("histogram");
  if (p.group) kinds.push("bar");
  if (canScatter) kinds.push("scatter");
  if (positiveParts) kinds.push("donut");
  if (points.length >= 3) kinds.push("box");
  return unique(kinds);
}

export function requestedPlot(question, available) {
  const words = {
    scatter: /scatter|correlat|relationship between/i,
    histogram: /histogram|distribution/i,
    box: /box\s*(?:and whisker|plot)/i,
    donut: /\b(?:pie|doughnut|donut)\b/i,
    line: /line (chart|graph|plot)|trend/i,
    heatmap: /heat\s*map/i,
    grouped: /grouped bar/i,
    bar: /bar (chart|graph|plot)/i,
  };
  return available.find((k) => words[k]?.test(question)) ?? available[0];
}

export function buildPlot(p, kind, m, second, palette, cutoff, pairIndex = 0) {
  const ml = fieldLabel(m.name),
    rows = p.rows;
  const entries = rows
    .map((r, i) => ({ r, i, v: r[m.index] }))
    .filter((e) => Number.isFinite(e.v));
  const vals = entries.map((e) => e.v);
  const lo = Math.min(...vals),
    hi = Math.max(...vals);
  const studentLabel = (r) =>
    [p.person && r[p.person.index], p.id && r[p.id.index]]
      .filter(nonempty)
      .join(" · ");
  const label = (r) =>
    p.person || p.id ? studentLabel(r) : String(r[p.group.index]);
  const labelValue = (name, v) => fieldLabel(name) + ": " + fmt(v, name);
  const metricTone = (v, r) => {
    if (!isAttendanceRate(m.name)) return palette.series[0];
    const dept = p.departmentIndex >= 0 && r?.[p.departmentIndex];
    const target = cutoff ?? (dept === "MCA" ? 80 : 75);
    return v < target
      ? palette.below
      : v < Math.max(target, 85)
        ? palette.met
        : palette.strong;
  };
  const point = (value, label, ids, tip, color) => ({
    value,
    name: label,
    ids,
    tip,
    ...(color && { itemStyle: { color } }),
  });
  let title,
    caption,
    yLabel,
    xLabel,
    height = 265;
  let xAxis = { type: "value" },
    yAxis = { type: "value" },
    series,
    extra = {};
  if (kind === "histogram") {
    title = isAttendanceRate(m.name)
      ? "Attendance distribution"
      : fieldLabel(m.name) + " distribution";
    const isRate = percent(m.name) && lo >= 0 && hi <= 100;
    const binCount = Math.min(8, Math.ceil(Math.sqrt(vals.length)));
    const edges = isRate
      ? [0, 50, 65, 75, 85, 100]
      : lo === hi
        ? [lo, hi]
        : Array.from({ length: binCount + 1 }, (_, i) =>
            i === binCount ? hi : lo + ((hi - lo) * i) / binCount,
          );
    const bins = edges.slice(1).map((end, j) => {
      const start = edges[j],
        last = j === edges.length - 2;
      const ids = entries
        .filter((e) => e.v >= start && (last ? e.v <= end : e.v < end))
        .map((e) => e.i);
      const name =
        lo === hi && !isRate
          ? fmt(start, m.name)
          : number.format(start) + (last ? "–" : "–<") + fmt(end, m.name);
      const color = isAttendanceRate(m.name)
        ? start >= 85
          ? palette.strong
          : start >= 75
            ? palette.met
            : palette.below
        : palette.series[0];
      return point(
        ids.length,
        name,
        ids,
        name + "\n" + ids.length + " records",
        color,
      );
    });
    const unit =
      p.id && unique(rows.map((r) => r[p.id.index])).length === rows.length
        ? "Students"
        : "Records";
    xAxis = { type: "category", data: bins.map((b) => b.name) };
    yAxis.minInterval = 1;
    yLabel = unit;
    xLabel = ml;
    series = [
      {
        type: "bar",
        data: bins,
        barMaxWidth: 66,
        label: { show: true, position: "top", color: palette.ink },
      },
    ];
  } else if (kind === "scatter") {
    xLabel = ml;
    yLabel = fieldLabel(second.name);
    title = yLabel + " vs " + xLabel;
    const data = entries
      .filter((e) => Number.isFinite(e.r[second.index]))
      .map(({ r, i, v }) => {
        const name = studentLabel(r) || (p.group ? label(r) : "Row " + (i + 1));
        return point(
          [v, r[second.index]],
          name,
          [i],
          name +
            "\n" +
            labelValue(m.name, v) +
            "\n" +
            labelValue(second.name, r[second.index]),
          metricTone(v, r),
        );
      });
    series = [
      { type: "scatter", symbolSize: 10, itemStyle: { opacity: 0.78 }, data },
    ];
    if (percent(m.name) && lo >= 0 && hi <= 100)
      Object.assign(xAxis, { min: 0, max: 100 });
    caption = data.length + " paired observations";
  } else if (kind === "box") {
    title = ml + " spread";
    const ordered = vals.slice().sort((a, b) => a - b);
    const quantile = (q) => {
      const pos = q * (ordered.length - 1),
        i = Math.floor(pos);
      return ordered[i] + (ordered[Math.ceil(pos)] - ordered[i]) * (pos - i);
    };
    const values = [lo, quantile(0.25), quantile(0.5), quantile(0.75), hi];
    const tip = values
      .map(
        (v, i) =>
          ["Minimum", "Lower quartile", "Median", "Upper quartile", "Maximum"][
            i
          ] +
          ": " +
          fmt(v, m.name),
      )
      .join("\n");
    xAxis = { type: "value", scale: true };
    yAxis = { type: "category", data: [ml], axisLabel: { show: false } };
    xLabel = ml;
    series = [
      {
        type: "boxplot",
        layout: "horizontal",
        data: [point(values, ml, [], tip)],
        itemStyle: { color: palette.series[0], borderColor: palette.ink },
      },
    ];
    caption =
      "Min " +
      fmt(lo, m.name) +
      " · Median " +
      fmt(values[2], m.name) +
      " · Max " +
      fmt(hi, m.name);
    height = 175;
  } else if (kind === "heatmap") {
    const [a, b] = p.matrix,
      ax = a.distinct.map(String),
      by = b.distinct.map(String);
    xLabel = fieldLabel(a.name);
    yLabel = fieldLabel(b.name);
    title = ml + " by " + xLabel + " and " + yLabel;
    xAxis = { type: "category", data: ax };
    yAxis = { type: "category", data: by };
    const data = entries
      .filter((e) => nonempty(e.r[a.index]) && nonempty(e.r[b.index]))
      .map(({ r, i, v }) => {
        const name = r[a.index] + " · " + r[b.index];
        return point(
          [ax.indexOf(String(r[a.index])), by.indexOf(String(r[b.index])), v],
          name,
          [i],
          name + "\n" + labelValue(m.name, v),
        );
      });
    extra.visualMap = {
      show: false,
      min: lo,
      max: hi === lo ? lo + 1 : hi,
      inRange: { color: [palette.track, palette.series[0]] },
    };
    series = [
      {
        type: "heatmap",
        data,
        label: {
          show: ax.length <= 8,
          formatter: (a) => number.format(a.value[2]),
          color: palette.ink,
          textBorderColor: palette.surface,
          textBorderWidth: 2,
        },
      },
    ];
    height = Math.max(240, by.length * 26 + 75);
  } else if (kind === "grouped") {
    const [a, b] = p.pairs[pairIndex] ?? p.pairs[0];
    title = count(a.name)
      ? "Group sizes by course"
      : "Mean exam marks by course";
    const names = Number.isFinite(cutoff)
      ? [
          "Below " + cutoff + "% attendance",
          "At least " + cutoff + "% attendance",
        ]
      : [fieldLabel(a.name), fieldLabel(b.name)];
    yAxis = { type: "category", inverse: true, data: rows.map(label) };
    xAxis.type = "value";
    extra.legend = { data: names, top: 0, textStyle: { color: palette.ink } };
    extra.gridTop = 36;
    series = [a, b].map((f, j) => ({
      type: "bar",
      name: names[j],
      barMaxWidth: 12,
      itemStyle: { color: j ? palette.met : palette.below },
      data: rows.map((r, i) =>
        Number.isFinite(r[f.index])
          ? point(
              r[f.index],
              label(r),
              [i],
              label(r) + "\n" + names[j] + ": " + fmt(r[f.index], f.name),
            )
          : null,
      ),
    }));
    height = Math.max(250, rows.length * 37 + 85);
  } else {
    const isLine = kind === "line";
    const ranked = entries
      .slice()
      .sort(
        isLine
          ? (a, b) =>
              String(a.r[p.ordered.index]).localeCompare(
                String(b.r[p.ordered.index]),
                undefined,
                { numeric: true },
              )
          : (a, b) => b.v - a.v,
      );
    const plotted = kind === "bar" ? ranked.slice(0, 12) : ranked;
    const gl = fieldLabel((isLine ? p.ordered : p.group).name);
    title = ml + " by " + gl;
    const data = plotted.map(({ r, i, v }, j) => {
      const name = isLine ? String(r[p.ordered.index]) : label(r);
      return point(
        isLine
          ? [p.ordered.numeric ? r[p.ordered.index] : Date.parse(name), v]
          : v,
        name,
        [i],
        name + "\n" + labelValue(m.name, v),
        kind === "donut"
          ? palette.series[j % palette.series.length]
          : metricTone(v, r),
      );
    });
    if (kind === "donut") {
      series = [
        {
          type: "pie",
          radius: ["42%", "71%"],
          data,
          label: { formatter: "{b}\n{d}%", color: palette.ink },
          avoidLabelOverlap: true,
        },
      ];
      xAxis = yAxis = undefined;
    } else if (isLine) {
      xAxis = p.ordered.numeric
        ? { type: "value", scale: true, minInterval: 1 }
        : { type: "time" };
      yLabel = ml;
      xLabel = gl;
      series = [
        { type: "line", data, symbolSize: 8, showSymbol: data.length <= 50 },
      ];
    } else {
      yAxis = {
        type: "category",
        inverse: true,
        data: data.map((x) => x.name),
      };
      series = [{ type: "bar", data, barMaxWidth: 18 }];
      xLabel = ml;
      height = Math.max(185, data.length * 25 + 75);
      if (data.length < ranked.length)
        caption = "Top " + data.length + " of " + ranked.length + " records";
    }
  }
  const axis = (a, t, vertical) =>
    a && {
      ...a,
      name: t,
      nameLocation: "middle",
      nameGap: vertical ? 47 : 32,
      nameTextStyle: { color: palette.ink },
      axisLabel: {
        color: palette.muted,
        hideOverlap: true,
        ...(a.type === "category" &&
          vertical && { width: 136, overflow: "truncate" }),
        ...a.axisLabel,
      },
      splitLine: {
        show: a.type === "value",
        lineStyle: { color: palette.line },
      },
      axisLine: { lineStyle: { color: palette.line } },
    };
  const { gridTop = 15, ...extensions } = extra;
  const opt = {
    animation: false,
    color: palette.series,
    textStyle: { fontFamily: "sans-serif", color: palette.ink },
    tooltip: {
      trigger: "item",
      confine: true,
      renderMode: "richText",
      formatter: (item) => item.data?.tip ?? "",
    },
    ...extensions,
    series,
  };
  if (xAxis)
    Object.assign(opt, {
      grid: {
        left: yLabel ? 55 : 9,
        right: 22,
        top: gridTop,
        bottom: xLabel ? 43 : 15,
        containLabel: true,
      },
      xAxis: axis(xAxis, xLabel, false),
      yAxis: axis(yAxis, yLabel, true),
    });
  return { title, caption, height, option: opt, observations: vals.length };
}
