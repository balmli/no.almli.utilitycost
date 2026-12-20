export class DeviceSettings {
    priceCalcMethod!: string;
    priceArea!: string;
    costFormula!: string;
    exportPriceCalcMethod?: 'disabled' | 'nordpool_spot' | 'fixed' | 'flow';
    exportCostFormula?: string;
    costFormulaFixedAmount!: string;
    supportScheme?: string;
    norgesprisPropertyType?: string;
    norgesprisNoVat?: boolean;

    gridCapacity0_2!: number;
    gridCapacity2_5!: number;
    gridCapacity5_10!: number;
    gridCapacity10_15!: number;
    gridCapacity15_20!: number;
    gridCapacity20_25!: number;
    gridCapacity25_50?: number;
    gridCapacity50_75?: number;
    gridCapacity75_100?: number;
    gridCapacity100_plus?: number;
    gridCapacityAverage!: string;

    gridEnergyDay!: number;
    gridEnergyNight!: number;
    gridEnergyLowWeekends!: boolean;
    gridEnergyLowHoliday?: boolean;
    gridEnergyDayStart?: number;
    gridEnergyDayEnd?: number;

    priceDecimals!: 'DEC2' | 'DEC5';
    dailyConsumptionExclTaxes!: string;
    resetEnergyDaily!: boolean;
}

export class StartValues {
    now!: any;
    thisUpdate!: number;
    lastUpdate?: number;
    startOfHour!: number;
    startOfDay!: number;
    startOfMonth!: number;
    startOfYear!: number;
    newHour!: boolean;
    newDay!: boolean;
    newMonth!: boolean;
    newYear!: boolean;
}

export class MaxConsumptionDay {
    startOfDay!: number;
    consumption!: number;
}

export class StoreValues {
    consumptionMinute?: boolean;
    lastConsumptionUpdate?: number;
    highest_10_hours?: MaxConsumptionDay[];
    prevCapacityCost?: number;
    lastSpotPrice?: number;
    lastFlowPrice?: number;
}

export class DeviceHandlerOptions {
    addFixedUtilityCosts?: boolean;
    addCapabilityCosts?: boolean;
}

export const DEFAULT_DEVICE_HANDLER_OPTIONS: DeviceHandlerOptions = {
    addFixedUtilityCosts: true,
    addCapabilityCosts: true,
}
