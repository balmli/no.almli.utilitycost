import moment from 'moment-timezone';

import {DEFAULT_GRID_DAY_END, DEFAULT_GRID_DAY_START} from "./DeviceHandler";

/**
 * Default values for grid settings that are optional in data/gridprices.json.
 * They are applied when an entry doesn't specify them, so that switching to another
 * grid company (or another period) doesn't keep values from the previous one.
 */
export const OPTIONAL_GRID_SETTINGS_DEFAULTS: Record<string, any> = {
    gridCapacity25_50: 0,
    gridCapacity50_75: 0,
    gridCapacity75_100: 0,
    gridCapacity100_plus: 0,
    gridEnergyLowHoliday: false,
    gridEnergyDayStart: DEFAULT_GRID_DAY_START,
    gridEnergyDayEnd: DEFAULT_GRID_DAY_END,
};

const GRID_SETTING_KEYS = [
    'gridCapacity0_2',
    'gridCapacity2_5',
    'gridCapacity5_10',
    'gridCapacity10_15',
    'gridCapacity15_20',
    'gridCapacity20_25',
    'gridCapacityAverage',
    'gridEnergyDay',
    'gridEnergyNight',
    'gridEnergyLowWeekends',
    ...Object.keys(OPTIONAL_GRID_SETTINGS_DEFAULTS),
];

/**
 * Select the grid settings valid at the given time.
 * 'validFrom' (YYYY-MM-DD) is interpreted as local midnight in the Homey timezone.
 */
export const selectGridSettings = (settings: any, aDate: any): any | undefined => {
    if (!settings) {
        return undefined;
    }
    if (!Array.isArray(settings)) {
        return settings;
    }
    const now = moment(aDate);
    let current: any = undefined;
    let currentFrom: moment.Moment | undefined = undefined;
    for (const setting of settings) {
        const validFrom = setting.validFrom ? moment(setting.validFrom, 'YYYY-MM-DD') : moment(0);
        if (now.isSameOrAfter(validFrom) && (!currentFrom || validFrom.isAfter(currentFrom))) {
            current = setting;
            currentFrom = validFrom;
        }
    }
    return current ?? settings[0];
};

/**
 * Convert an entry from data/gridprices.json to device settings:
 * only known grid setting keys, with defaults for the optional ones.
 */
export const toDeviceGridSettings = (setting: any): Record<string, any> => {
    const result: Record<string, any> = {};
    for (const key of GRID_SETTING_KEYS) {
        const value = setting[key] !== undefined && setting[key] !== null ? setting[key] : OPTIONAL_GRID_SETTINGS_DEFAULTS[key];
        if (value !== undefined) {
            result[key] = value;
        }
    }
    return result;
};

/**
 * Are the given grid settings different from the current settings?
 */
export const gridSettingsChanged = (current: any, next: Record<string, any>): boolean =>
    Object.keys(next).some(key => current[key] !== next[key]);
