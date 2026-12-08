import type { AnniversaryCelebrant } from '../types.ts';

/** Birthday and anniversary recognition week: Thursday–Wednesday. */
export function recognitionWindow(now = new Date()) {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  start.setDate(start.getDate() + (7 - start.getDay()) % 7 - 3);
  const end = new Date(start); end.setDate(start.getDate() + 7);
  const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  return { start: ymd(start), end: ymd(end) };
}

/** Calendar occurrences, not copies of the underlying annual birthday/anniversary record. */
export function completedAnnualOccurrences<T>(items: T[], dateOf: (item:T)=>string, today:string, createdOf: (item:T)=>string|undefined) {
  const year=Number(today.slice(0,4));
  const window=recognitionWindow(new Date(today+'T12:00:00'));
  const occurrences:Array<{item:T;date:string;year:number}>=[];
  for(const item of items) {
    const start=Math.max(2026,Number(createdOf(item)?.slice(0,4)) || 2026,Number(dateOf(item).slice(0,4)) || 2026);
    for(let occurrenceYear=start;occurrenceYear<=year;occurrenceYear++) {
      const date=`${occurrenceYear}-${dateOf(item).slice(5)}`;
      const parsed=new Date(date+'T12:00:00');
      if(!Number.isFinite(parsed.getTime()) || (parsed.getMonth()+1 !== Number(date.slice(5,7)) && date.slice(5) !== '02-29')) continue;
      if(date<today && !(date>=window.start && date<window.end)) occurrences.push({item,date,year:occurrenceYear});
    }
  }
  return occurrences;
}
/** Existing yearsCount is the count at the stored date, including legacy records. */
export function anniversaryStartingYear(item: AnniversaryCelebrant): number | undefined {
  const count=item.yearsCount ?? item.years_count;
  return count == null ? undefined : Number(item.anniversaryDate.slice(0,4))-count;
}
export function anniversaryYears(item: AnniversaryCelebrant, year: number): number | undefined {
  const start=anniversaryStartingYear(item);
  return start == null ? undefined : Math.max(0,year-start);
}
/** Use the correct year for a recognition week spanning New Year. */
export function annualRecognitionYear(date: string, now = new Date()): number {
  const {start,end}=recognitionWindow(now);
  for (const year of new Set([Number(start.slice(0,4)),Number(end.slice(0,4))])) {
    const occurrence=`${year}-${date.slice(5)}`;
    if (occurrence>=start && occurrence<end) return year;
  }
  return now.getFullYear();
}
