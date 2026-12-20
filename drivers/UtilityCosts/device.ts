'use strict';

import moment from 'moment-timezone';
import {Device} from "homey";

import {
    NordpoolOptions,
    NordpoolPrice,
    NordpoolPrices,
    PriceFetcher,
    PriceFetcherMethod,
    PricesFetchClient
} from '@balmli/homey-utility-prices';

import {BaseDevice} from '../../lib/BaseDevice';

import {DeviceSettings} from '../../lib/types';
import {
  exportCapabilities, exportEnabled, ExportState, ExportUpdate,
} from '../../lib/exportAccounting';
import {gridSettingsChanged, selectGridSettings, toDeviceGridSettings} from '../../lib/gridSettings';
import {supportSchemeMigration} from '../../lib/norgespris';
import {GridPriceFetcher, GridPricesFetchClient, GridSettingsConfig} from "@balmli/homey-grid-prices";

module.exports = class UtilityCostsDevice extends BaseDevice {

    pricesFetchClient!: PricesFetchClient;
    priceFetcher!: PriceFetcher;
    gridPricesFetchClient!: GridPricesFetchClient;
    gridPriceFetcher!: GridPriceFetcher;
    lastGridPricesDay?: string;
    private exportPriceRetries = new Map<string, number>();
    private exportPriceDecimals?: number;

    async onInit(): Promise<void> {
        super.onInit();
        await this.migrate();
        const addedExport = await this.addRemoveCapabilities(this.getSettings());
        this.pricesFetchClient = new PricesFetchClient({logger: this.logger});
        this.priceFetcher = new PriceFetcher({
            logger: this.logger,
            pricesFetchClient: this.pricesFetchClient,
            device: this,
        });
        this.gridPricesFetchClient = new GridPricesFetchClient({logger: this.logger});
        this.gridPriceFetcher = new GridPriceFetcher({
            logger: this.logger,
            pricesFetchClient: this.gridPricesFetchClient,
            device: this,
        });
        this.priceFetcher.on('prices', this.pricesEvent.bind(this));
        this.priceFetcher.on('monthlyAverage', this.monthlyAveragePriceEvent.bind(this));
        this.priceFetcher.on('priceChanged', this.pricesChangedEvent.bind(this));
        this.gridPriceFetcher.on('gridPrices', this.gridPricesEvent.bind(this));
        this.setFetcherOptions(this.getSettings());
        if (!addedExport) await this.syncExport({ at: Date.now() });
        this.priceFetcher.start();
        this.gridPriceFetcher.start();
        this.scheduleCheckTime(5);
        this.logger.verbose(this.getName() + ' -> device initialized');
    }

    onDeleted() {
        super.onDeleted();
        this.priceFetcher.destroy();
        this.gridPriceFetcher.destroy();
    }

    async addRemoveCapabilities(settings: any) {
      let addedExport = false;
      for (const id of exportCapabilities) {
        if (exportEnabled(settings) && !this.hasCapability(id)) {
          await this.addCapability(id);
          addedExport = true;
        } else if (!exportEnabled(settings) && this.hasCapability(id)) {
          await this.removeCapability(id);
        }
      }
      if (addedExport || !exportEnabled(settings)) this.exportPriceDecimals = undefined;
      if (settings.supportScheme === 'financial_support') {
        if (!this.hasCapability('meter_financial_support')) {
          await this.addCapability('meter_financial_support');
        }
      } else {
        if (this.hasCapability('meter_financial_support')) {
          await this.removeCapability('meter_financial_support');
        }
      }
      return addedExport;
    }

    setFetcherOptions(settings: any) {
        this.priceFetcher.setNordpoolOptions({currency: 'NOK', priceArea: settings.priceArea});
        const needsSpot = settings.priceCalcMethod === 'nordpool_spot' || settings.exportPriceCalcMethod === 'nordpool_spot';
        this.priceFetcher.setFetchMethod(needsSpot ?
            PriceFetcherMethod.nordpool :
            PriceFetcherMethod.disabled);
        this.priceFetcher.setAdjustFinancialSupport(settings.supportScheme === 'financial_support');
        this.priceFetcher.setFetchMonthlyAverage(true);
        const fetchIntervalMinutes = 15;
        const fetchIntervalSeconds = fetchIntervalMinutes * 60;
        
        this.gridPriceFetcher.setGridOptions({gridCompany: settings.gridCompany});

        let syncTime = this.getStoreValue('syncTime');
        if (typeof syncTime !== 'number') {
            syncTime = Number(syncTime);
        }
        if (!Number.isFinite(syncTime) || syncTime < 0) {
            syncTime = undefined;
        }
        if (syncTime === undefined || syncTime >= fetchIntervalSeconds) {
            syncTime = Math.floor(Math.random() * fetchIntervalSeconds);
            this.setStoreValue('syncTime', syncTime).catch((err: any) => this.logger.error(err));
        }
        this.priceFetcher.setFetchTime(syncTime);
        // Grid prices remain hourly; offset by one second to avoid simultaneous requests.
        this.gridPriceFetcher.setFetchTime((syncTime + 1) % 3600);
    }

    async migrate() {
        try {
            if (!this.hasCapability('meter_sum_current')) {
                await this.addCapability('meter_sum_current');
            }
            if (!this.hasCapability('meter_sum_month')) {
                await this.addCapability('meter_sum_month');
            }
            if (!this.hasCapability('meter_gridprice_incl')) {
                await this.addCapability('meter_gridprice_incl');
            }
            if (!this.hasCapability('meter_cost_year')) {
                await this.addCapability('meter_cost_year');
                await this.setCapabilityValue('meter_cost_year', this.getCapabilityValue('meter_cost_month') || 0);
            }
            if (!this.hasCapability('meter_grid_year')) {
                await this.addCapability('meter_grid_year');
                await this.setCapabilityValue('meter_grid_year', this.getCapabilityValue('meter_grid_month') || 0);
            }
            if (!this.hasCapability('meter_sum_day')) {
                await this.addCapability('meter_sum_day');
            }
            if (!this.hasCapability('meter_sum_year')) {
                await this.addCapability('meter_sum_year');
            }
            if (!this.hasCapability('meter_price_sum')) {
                await this.addCapability('meter_price_sum');
            }
            if (!this.hasCapability('meter_consumption')) {
                await this.addCapability('meter_consumption');
            }
            if (!this.hasCapability('meter_power.acc')) {
                await this.addCapability('meter_power.acc');
            }
            if (!this.hasCapability('meter_power.year')) {
                await this.addCapability('meter_power.year');
            }
            if (!this.hasCapability('meter_energy')) {
                await this.addCapability('meter_energy');
            }
            const migVersion = this.getStoreValue('version');
            if (!!migVersion && migVersion < 2) {
                const consumptionMinute = this.getStoreValue('consumptionMinute');
                if (consumptionMinute !== undefined && consumptionMinute !== null) {
                    this._dh.getStoreValues().consumptionMinute = consumptionMinute;
                    this.unsetStoreValue('consumptionMinute').catch((err: any) => this.logger.error(err));
                }
                const lastConsumptionUpdate = this.getStoreValue('lastConsumptionUpdate');
                if (lastConsumptionUpdate !== undefined && lastConsumptionUpdate !== null) {
                    this._dh.getStoreValues().lastConsumptionUpdate = lastConsumptionUpdate;
                    this.unsetStoreValue('lastConsumptionUpdate').catch((err: any) => this.logger.error(err));
                }
                this._dh.getStoreValues().highest_10_hours = [];
                if (!!this.getCapabilityValue(`meter_consumption_maxmonth`)) {
                    const startOfDay = moment().startOf('day').valueOf();
                    this._dh.getStoreValues().highest_10_hours!.push({
                        startOfDay,
                        consumption: this.getCapabilityValue(`meter_consumption_maxmonth`)
                    });
                }
                await this._dh.storeStoreValues();
            }
            if (!!migVersion && migVersion < 3) {
                if (!this.hasCapability('meter_cost_capacity')) {
                    await this.addCapability('meter_cost_capacity');
                    try {
                        const consumptionMaxmonth = this.getCapabilityValue('meter_consumption_maxmonth');
                        const gridCapacityCost = this._dh.getGridCapacity(consumptionMaxmonth);
                        await this.setCapabilityValue(`meter_cost_capacity`, gridCapacityCost);
                    } catch (err1) {
                        this.logger.error(err1);
                    }
                }
            }
            if (!!migVersion && migVersion < 4) {
                const meter_power_year = this.getCapabilityValue('meter_power.year');
                const meter_cost_capacity = this.getCapabilityValue('meter_cost_capacity');
                await this.removeCapability('meter_cost_capacity');
                await this.removeCapability('meter_power.year');
                if (!this.hasCapability('meter_power.month')) {
                    await this.addCapability('meter_power.month');
                }
                await this.addCapability('meter_power.year');
                await this.addCapability('meter_cost_capacity');
                await this.setCapabilityValue('meter_power.year', meter_power_year).catch((err: any) => this.logger.error(err));
                await this.setCapabilityValue('meter_cost_capacity', meter_cost_capacity).catch((err: any) => this.logger.error(err));
            }
            if (!!migVersion && migVersion < 5) {
                const meter_power_year = this.getCapabilityValue('meter_power.year');
                const meter_cost_capacity = this.getCapabilityValue('meter_cost_capacity');
                await this.removeCapability('meter_cost_capacity');
                await this.removeCapability('meter_power.year');
                if (!this.hasCapability('meter_power.prevmonth')) {
                    await this.addCapability('meter_power.prevmonth');
                    await this.setCapabilityValue('meter_power.prevmonth', 0).catch((err: any) => this.logger.error(err));
                }
                await this.addCapability('meter_power.year');
                await this.addCapability('meter_cost_capacity');
                await this.setCapabilityValue('meter_power.year', meter_power_year).catch((err: any) => this.logger.error(err));
                await this.setCapabilityValue('meter_cost_capacity', meter_cost_capacity).catch((err: any) => this.logger.error(err));
                if (!this.hasCapability('meter_avg_daily_spot')) {
                    await this.addCapability('meter_avg_daily_spot');
                }
                if (!this.hasCapability('meter_avg_monthly_spot')) {
                    await this.addCapability('meter_avg_monthly_spot');
                }
                if (!this.hasCapability('meter_avg_daily_consumption')) {
                    await this.addCapability('meter_avg_daily_consumption');
                }
            }
            if (!!migVersion && migVersion < 6) {
                if (!this.hasCapability('meter_cost_today_excl')) {
                    await this.addCapability('meter_cost_today_excl');
                }
            }
            if (!!migVersion && migVersion < 7) {
                const priceDecimals = this.getSetting('priceDecimals');
                await this.updatePriceDecimals(priceDecimals);
            }
            if (!!migVersion && migVersion < 8) {
                await this.migrateSupportScheme();
            }
            await this.setStoreValue('version', 8).catch((err: any) => this.logger.error(err));
            this.logger.info(this.getName() + ' -> migrated OK');
        } catch (err) {
            this.logger.error(err);
        }
    }

    /**
     * 'Adjust for financial support' (adjustFinancialSupport) is replaced by the 'Norgespris / financial support'
     * dropdown (supportScheme).
     */
    async migrateSupportScheme() {
        const newSettings = supportSchemeMigration(this.getSettings());
        if (Object.keys(newSettings).length > 0) {
            await this.setSettings(newSettings);
            this._dh.setSettings({...this.getSettings()});
            this.logger.info(`Migrated settings: ${JSON.stringify(newSettings)}`);
        }
    }

    async onSettings({oldSettings, newSettings, changedKeys}: {
        oldSettings: any;
        newSettings: any;
        changedKeys: string[];
    }): Promise<string | void> {
        if (changedKeys.includes('costFormula')) {
            this._dh.validateCostFormula(newSettings.costFormula);
        }
        if (changedKeys.includes('exportCostFormula') || changedKeys.includes('exportPriceCalcMethod')) {
            this._dh.validateExportFormula(newSettings);
        }
        if (changedKeys.includes('costFormulaFixedAmount')) {
            this._dh.validateCostFormulaFixedAmount(newSettings.costFormulaFixedAmount);
        }
        if (changedKeys.includes('priceDecimals')) {
            await this.updatePriceDecimals(newSettings.priceDecimals);
        }
        if (changedKeys.includes('gridEnergyDayStart') || changedKeys.includes('gridEnergyDayEnd')) {
            if (!(newSettings.gridEnergyDayStart < newSettings.gridEnergyDayEnd)) {
                throw new Error(this.homey.__('settings.gridEnergyDayStartBeforeEnd'));
            }
        }
        const ds: DeviceSettings = {
            ...newSettings
        };
        this.logger.debug(`Settings: DeviceSettings:`, ds);
        const at = Date.now();
        await this.commandQueue.add(async () => {
            const addedExport = await this.addRemoveCapabilities(newSettings);
            this._dh.setSettings(ds);
            const enablingExport = exportEnabled(ds) && !exportEnabled(oldSettings);
            if (!addedExport && !enablingExport) await this.syncExport({ at });
        });
        this.setFetcherOptions(newSettings);
        if (!exportEnabled(ds)) this.pricesFetchClient.clearStorage(this);
        this.gridPricesFetchClient.clearStorage(this);
        this.priceFetcher.start();
        this.gridPriceFetcher.start();
        this.scheduleCheckTime(5);
    }

    async pricesEvent(prices: NordpoolPrices) {
        if (this._dh.getSettings().priceCalcMethod === 'nordpool_spot') {
            await this._dh.spotPricesCalculation(prices);
        }
        await this.refreshExport();
    }

    async monthlyAveragePriceEvent(monthlyAverage: number | undefined) {
        await this.setCapabilityValue(`meter_avg_monthly_spot`, monthlyAverage).catch((err: any) => this.logger.error(err));
    }

    async pricesChangedEvent(currentPrice: NordpoolPrice) {
        if (this._dh.getSettings().priceCalcMethod === 'nordpool_spot') {
            await this._dh.spotPriceCalculation(currentPrice);
        }
        await this.refreshExport();
    }

    async syncExport(update: ExportUpdate, cache = new Map<string, NordpoolPrices>()) {
        await this._dh.updateExport(update, (day, priceArea) => {
            const key = `${day}-${priceArea}`;
            if (!cache.has(key)) {
                const date = moment(day);
                cache.set(key, this.pricesFetchClient.getPrices(this, date, date, { currency: 'NOK', priceArea }));
            }
            return cache.get(key)!;
        });
    }

    async recoverExportPrices() {
        if (!exportEnabled(this._dh.getSettings())) return;
        const state: ExportState | undefined = this.getStoreValue('exportAccounting');
        const now = Date.now();
        for (const [key, retryAt] of this.exportPriceRetries) {
            if (now >= retryAt) this.exportPriceRetries.delete(key);
        }
        for (const entry of state?.pending ?? []) {
            const priceArea = entry.rate.area;
            if (!priceArea) continue;
            const day = moment(entry.at).startOf('day');
            const key = `${day.valueOf()}-${priceArea}`;
            if (this.exportPriceRetries.has(key)) continue;
            this.exportPriceRetries.set(key, now + 3600000);
            const prices = await this.pricesFetchClient.nordpool.fetchPricesForDay(day, { currency: 'NOK', priceArea });
            if (prices?.length && !this._deleted) {
                const at = Date.now();
                await this.commandQueue.add(() => this.syncExport({ at }, new Map([[key, prices]])));
            }
            break;
        }
    }

    async refreshExport() {
        if (!exportEnabled(this._dh.getSettings())) return;
        const at = Date.now();
        await this.commandQueue.add(async () => {
            const settings = this._dh.getSettings();
            if (!exportEnabled(settings)) return;
            await this.syncExport({ at });
            const decimals = settings.priceDecimals === 'DEC2' ? 2 : 5;
            if (decimals !== this.exportPriceDecimals) {
                await this.setCapabilityOptions('meter_export_price', { decimals });
                this.exportPriceDecimals = decimals;
            }
        }).catch((err: Error) => this.logger.error(err));
    }

    async onUpdateExportEnergy(energy: number) {
        const at = Date.now();
        await this.commandQueue.add(() => this.syncExport({ at, energy }));
    }

    async onUpdateExportPrice(price: number) {
        const at = Date.now();
        await this.commandQueue.add(() => this.syncExport({ at, price }));
    }

    async onMeterResetAll() {
        const at = Date.now();
        await this.commandQueue.add(async () => {
            await super.onMeterResetAll();
            await this.syncExport({ at, reset: true });
        });
    }

    async gridPricesEvent(prices: GridSettingsConfig) {
        this.logger.debug(`Received Grid prices: ${JSON.stringify(prices)}`);
        await this.applyGridPrices(prices, moment());
    }

    /**
     * Apply the grid settings valid at the given time, both to the device settings and to the device handler.
     */
    async applyGridPrices(prices: GridSettingsConfig | undefined, aDate: any) {
        try {
            const current = selectGridSettings(prices?.settings, aDate);
            if (!current) {
                return;
            }
            const gridSettings = toDeviceGridSettings(current);
            const settings = this.getSettings();
            if (!gridSettingsChanged(settings, gridSettings)) {
                return;
            }
            this.logger.info(`Got current Grid prices: ${JSON.stringify(gridSettings)}`);
            const ds: DeviceSettings = {
                ...settings,
                ...gridSettings
            };
            await this.setSettings(gridSettings);
            this._dh.setSettings(ds);
        } catch (err) {
            this.logger.error('Applying grid prices failed:', err);
        }
    }

    /**
     * Re-apply the stored grid prices when the local date changes, so new prices are used from local midnight.
     */
    async checkGridPricesForNewDay(localTime: any) {
        const day = moment(localTime).format('YYYY-MM-DD');
        if (this.lastGridPricesDay === day) {
            return;
        }
        this.lastGridPricesDay = day;
        const gridCompany = this.getSetting('gridCompany');
        if (!gridCompany || gridCompany === 'not_set') {
            return;
        }
        const prices = this.gridPricesFetchClient.getPrices(this, {gridCompany});
        await this.applyGridPrices(prices, localTime);
    }

    async doCheckTime() {
        if (this._deleted) {
            return;
        }
        try {
            this.clearCheckTime();
            const localTime = moment();
            const settings = this.getSettings();
            if (this._dh.isNorgespris()) {
                await this._dh.norgesprisCalculation(localTime);
            } else if (settings.priceCalcMethod === 'fixed') {
                await this.onFixedPrices();
            }
            await this.checkGridPricesForNewDay(localTime);
            await this._dh.gridPriceCalculation(localTime);
            if (this._dh.getStoreValues().consumptionMinute) {
                await this.commandQueue.add(async () => {
                    if (this._dh.getStoreValues().consumptionMinute) await this._dh.updateConsumption(undefined, moment());
                });
            }
            await this.refreshExport();
            this.recoverExportPrices().catch((err) => this.logger.error(err));
        } catch (err) {
            this.logger.error(err);
        } finally {
            await this._dh.storeStoreValues();
            this.scheduleCheckTime();
        }
    }

    async onFixedPrices() {
        try {
            await this._dh.fixedPriceCalculation();
        } catch (err) {
            this.logger.error(err);
        }
    }

    async onUpdatePrice(price: number) {
        this.logger.debug(`New price: ${price}`);
        await this._dh.updatePrice(price);
    }

    async onUpdateConsumption(consumption: number) {
        this.logger.debug(`New consumption: ${consumption}`);
        const now = moment();
        await this.commandQueue.add(async () => {
            this._dh.getStoreValues().consumptionMinute = true;
            await this._dh.updateConsumption(consumption, now);
            await this.afterImport(now.valueOf());
        });
    }

    async onUpdateEnergy(energy: number) {
        this.logger.debug(`New energy: ${energy}`);
        const now = moment();
        await this.commandQueue.add(async () => {
            this._dh.getStoreValues().consumptionMinute = false;
            await this._dh.updateEnergy(energy, now);
            await this.afterImport(now.valueOf());
        });
    }

    async afterImport(at: number) {
        if (!exportEnabled(this._dh.getSettings())) return;
        await this._dh.storeStoreValues();
        const state: ExportState | undefined = this.getStoreValue('exportAccounting');
        if (state && state.day === moment(at).startOf('day').valueOf()) {
            await this._dh.publishExport(state, this.getCapabilityValue('meter_export_price'));
        } else {
            await this.syncExport({ at });
        }
    }

    async onSetUtilityCostsSettings(args: any) {
        try {
            let ds: DeviceSettings = {
                ...this.getSettings()
            };
            if (args.costFormula !== undefined) ds.costFormula = args.costFormula;
            if (args.costFormulaFixedAmount !== undefined) ds.costFormulaFixedAmount = args.costFormulaFixedAmount;
            await this.setSettings(ds);
            this._dh.setSettings(ds);
            this.scheduleCheckTime(2);
        } catch (err) {
            this.logger.error('onSetUtilityCostsSettings', err);
        }
    }

    async onSetGridCapacitySettings(args: any) {
        try {
            let ds: DeviceSettings = {
                ...this.getSettings()
            };
            if (args.gridCapacity0_2 !== undefined) ds.gridCapacity0_2 = args.gridCapacity0_2;
            if (args.gridCapacity2_5 !== undefined) ds.gridCapacity2_5 = args.gridCapacity2_5;
            if (args.gridCapacity5_10 !== undefined) ds.gridCapacity5_10 = args.gridCapacity5_10;
            if (args.gridCapacity10_15 !== undefined) ds.gridCapacity10_15 = args.gridCapacity10_15;
            if (args.gridCapacity15_20 !== undefined) ds.gridCapacity15_20 = args.gridCapacity15_20;
            if (args.gridCapacity20_25 !== undefined) ds.gridCapacity20_25 = args.gridCapacity20_25;
            await this.setSettings(ds);
            this._dh.setSettings(ds);
            this.scheduleCheckTime(2);
        } catch (err) {
            this.logger.error('onSetGridCapacitySettings', err);
        }
    }

    async onSetGridEnergySettings(args: any) {
        try {
            let ds: DeviceSettings = {
                ...this.getSettings()
            };
            if (args.gridEnergyDay !== undefined) ds.gridEnergyDay = args.gridEnergyDay;
            if (args.gridEnergyNight !== undefined) ds.gridEnergyNight = args.gridEnergyNight;
            if (args.gridEnergyLowWeekends !== undefined) ds.gridEnergyLowWeekends = args.gridEnergyLowWeekends === 'true';
            await this.setSettings(ds);
            this._dh.setSettings(ds);
            this.scheduleCheckTime(2);
        } catch (err) {
            this.logger.error('onSetGridEnergySettings', err);
        }
    }

    getPrices() {
        const settings = this.getSettings();
        const norgespris = settings.supportScheme === 'norgespris';
        if (settings.priceCalcMethod === 'nordpool_spot') {
            const {fromDate, toDate, options} = this.getFetchParameters();
            const slots = this._dh.priceList(this.pricesFetchClient.getPrices(this as Device, fromDate, toDate, options));
            if (slots.length > 0 || !norgespris) {
                return slots;
            }
        }
        if (settings.priceCalcMethod === 'fixed' || norgespris) {
            const utilityPrice = this.getCapabilityValue(`meter_price_incl`) || 0;
            const dayStart = moment().startOf('day');
            const durationMinutes = 15;
            const slotCount = (24 * 60) / durationMinutes;
            return Array.from({length: slotCount}, (_, i) => {
                const startsAt = dayStart.clone().add(i * durationMinutes, 'minutes');
                const endsAt = startsAt.clone().add(durationMinutes, 'minutes');
                const time = startsAt.unix();
                const price = utilityPrice + this._dh.calcGridPrice(startsAt);
                return {
                    time,
                    startsAt,
                    endsAt,
                    durationMinutes,
                    price,
                    spotPriceExcl: utilityPrice,
                };
            });
        }
        return [];
    }

    getFetchParameters() {
        const settings = this.getSettings();
        const fromDate = moment().add(-1, 'day');
        const toDate = moment().add(1, 'day');
        const options: NordpoolOptions = {currency: 'NOK', priceArea: settings.priceArea};
        return {fromDate, toDate, options}
    }

    getGridCosts() {
        const settings = this.getSettings();
        return [
            {limit: 2000, price: settings.gridCapacity0_2},
            {limit: 5000, price: settings.gridCapacity2_5},
            {limit: 10000, price: settings.gridCapacity5_10},
            {limit: 15000, price: settings.gridCapacity10_15},
            {limit: 20000, price: settings.gridCapacity15_20},
            {limit: 25000, price: settings.gridCapacity20_25},
        ];
    }

    async onFetchConfigData(args: any) {
        try {
            const storeValues = this._dh.getStoreValues();
            const highest_hours = storeValues.highest_10_hours ? storeValues.highest_10_hours : [];
            const highest_1 = highest_hours.length > 0 ? highest_hours[0].consumption : 0;
            const highest_2 = highest_hours.length > 1 ? highest_hours[1].consumption : 0;
            const highest_3 = highest_hours.length > 2 ? highest_hours[2].consumption : 0;
            const prices = JSON.stringify(this.getPrices());
            const highest_10_hours = JSON.stringify(highest_hours);
            const device_settings = JSON.stringify(this._dh.getSettings());
            return {
                highest_1,
                highest_2,
                highest_3,
                highest_10_hours,
                prices,
                device_settings,
            };
        } catch (err) {
            this.logger.error('onFetchConfigData', err);
        }
    };

}
