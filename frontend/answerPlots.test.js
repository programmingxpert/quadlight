import test from "node:test";
import assert from "node:assert/strict";
import {
  buildPlot,
  plotChoices,
  profileAnswer,
  requestedPlot,
} from "./answerPlots.js";

const palette = {
  series: ["teal", "blue"],
  below: "orange",
  met: "lime",
  strong: "green",
};
const build = (p, kind) => buildPlot(p, kind, p.preferred, p.exam, palette, 75);

test("a large attendance roster charts every returned value and keeps source row IDs", () => {
  const values = [0, 49, 50, 64, 65, 74, 75, 84, 85, 100, null];
  const rows = Array.from({ length: 84 }, (_, i) => [
    "U" + i,
    "Same name",
    values[i % values.length],
  ]);
  const p = profileAnswer(["student_id", "full_name", "attendance_pct"], rows);
  const choices = plotChoices(p, p.preferred);
  assert.equal(
    requestedPlot("Show BCA student attendance", choices),
    "histogram",
  );
  assert(!choices.includes("scatter"));
  const bins = build(p, "histogram").option.series[0].data;
  const expected = rows
    .map((row, i) => (row[2] === null ? -1 : i))
    .filter((i) => i >= 0);
  assert.deepEqual(
    bins.flatMap((d) => d.ids).sort((a, b) => a - b),
    expected,
  );
  assert.deepEqual(
    bins.map((d) => d.ids.filter((i) => i <= 10)),
    [
      [0, 1],
      [2, 3],
      [4, 5],
      [6, 7],
      [8, 9],
    ],
  );
  assert.equal(build(p, "bar").option.series[0].data.length, 12);
  assert.equal(build(p, "box").option.series[0].data[0].value.length, 5);
});

test("paired measurements automatically produce a scatter plot and skip incomplete pairs", () => {
  const p = profileAnswer(
    ["student_id", "attendance_pct", "mean_exam_marks"],
    [
      ["A", 75, 61],
      ["B", 85, 70],
      ["C", null, 55],
    ],
  );
  assert.equal(plotChoices(p, p.preferred)[0], "scatter");
  assert.deepEqual(
    build(p, "scatter").option.series[0].data.map((d) => d.value),
    [
      [75, 61],
      [85, 70],
    ],
  );
});

test("group totals, dates, paired course summaries and matrices select compatible charts", () => {
  const p = profileAnswer(
    ["department", "student_count"],
    [
      ["BCA", 84],
      ["MCA", 82],
    ],
  );
  assert.equal(plotChoices(p, p.preferred)[0], "bar");
  assert.equal(build(p, "donut").option.series[0].type, "pie");
  assert.equal(
    requestedPlot("Show this as a pie chart", plotChoices(p, p.preferred)),
    "donut",
  );
  const dated = profileAnswer(
    ["due_date", "outstanding_fees"],
    [
      ["2026-12-15", 10],
      ["2026-11-01", 12],
    ],
  );
  assert.deepEqual(
    build(dated, "line").option.series[0].data.map((d) => d.value),
    [
      [Date.parse("2026-11-01"), 12],
      [Date.parse("2026-12-15"), 10],
    ],
  );
  const grouped = profileAnswer(
    ["course_name", "below_mean_exam_marks", "at_or_above_mean_exam_marks"],
    [
      ["A", 20, 40],
      ["B", 40, null],
    ],
  );
  assert.equal(plotChoices(grouped, grouped.preferred)[0], "grouped");
  assert.equal(build(grouped, "grouped").option.series.length, 2);
  const matrix = profileAnswer(
    ["semester", "department", "student_count"],
    [
      [2, "BCA", 3],
      [4, "BCA", 6],
      [4, "MCA", 9],
    ],
  );
  assert.equal(plotChoices(matrix, matrix.preferred)[0], "heatmap");
  assert.equal(build(matrix, "heatmap").option.series[0].data.length, 3);
  assert.equal(
    profileAnswer(
      ["student_id", "semester"],
      [
        [1, 2],
        [2, 4],
      ],
    ),
    null,
  );
});
