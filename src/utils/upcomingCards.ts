export type UpcomingCardStatus = 'next-up' | 'upcoming';

/** Mark the nearest future entry "Next up", from the full list, independently of search. No second "Upcoming" badge (Marius, Dec 15). */
export function upcomingCardStatuses<T extends { id: string }>(
  items: T[], dateOf: (item: T) => string | undefined, today: string,
  eligible: (item: T) => boolean = () => true,
): Map<string, UpcomingCardStatus> {
  const candidates = items.filter(item => {
    const date = dateOf(item);
    return !!date && /^\d{4}-\d{2}-\d{2}$/.test(date) && date > today && eligible(item);
  }).sort((a, b) => dateOf(a)!.localeCompare(dateOf(b)!));
  return new Map(candidates.slice(0, 1).map(item => [item.id, 'next-up' as const]));
}
