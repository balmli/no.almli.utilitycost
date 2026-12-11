/**
 * Norgespris (state-funded fixed electricity price) rules per calendar year.
 *
 * Add a new entry here when the rules for a new year are decided; nothing else needs changing.
 * Sources: https://www.nve.no/reguleringsmyndigheten/kunde/stroem/dette-er-norgespris/
 *          https://www.regjeringen.no/no/aktuelt/norgespris-for-2027-kan-bestilles-fra-5.-januar/id3186516/
 */
export interface NorgesprisYearConfig {
    /** NOK/kWh excl. VAT. */
    priceExcl: number;
    /** kWh per month for a home (bolig). Above the cap the supplier's price applies. */
    capHomeKwh: number;
    /** kWh per month for a cabin / holiday home (fritidsbolig). */
    capCabinKwh: number;
}

export const NORGESPRIS_CONFIG: Record<number, NorgesprisYearConfig> = {
    2026: {priceExcl: 0.40, capHomeKwh: 5000, capCabinKwh: 1000},
    // 2027: government proposal in the state budget (45 øre excl. VAT); caps unchanged as far as known.
    // Verify against regjeringen.no/Elhub once the budget is adopted.
    2027: {priceExcl: 0.45, capHomeKwh: 5000, capCabinKwh: 1000},
};

export const NORGESPRIS_VAT_FACTOR = 1.25;

/**
 * Config for a year. Years before the first configured year use the first; years after the last use the last
 * (the rules are set one year at a time, so keep using the latest known rules until a new year is added).
 */
export const getNorgesprisConfig = (year: number): NorgesprisYearConfig => {
    const years = Object.keys(NORGESPRIS_CONFIG).map(Number).sort((a, b) => a - b);
    const match = [...years].reverse().find(y => y <= year) ?? years[0];
    return NORGESPRIS_CONFIG[match];
};

export const norgesprisCapKwh = (config: NorgesprisYearConfig, propertyType?: string): number =>
    propertyType === 'cabin' ? config.capCabinKwh : config.capHomeKwh;

/** Norgespris incl. VAT, or excl. VAT only when `noVat` (Nordland, Troms and Finnmark). */
export const norgesprisPriceIncl = (config: NorgesprisYearConfig, noVat?: boolean): number =>
    Math.round(100000 * config.priceExcl * (noVat ? 1 : NORGESPRIS_VAT_FACTOR)) / 100000;

/**
 * Settings to change when migrating to the 'Norgespris / financial support' dropdown (supportScheme), which replaces
 * the 'Adjust for financial support' checkbox (adjustFinancialSupport) and the 'Norgespris' price calculation.
 */
export const supportSchemeMigration = (settings: any): Record<string, string> => {
    if (settings.priceCalcMethod === 'norgespris') {
        return {priceCalcMethod: 'nordpool_spot', supportScheme: 'norgespris'};
    }
    if (settings.adjustFinancialSupport === true) {
        return {supportScheme: 'financial_support'};
    }
    return {};
};
