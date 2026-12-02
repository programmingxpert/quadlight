export const topics = [
  {
    id: "attendance",
    hint: "attendance by department",
    matches: /attendan|absen|present/i,
  },
  {
    id: "fees",
    hint: "outstanding fees",
    matches: /fees?|unpaid|owe|owing|balance|payment/i,
  },
  {
    id: "marks",
    hint: "exam marks by course",
    matches: /exam|marks?|scores?|grades?/i,
  },
  {
    id: "enrollment",
    hint: "student enrollment",
    matches: /enrol|admission|students?/i,
  },
];
