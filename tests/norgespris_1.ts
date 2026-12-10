import {expect} from 'chai';
import moment from 'moment-timezone';

import {DeviceHandler} from '../lib/DeviceHandler';
import {getNorgesprisConfig, norgesprisCapKwh, norgesprisPriceIncl} from '../lib/norgespris';
import {HomeyDevice} from './HomeyDevice';

const create = async (overrides: Record<string, any> = {}) => {
    const device = new HomeyDevice();
    await device.setSettings({
        priceCalcMethod: 'norgespris',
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
            expect(device.getCapabilityValue('meter_price_incl')).eq(0.5);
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
});
