import {expect} from 'chai';
import moment from 'moment-timezone';

import {DeviceHandler} from '../lib/DeviceHandler';
import {getNorgesprisConfig, norgesprisCapKwh, norgesprisPriceIncl, supportSchemeMigration} from '../lib/norgespris';
import {HomeyDevice} from './HomeyDevice';

/** Norgespris incl. VAT for the current year, so tests do not break when the year changes. */
const thisYearPriceIncl = () => norgesprisPriceIncl(getNorgesprisConfig(new Date().getFullYear()));

const create = async (overrides: Record<string, any> = {}) => {
    const device = new HomeyDevice();
    await device.setSettings({
        priceCalcMethod: 'nordpool_spot',
        supportScheme: 'norgespris',
        costFormula: 'PRICE_NORDPOOL * 1.25 + 0.0299',
        norgesprisPropertyType: 'home',
        gridEnergyDay: 0,
        gridEnergyNight: 0,
        gridEnergyLowWeekends: false,
        ...overrides
    });
    return {device, dh: new DeviceHandler(device)};
};

describe('Norgespris', function () {

    describe('Config per year', function () {
        it('2026', function () {
            const c = getNorgesprisConfig(2026);
            expect(c.priceExcl).eq(0.40);
            expect(norgesprisCapKwh(c, 'home')).eq(5000);
            expect(norgesprisCapKwh(c, 'cabin')).eq(1000);
            expect(norgesprisPriceIncl(c)).eq(0.5);
            expect(norgesprisPriceIncl(c, true)).eq(0.4);
        });
        it('2027', function () {
            const c = getNorgesprisConfig(2027);
            expect(c.priceExcl).eq(0.45);
            expect(norgesprisPriceIncl(c)).eq(0.5625);
        });
        it('Years outside the config use the nearest year', function () {
            expect(getNorgesprisConfig(2025).priceExcl).eq(0.40);
            expect(getNorgesprisConfig(2030).priceExcl).eq(0.45);
        });
    });

    describe('Price calculation', function () {
        it('Uses the price of the year below the cap', async function () {
            const {device, dh} = await create();
            await device.setCapabilityValue('meter_power.month', 100);
            await dh.norgesprisCalculation(moment('2026-12-10T12:00:00'));
            expect(device.getCapabilityValue('meter_price_incl')).eq(0.5);
            expect(device.getCapabilityValue('meter_price_excl')).eq(0.40);
            await dh.norgesprisCalculation(moment('2027-01-10T12:00:00'));
            expect(device.getCapabilityValue('meter_price_incl')).eq(0.5625);
            expect(device.getCapabilityValue('meter_price_excl')).eq(0.45);
        });
        it('No VAT in Nord-Norge', async function () {
            const {device, dh} = await create({norgesprisNoVat: true});
            await dh.norgesprisCalculation(moment('2027-01-10T12:00:00'));
            expect(device.getCapabilityValue('meter_price_incl')).eq(0.45);
        });
        it('Adds the grid price to the sum', async function () {
            const {device, dh} = await create();
            await device.setCapabilityValue('meter_gridprice_incl', 0.3);
            await dh.norgesprisCalculation(moment('2026-12-10T12:00:00'));
            expect(device.getCapabilityValue('meter_price_sum')).to.be.closeTo(0.8, 0.00001);
        });
        it('Uses the spot price above the home cap', async function () {
            const {device, dh} = await create();
            await dh.spotPriceCalculation(1);
            expect(device.getCapabilityValue('meter_price_incl')).to.be.closeTo(thisYearPriceIncl(), 0.00001);
            await device.setCapabilityValue('meter_power.month', 5000);
            await dh.spotPriceCalculation(1);
            expect(device.getCapabilityValue('meter_price_excl')).eq(1);
            expect(device.getCapabilityValue('meter_price_incl')).to.be.closeTo(1.2799, 0.0001);
        });
        it('Cabin cap is 1000 kWh', async function () {
            const {device, dh} = await create({norgesprisPropertyType: 'cabin'});
            await dh.spotPriceCalculation(1);
            await device.setCapabilityValue('meter_power.month', 999);
            await dh.norgesprisCalculation();
            expect(dh.isAboveNorgesprisCap()).eq(false);
            await device.setCapabilityValue('meter_power.month', 1000);
            expect(dh.isAboveNorgesprisCap()).eq(true);
        });
    });

    describe('Agreement price above the cap', function () {
        it('Fixed price: Norgespris below the cap, the fixed price above it', async function () {
            const {device, dh} = await create({priceCalcMethod: 'fixed', costFormula: '1.5'});
            await dh.fixedPriceCalculation();
            expect(device.getCapabilityValue('meter_price_incl')).to.be.closeTo(thisYearPriceIncl(), 0.00001);
            await device.setCapabilityValue('meter_power.month', 5000);
            await dh.fixedPriceCalculation();
            expect(device.getCapabilityValue('meter_price_incl')).eq(1.5);
            expect(device.getCapabilityValue('meter_price_excl')).eq(1.2);
        });
        it('Fixed price without Norgespris is unchanged', async function () {
            const {device, dh} = await create({priceCalcMethod: 'fixed', costFormula: '1.5', supportScheme: 'none'});
            await dh.fixedPriceCalculation();
            expect(device.getCapabilityValue('meter_price_incl')).eq(1.5);
        });
        it('From flow: Norgespris below the cap, the flow price above it', async function () {
            const {device, dh} = await create({priceCalcMethod: 'flow'});
            await dh.updatePrice(2);
            expect(device.getCapabilityValue('meter_price_incl')).to.be.closeTo(thisYearPriceIncl(), 0.00001);
            await device.setCapabilityValue('meter_power.month', 5000);
            await dh.updatePrice(2);
            expect(device.getCapabilityValue('meter_price_incl')).eq(2);
            expect(device.getCapabilityValue('meter_price_excl')).eq(1.6);
        });
        it('From flow without Norgespris is unchanged', async function () {
            const {device, dh} = await create({priceCalcMethod: 'flow', supportScheme: 'none'});
            await dh.updatePrice(2);
            expect(device.getCapabilityValue('meter_price_incl')).eq(2);
        });
    });

    describe('Migration to supportScheme', function () {
        it('Adjust for financial support becomes Financial support', function () {
            expect(supportSchemeMigration({priceCalcMethod: 'nordpool_spot', adjustFinancialSupport: true}))
                .deep.eq({supportScheme: 'financial_support'});
        });
        it('No financial support: nothing to change', function () {
            expect(supportSchemeMigration({priceCalcMethod: 'fixed', adjustFinancialSupport: false})).deep.eq({});
            expect(supportSchemeMigration({priceCalcMethod: 'fixed'})).deep.eq({});
        });
        it('Price calculation Norgespris becomes spot with Norgespris', function () {
            expect(supportSchemeMigration({priceCalcMethod: 'norgespris', adjustFinancialSupport: true}))
                .deep.eq({priceCalcMethod: 'nordpool_spot', supportScheme: 'norgespris'});
        });
    });

    describe('Review fixes', function () {
        it('Zero spot price is passed to the formula', async function () {
            const {dh} = await create();
            expect(dh.evaluatePrice('PRICE_NORDPOOL * 1.25 + 0.03', 0)).to.be.closeTo(0.03, 0.00001);
        });
        it('Month energy from an earlier month does not count as above the cap', async function () {
            const {device, dh} = await create();
            await device.setCapabilityValue('meter_power.month', 6000);
            dh.getStoreValues().lastConsumptionUpdate = moment('2026-12-31T23:59:00').valueOf();
            dh.getStoreValues().lastSpotPrice = 1;
            expect(dh.isAboveNorgesprisCap(moment('2026-12-31T23:59:30'))).eq(true);
            expect(dh.isAboveNorgesprisCap(moment('2027-01-01T00:00:00'))).eq(false);
            await dh.norgesprisCalculation(moment('2027-01-01T00:00:00'));
            expect(device.getCapabilityValue('meter_price_incl')).eq(0.5625);
        });
        it('Rollover through updateConsumption bills the new month at Norgespris', async function () {
            const {device, dh} = await create();
            await device.setCapabilityValue('meter_power.month', 6000);
            await device.setCapabilityValue('meter_price_incl', 1.28);
            await device.setCapabilityValue('meter_price_excl', 1);
            dh.getStoreValues().lastSpotPrice = 1;
            dh.getStoreValues().lastConsumptionUpdate = moment('2026-12-31T23:59:00').valueOf();
            await dh.updateConsumption(1000, moment('2027-01-01T00:00:30'));
            expect(device.getCapabilityValue('meter_price_incl')).eq(0.5625);
            expect(device.getCapabilityValue('meter_power.month')).to.be.lessThan(1);
        });
        it('Switches to the spot price in the update that reaches the cap', async function () {
            const {device, dh} = await create();
            await device.setCapabilityValue('meter_power.month', 4995);
            dh.getStoreValues().lastSpotPrice = 1;
            dh.getStoreValues().lastConsumptionUpdate = moment('2027-01-15T12:00:00').valueOf();
            await dh.updateConsumption(100000, moment('2027-01-15T12:06:00'));
            expect(device.getCapabilityValue('meter_price_excl')).eq(1);
        });
        it('The last spot price survives a restart', async function () {
            const {device, dh} = await create();
            await dh.spotPriceCalculation(1);
            await dh.storeStoreValues();
            await device.setCapabilityValue('meter_power.month', 5000);
            const dh2 = new DeviceHandler(device);
            await dh2.norgesprisCalculation();
            expect(device.getCapabilityValue('meter_price_excl')).eq(1);
            expect(device.getCapabilityValue('meter_price_incl')).to.be.closeTo(1.2799, 0.0001);
        });
        const slot = (iso: string, price: number) => {
            const startsAt = moment(iso);
            return {startsAt, endsAt: startsAt.clone().add(60, 'minutes'), time: startsAt.unix(), durationMinutes: 60, price};
        };
        it('Price list: Norgespris below the cap', async function () {
            const {dh} = await create();
            const list = dh.priceList([slot('2026-12-10T12:00:00', 1)]);
            expect(list[0].price).eq(0.5);
            expect(list[0].spotPriceExcl).eq(0.4);
        });
        it('Price list: spot above the cap, Norgespris again in the next month', async function () {
            const {device, dh} = await create();
            await device.setCapabilityValue('meter_power.month', 5000);
            dh.getStoreValues().lastConsumptionUpdate = moment('2026-12-10T11:59:00').valueOf();
            const list = dh.priceList([slot('2026-12-10T12:00:00', 1), slot('2027-01-01T00:00:00', 1)]);
            expect(list[0].price).to.be.closeTo(1.2799, 0.0001);
            expect(list[0].spotPriceExcl).eq(1);
            expect(list[1].price).eq(0.5625);
            expect(list[1].spotPriceExcl).eq(0.45);
        });
        it('Price list: the spot method is unchanged', async function () {
            const {dh} = await create({supportScheme: 'none'});
            const list = dh.priceList([slot('2026-12-10T12:00:00', 1)]);
            expect(list[0].price).to.be.closeTo(1.2799, 0.0001);
            expect(list[0].spotPriceExcl).eq(1);
        });
        it('No financial support with Norgespris', async function () {
            const {device, dh} = await create();
            await device.setCapabilityValue('meter_financial_support', 0);
            await device.setCapabilityValue('meter_price_excl', 2);
            await device.setCapabilityValue('meter_price_incl', 2.5);
            dh.getStoreValues().lastConsumptionUpdate = moment('2027-01-15T12:00:00').valueOf();
            await dh.updateConsumption(1000, moment('2027-01-15T12:01:00'));
            expect(device.getCapabilityValue('meter_financial_support')).eq(0);
        });
        it('Financial support uses the threshold of the year', async function () {
            for (const [year, expected] of [[2026, 0.9 * (2 - 0.77) / 60], [2027, 0.9 * (2 - 0.79) / 60]]) {
                const {device, dh} = await create({supportScheme: 'financial_support'});
                await device.setCapabilityValue('meter_financial_support', 0);
                await device.setCapabilityValue('meter_price_excl', 2);
                await device.setCapabilityValue('meter_price_incl', 2.5);
                dh.getStoreValues().lastConsumptionUpdate = moment(`${year}-01-15T12:00:00`).valueOf();
                await dh.updateConsumption(1000, moment(`${year}-01-15T12:01:00`));
                expect(device.getCapabilityValue('meter_financial_support')).to.be.closeTo(expected, 1e-9);
            }
        });
    });
});
