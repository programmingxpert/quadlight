export const strongAttendance = 85;
const programTargets = new Map([
  ["BCA", 75],
  ["BSc Data Science", 75],
  ["MCA", 80],
]);
export const programTarget = (department) =>
  programTargets.get(department) ?? 75;

export function attendanceTone(percent, target = 75, unreachable = false) {
  if (!Number.isFinite(percent) || percent < 0 || percent > 100)
    return undefined;
  if (percent < target) return unreachable ? "short" : "below";
  return percent >= strongAttendance ? "strong" : "met";
}

export const attendanceLabel = {
  below: "Below target",
  short: "Beyond classes left",
  met: "Meets target",
  strong: "Strong attendance",
};

export function attendanceTitle(percent, target = 75, unreachable = false) {
  const tone = attendanceTone(percent, target, unreachable);
  return tone && `${attendanceLabel[tone]} · ${target}% target`;
}

export const isAttendanceRate = (name) =>
  typeof name === "string" &&
  /^(?:(?:average|avg|overall|mean|course)_)?attendance_(?:pct|percent|percentage)$/i.test(
    name,
  );
