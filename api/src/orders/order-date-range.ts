import { TZDate } from '@date-fns/tz';
import { addDays, startOfDay } from 'date-fns';

export const BUSINESS_TIME_ZONE = 'Asia/Bishkek';

function startOfBusinessDay(dateOnly: string) {
  const [year, month, day] = dateOnly.split('-').map(Number);

  const dateInBusinessZone = new TZDate(
    year,
    month - 1,
    day,
    BUSINESS_TIME_ZONE,
  );

  return startOfDay(dateInBusinessZone);
}

export function getBusinessDateRange(
  startDate?: string,
  endDate?: string,
): {
  start: Date | undefined;
  endExclusive: Date | undefined;
} {
  const startInBusinessZone = startDate
    ? startOfBusinessDay(startDate)
    : undefined;

  const endExclusiveInBusinessZone = endDate
    ? addDays(startOfBusinessDay(endDate), 1)
    : undefined;

  return {
    start: startInBusinessZone
      ? new Date(startInBusinessZone.getTime())
      : undefined,
    endExclusive: endExclusiveInBusinessZone
      ? new Date(endExclusiveInBusinessZone.getTime())
      : undefined,
  };
}
