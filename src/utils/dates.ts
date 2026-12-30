const DAY = 24 * 60 * 60 * 1000;

// Calendar days, held as midnight UTC like Postgres dates are: the plan has no
// time zone, Monday's dinner is Monday's wherever the phone is.
export const parseDay = (day: string): Date => new Date(`${day}T00:00:00.000Z`);
export const formatDay = (date: Date): string => date.toISOString().slice(0, 10);
export const addDays = (date: Date, days: number): Date => new Date(date.getTime() + days * DAY);
export const daysBetween = (from: Date, to: Date): number => Math.round((to.getTime() - from.getTime()) / DAY);

// 1 is Monday, 7 is Sunday.
export const weekdayOf = (date: Date): number => date.getUTCDay() || 7;
