/* Which nights are peak and which are normal. The admin decides, in Seasons and prices.
   Keep this file identical to mobile/src/services/seasons.js, so the website and the app charge the same. */

/* Used only until the season_periods table exists: peak all year except 15 June to 15 September */
const BUILT_IN = [{ kind: 'peak', starts_on: '2026-09-16', ends_on: '2027-06-14', every_year: true }];
let rules = BUILT_IN;

/* Newest first: when two periods cover the same night, the one added last wins */
export const setSeasons = (list) => {
    rules = list ? [...list].sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || ''))) : BUILT_IN;
};

const pad = (n) => String(n).padStart(2, '0');
/* 'YYYY-MM-DD' stays as it is; a Date is read in the visitor's own time zone */
export const toDay = (date) => (typeof date === 'string' ? date.slice(0, 10) : `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`);
export const asDate = (day) => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d); };
export const say = (day, options) => asDate(day).toLocaleDateString('en-GB', options);
export const addDays = (day, n) => { const d = asDate(day); d.setDate(d.getDate() + n); return toDay(d); };
/* Every night of a stay. The check-out day is not a night. */
export const nightsOf = (checkIn, checkOut) => {
    const list = [];
    if (checkIn && checkOut) for (let day = toDay(checkIn); day < toDay(checkOut) && list.length < 730; day = addDays(day, 1)) list.push(day);
    return list;
};

const covers = (rule, day) => {
    const from = rule.starts_on.slice(0, 10), to = rule.ends_on.slice(0, 10);
    if (!rule.every_year) return day >= from && day <= to;
    if (addDays(from, 364) <= to) return true; // a whole year, every year
    const a = from.slice(5), b = to.slice(5), d = day.slice(5);
    return a <= b ? d >= a && d <= b : d >= a || d <= b; // the second form runs over New Year
};

/* The period that decides this night, or undefined: nights nobody marked are normal */
export const seasonRule = (date) => rules.find((r) => covers(r, toDay(date)));
export const isHighSeason = (date) => seasonRule(date)?.kind === 'peak';
