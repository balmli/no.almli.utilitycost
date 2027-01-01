import {expect} from 'chai';

import {DeviceHandler} from '../lib/DeviceHandler';
import {HomeyDevice} from './HomeyDevice';

describe('Update energy', function () {

    describe('Check updateEnergy', function () {
        it('Check updateEnergy 1', async function () {
            const device = new HomeyDevice();
            device.setSettings({
                gridCapacity0_2: 125,
                gridCapacity2_5: 206,
                gridCapacity5_10: 350,
                gridCapacity10_15: 494,
                gridCapacity15_20: 638,
                gridCapacity20_25: 781,
                gridCapacityAverage: "3",
                gridEnergyDay: 0.499,
                gridEnergyNight: 0.399,
                gridEnergyLowWeekends: true,
                gridEnergyLowHoliday: false,
                resetEnergyDaily: true
            });
            device.setCapabilityValue('meter_price_incl', 1.5);
            device.setCapabilityValue('meter_gridprice_incl', 0.5);
            const dh = new DeviceHandler(device);

            await dh.updateEnergy(0, '2021-12-31T23:59:00+01:00');
            await dh.updateEnergy(0, '2022-01-01T00:00:00+01:00');
            await dh.updateEnergy(1, '2022-01-01T01:00:00+01:00');

            //console.log(device.getCapabilityValues());
            expect(device.getCapabilityValue('meter_consumption')).eq(1000);
            expect(device.getCapabilityValue('meter_power.acc')).eq(1);
            expect(device.getCapabilityValue('meter_power.year')).eq(1);
            expect(device.getCapabilityValue('meter_cost_today')).eq(1.5);
            expect(device.getCapabilityValue('meter_cost_yesterday')).eq(0);
            expect(device.getCapabilityValue('meter_cost_month')).eq(1.5);
            expect(device.getCapabilityValue('meter_cost_lastmonth')).eq(0);
            expect(device.getCapabilityValue('meter_cost_year')).eq(1.5);
            expect(device.getCapabilityValue('meter_grid_today')).to.be.closeTo(0.5, 0.00001);
            expect(device.getCapabilityValue('meter_grid_yesterday')).eq(0);
            expect(device.getCapabilityValue('meter_grid_month')).to.be.closeTo(0.5, 0.00001);
            expect(device.getCapabilityValue('meter_grid_lastmonth')).eq(0);
            expect(device.getCapabilityValue('meter_grid_year')).to.be.closeTo(0.5, 0.00001);
            expect(device.getCapabilityValue('meter_cost_capacity')).eq(125);
            expect(device.getCapabilityValue('meter_consumption_hour')).eq(1000);
            expect(device.getCapabilityValue('meter_sum_current')).eq(2);
            expect(device.getCapabilityValue('meter_sum_day')).to.be.closeTo(2, 0.00001);
            expect(device.getCapabilityValue('meter_sum_month')).to.be.closeTo(2, 0.00001);
            expect(device.getCapabilityValue('meter_sum_year')).to.be.closeTo(2, 0.00001);
            expect(device.getCapabilityValue('meter_consumption_maxmonth')).eq(1000);

            await dh.updateEnergy(3, '2022-01-01T02:00:00+01:00');
            //console.log(device.getCapabilityValues());
            expect(device.getCapabilityValue('meter_consumption')).eq(2000);
            expect(device.getCapabilityValue('meter_power.acc')).eq(3);
            expect(device.getCapabilityValue('meter_power.year')).eq(3);
            expect(device.getCapabilityValue('meter_cost_today')).eq(4.5);
            expect(device.getCapabilityValue('meter_cost_yesterday')).eq(0);
            expect(device.getCapabilityValue('meter_cost_month')).eq(4.5);
            expect(device.getCapabilityValue('meter_cost_lastmonth')).eq(0);
            expect(device.getCapabilityValue('meter_cost_year')).eq(4.5);
            expect(device.getCapabilityValue('meter_grid_today')).to.be.closeTo(1.5, 0.00001);
            expect(device.getCapabilityValue('meter_grid_yesterday')).to.be.closeTo(0, 0.00001);
            expect(device.getCapabilityValue('meter_grid_month')).to.be.closeTo(1.5, 0.00001);
            expect(device.getCapabilityValue('meter_grid_lastmonth')).to.be.closeTo(0, 0.00001);
            expect(device.getCapabilityValue('meter_grid_year')).to.be.closeTo(1.5, 0.00001);
            expect(device.getCapabilityValue('meter_cost_capacity')).eq(206);
            expect(device.getCapabilityValue('meter_consumption_hour')).eq(2000);
            expect(device.getCapabilityValue('meter_sum_current')).eq(4);
            expect(device.getCapabilityValue('meter_sum_day')).to.be.closeTo(6, 0.00001);
            expect(device.getCapabilityValue('meter_sum_month')).to.be.closeTo(6, 0.00001);
            expect(device.getCapabilityValue('meter_sum_year')).to.be.closeTo(6, 0.00001);
            expect(device.getCapabilityValue('meter_consumption_maxmonth')).eq(2000);

            await dh.updateEnergy(24, '2022-01-01T23:00:00+01:00');
            //console.log(device.getCapabilityValues());
            expect(device.getCapabilityValue('meter_consumption')).eq(1000);
            expect(device.getCapabilityValue('meter_power.acc')).eq(24);
            expect(device.getCapabilityValue('meter_power.year')).eq(24);
            expect(device.getCapabilityValue('meter_cost_today')).eq(36);
            expect(device.getCapabilityValue('meter_cost_yesterday')).eq(0);
            expect(device.getCapabilityValue('meter_cost_month')).eq(36);
            expect(device.getCapabilityValue('meter_cost_lastmonth')).eq(0);
            expect(device.getCapabilityValue('meter_cost_year')).eq(36);
            expect(device.getCapabilityValue('meter_grid_today')).to.be.closeTo(12, 0.00001);
            expect(device.getCapabilityValue('meter_grid_yesterday')).to.be.closeTo(0, 0.00001);
            expect(device.getCapabilityValue('meter_grid_month')).to.be.closeTo(12, 0.00001);
            expect(device.getCapabilityValue('meter_grid_lastmonth')).to.be.closeTo(0, 0.00001);
            expect(device.getCapabilityValue('meter_grid_year')).to.be.closeTo(12, 0.00001);
            expect(device.getCapabilityValue('meter_cost_capacity')).eq(206);
            expect(device.getCapabilityValue('meter_consumption_hour')).eq(1000);
            expect(device.getCapabilityValue('meter_sum_current')).eq(2);
            expect(device.getCapabilityValue('meter_sum_day')).to.be.closeTo(48, 0.00001);
            expect(device.getCapabilityValue('meter_sum_month')).to.be.closeTo(48, 0.00001);
            expect(device.getCapabilityValue('meter_sum_year')).to.be.closeTo(48, 0.00001);
            expect(device.getCapabilityValue('meter_consumption_maxmonth')).eq(2000);
        });
    });

    describe('Meter resets and repeated readings', function () {
        const createHandler = () => {
            const device = new HomeyDevice();
            device.setSettings({resetEnergyDaily: true});
            device.setCapabilityValue('meter_price_incl', 1.5);
            device.setCapabilityValue('meter_gridprice_incl', 0.5);
            return {device, dh: new DeviceHandler(device)};
        };

        it('A lower reading is a new baseline and does not reduce energy or costs', async function () {
            const {device, dh} = createHandler();
            await dh.updateEnergy(1000, '2022-01-12T10:00:00+01:00');
            await dh.updateEnergy(1002, '2022-01-12T11:00:00+01:00');
            await dh.updateEnergy(0, '2022-01-12T12:00:00+01:00');

            expect(device.getCapabilityValue('meter_energy')).eq(0);
            expect(device.getCapabilityValue('meter_consumption')).eq(0);
            expect(device.getCapabilityValue('meter_power.acc')).closeTo(2, 0.00001);
            expect(device.getCapabilityValue('meter_power.month')).closeTo(2, 0.00001);
            expect(device.getCapabilityValue('meter_power.year')).closeTo(2, 0.00001);
            expect(device.getCapabilityValue('meter_cost_today')).closeTo(3, 0.00001);
            expect(device.getCapabilityValue('meter_grid_today')).closeTo(1, 0.00001);

            await dh.updateEnergy(1, '2022-01-12T13:00:00+01:00');
            expect(device.getCapabilityValue('meter_consumption')).closeTo(1000, 0.00001);
            expect(device.getCapabilityValue('meter_power.month')).closeTo(3, 0.00001);
            expect(device.getCapabilityValue('meter_cost_today')).closeTo(4.5, 0.00001);
        });

        it('A reset across midnight at the end of a month still starts a new day and month', async function () {
            const {device, dh} = createHandler();
            await dh.updateEnergy(0, '2022-01-31T22:00:00+01:00');
            await dh.updateEnergy(2, '2022-01-31T23:50:00+01:00');
            await dh.updateEnergy(0, '2022-02-01T00:10:00+01:00');

            expect(device.getCapabilityValue('meter_power.acc')).closeTo(0, 0.00001);
            expect(device.getCapabilityValue('meter_power.month')).closeTo(0, 0.00001);
            expect(device.getCapabilityValue('meter_power.prevmonth')).closeTo(2, 0.00001);
            expect(device.getCapabilityValue('meter_power.year')).closeTo(2, 0.00001);
            expect(device.getCapabilityValue('meter_cost_today')).closeTo(0, 0.00001);
            expect(device.getCapabilityValue('meter_cost_yesterday')).closeTo(3, 0.00001);
            expect(device.getCapabilityValue('meter_cost_lastmonth')).closeTo(3, 0.00001);
        });

        it('Readings with the same timestamp do not lose energy or give NaN', async function () {
            const {device, dh} = createHandler();
            await dh.updateEnergy(10, '2022-01-12T10:00:00+01:00');
            await dh.updateEnergy(11, '2022-01-12T11:00:00+01:00');
            await dh.updateEnergy(11, '2022-01-12T11:00:00+01:00');
            await dh.updateEnergy(12, '2022-01-12T11:00:00+01:00');
            expect(device.getCapabilityValue('meter_consumption')).closeTo(1000, 0.00001);
            expect(device.getCapabilityValue('meter_power.month')).closeTo(1, 0.00001);

            await dh.updateEnergy(13, '2022-01-12T12:00:00+01:00');
            expect(device.getCapabilityValue('meter_power.month')).closeTo(3, 0.00001);
            expect(device.getCapabilityValue('meter_cost_today')).closeTo(4.5, 0.00001);
        });

        it('Invalid numbers are ignored', async function () {
            const {device, dh} = createHandler();
            await dh.updateEnergy(10, '2022-01-12T10:00:00+01:00');
            await dh.updateEnergy(NaN, '2022-01-12T10:30:00+01:00');
            await dh.updateConsumption(NaN, '2022-01-12T10:40:00+01:00');
            await dh.updateEnergy(11, '2022-01-12T11:00:00+01:00');
            expect(device.getCapabilityValue('meter_energy')).eq(11);
            expect(device.getCapabilityValue('meter_power.month')).closeTo(1, 0.00001);
        });
    });

});
