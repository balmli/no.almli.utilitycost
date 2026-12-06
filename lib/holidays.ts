import moment from 'moment-timezone';

/**
 * Norwegian public holidays ("helligdager") used by the grid companies for the low grid energy price.
 * Fixed: 1 Jan, 1 May, 17 May, 25 Dec, 26 Dec.
 * Moving (relative to Easter Sunday): Maundy Thursday (-3), Good Friday (-2), Easter Sunday (0), Easter Monday (+1),
 * Ascension Day (+39), Whit Sunday (+49) and Whit Monday (+50).
 */
const FIXED_HOLIDAYS = ['01-01', '05-01', '05-17', '12-25', '12-26'];
const EASTER_OFFSETS = [-3, -2, 0, 1, 39, 49, 50];

const cache = new Map<number, Set<string>>();

/**
 * Easter Sunday for the given year (Gregorian calendar, anonymous algorithm).
 * @return [month (1-12), day]
 */
export const easterSunday = (year: number): [number, number] => {
    const a = year % 19;
    const b = Math.floor(year / 100);
    const c = year % 100;
    const d = Math.floor(b / 4);
    const e = b % 4;
    const f = Math.floor((b + 8) / 25);
    const g = Math.floor((b - f + 1) / 3);
    const h = (19 * a + b - d - g + 15) % 30;
    const i = Math.floor(c / 4);
    const k = c % 4;
    const l = (32 + 2 * e + 2 * i - h - k) % 7;
    const m = Math.floor((a + 11 * h + 22 * l) / 451);
    const month = Math.floor((h + l - 7 * m + 114) / 31);
    const day = ((h + l - 7 * m + 114) % 31) + 1;
    return [month, day];
};

const holidaysForYear = (year: number): Set<string> => {
    let holidays = cache.get(year);
    if (!holidays) {
        const [month, day] = easterSunday(year);
        const easter = moment.utc([year, month - 1, day]);
        holidays = new Set<string>([
            ...FIXED_HOLIDAYS.map(md => `${year}-${md}`),
            ...EASTER_OFFSETS.map(offset => easter.clone().add(offset, 'days').format('YYYY-MM-DD'))
        ]);
        cache.set(year, holidays);
    }
    return holidays;
};

/**
 * Is the given local date a Norwegian public holiday?
 * The date is evaluated in the default timezone (set from the Homey clock).
 */
export const isNorwegianHoliday = (aDate: any): boolean => {
    const local = moment(aDate);
    return holidaysForYear(local.year()).has(local.format('YYYY-MM-DD'));
};
