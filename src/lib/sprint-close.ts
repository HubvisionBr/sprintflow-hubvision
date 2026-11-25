import { addDays, differenceInCalendarDays, format, parseISO } from "date-fns";

/** "Sprint 7" → "Sprint 8"; sem número no fim → "<título> 2". */
export function nextSprintTitle(title: string) {
  const m = /^(.*?)(\d+)(\D*)$/.exec(title.trim());
  return m ? `${m[1]}${Number(m[2]) + 1}${m[3]}` : `${title.trim()} 2`;
}

/** A próxima sprint começa no dia seguinte ao fim desta, com a mesma duração. */
export function nextSprintDates(start: string, end: string) {
  const length = Math.max(0, differenceInCalendarDays(parseISO(end), parseISO(start)));
  const nextStart = addDays(parseISO(end), 1);
  return {
    start_date: format(nextStart, "yyyy-MM-dd"),
    end_date: format(addDays(nextStart, length), "yyyy-MM-dd"),
  };
}
