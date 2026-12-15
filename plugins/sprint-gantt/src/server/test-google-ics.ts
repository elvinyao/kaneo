export const event = (lines: string[]) =>
  ["BEGIN:VEVENT", ...lines, "END:VEVENT"].join("\r\n");

// The shape Google serves, trimmed to the cases that matter.
export const SAMPLE_ICS = [
  "BEGIN:VCALENDAR",
  "X-WR-CALNAME:日本の祝日",
  event([
    "DTSTART;VALUE=DATE:20270101",
    "DTEND;VALUE=DATE:20270102",
    "SUMMARY:元日",
    "DESCRIPTION:祝日",
  ]),
  event([
    "DTSTART;VALUE=DATE:20270203",
    "SUMMARY:節分",
    "DESCRIPTION:祭日\\n祭日を非表示にするには、Google カレンダーの [設定] > [日",
    " 本の祝日] に移動してください",
  ]),
  event([
    "DTSTART;VALUE=DATE:20270322",
    "SUMMARY:春分の日 振替休日",
    "DESCRIPTION:祝日",
  ]),
  "END:VCALENDAR",
].join("\r\n");
