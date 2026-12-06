import {expect} from 'chai';
import moment from 'moment-timezone';

import {DeviceHandler} from '../lib/DeviceHandler';
import {easterSunday, isNorwegianHoliday} from '../lib/holidays';
import {gridSettingsChanged, selectGridSettings, toDeviceGridSettings} from '../lib/gridSettings';
import {HomeyDevice} from './HomeyDevice';

const time = (s: string) => moment.tz(s, 'Europe/Oslo');

const BKK_2026 = {
    validFrom: '2026-01-01',
    gridCapacity0_2: 155,
    gridCapacity2_5: 250,
    gridCapacity5_10: 415,
    gridCapacity10_15: 600,
    gridCapacity15_20: 770,
    gridCapacity20_25: 940,
    gridCapacity25_50: 1800,
    gridCapacity50_75: 2650,
    gridCapacity75_100: 3500,
    gridCapacity100_plus: 6900,
    gridCapacityAverage: '3',
    gridEnergyDay: 0.4613,
    gridEnergyNight: 0.2329,
    gridEnergyLowWeekends: true,
    gridEnergyLowHoliday: true,
};

const BKK_2027 = {
    validFrom: '2027-01-01',
    gridCapacity0_2: 200,
    gridCapacity2_5: 325,
    gridCapacity5_10: 550,
    gridCapacity10_15: 1000,
    gridCapacity15_20: 1350,
    gridCapacity20_25: 1700,
    gridCapacity25_50: 2050,
    gridCapacity50_75: 3975,
    gridCapacity75_100: 5950,
    gridCapacity100_plus: 9000,
    gridCapacityAverage: '3',
    gridEnergyDay: 0.60,
    gridEnergyNight: 0.30,
    gridEnergyLowWeekends: true,
    gridEnergyLowHoliday: true,
    gridEnergyDayStart: 8,
    gridEnergyDayEnd: 20,
};

const createDeviceHandler = async (settings: Record<string, any>) => {
    const device = new HomeyDevice();
    await device.setSettings(settings);
    const dh = new DeviceHandler(device);
    return {device, dh};
};

describe('Grid tariff', function () {

    describe('Norwegian holidays', function () {
        it('Easter Sunday', function () {
            expect(easterSunday(2026)).to.deep.equal([4, 5]);
            expect(easterSunday(2027)).to.deep.equal([3, 28]);
            expect(easterSunday(2028)).to.deep.equal([4, 16]);
        });
        it('Holidays 2027', function () {
            ['2027-01-01', '2027-03-25', '2027-03-26', '2027-03-28', '2027-03-29', '2027-05-01',
                '2027-05-06', '2027-05-16', '2027-05-17', '2027-12-25', '2027-12-26']
                .forEach(d => expect(isNorwegianHoliday(time(`${d} 12:00`)), d).to.equal(true));
        });
        it('Not holidays', function () {
            ['2027-03-24', '2027-03-30', '2027-05-18', '2027-12-24', '2027-12-31']
                .forEach(d => expect(isNorwegianHoliday(time(`${d} 12:00`)), d).to.equal(false));
        });
        it('Holiday boundaries in local time', function () {
            expect(isNorwegianHoliday(time('2027-05-17 00:00'))).to.equal(true);
            expect(isNorwegianHoliday(time('2027-05-17 23:59'))).to.equal(true);
            expect(isNorwegianHoliday(time('2027-05-18 00:00'))).to.equal(false);
        });
    });

    describe('Grid energy price', function () {
        it('Default day window 06-22 when not set', async function () {
            const {dh} = await createDeviceHandler({gridEnergyDay: 0.5, gridEnergyNight: 0.3, gridEnergyLowWeekends: true});
            expect(dh.calcGridPrice(time('2027-01-04 05:59'))).to.equal(0.3);
            expect(dh.calcGridPrice(time('2027-01-04 06:00'))).to.equal(0.5);
            expect(dh.calcGridPrice(time('2027-01-04 21:59'))).to.equal(0.5);
            expect(dh.calcGridPrice(time('2027-01-04 22:00'))).to.equal(0.3);
        });
        it('Holidays ignored unless gridEnergyLowHoliday', async function () {
            const {dh} = await createDeviceHandler({gridEnergyDay: 0.5, gridEnergyNight: 0.3, gridEnergyLowWeekends: true});
            expect(dh.calcGridPrice(time('2027-05-17 12:00'))).to.equal(0.5);
        });
        it('BKK 2027: 08-20, low on weekends and holidays', async function () {
            const {dh} = await createDeviceHandler(BKK_2027);
            expect(dh.calcGridPrice(time('2027-01-04 07:59'))).to.equal(0.30);
            expect(dh.calcGridPrice(time('2027-01-04 08:00'))).to.equal(0.60);
            expect(dh.calcGridPrice(time('2027-01-04 19:59'))).to.equal(0.60);
            expect(dh.calcGridPrice(time('2027-01-04 20:00'))).to.equal(0.30);
            expect(dh.calcGridPrice(time('2027-01-09 12:00'))).to.equal(0.30);
            expect(dh.calcGridPrice(time('2027-01-10 12:00'))).to.equal(0.30);
            expect(dh.calcGridPrice(time('2027-01-01 12:00'))).to.equal(0.30);
            expect(dh.calcGridPrice(time('2027-05-06 12:00'))).to.equal(0.30);
            expect(dh.calcGridPrice(time('2027-05-17 12:00'))).to.equal(0.30);
            expect(dh.calcGridPrice(time('2027-05-18 12:00'))).to.equal(0.60);
            expect(dh.calcGridPrice(time('2027-12-24 12:00'))).to.equal(0.60);
        });
        it('Day window on DST days uses local hours', async function () {
            const {dh} = await createDeviceHandler({...BKK_2027, gridEnergyLowWeekends: false, gridEnergyLowHoliday: false});
            // 2027-03-28 is Easter Sunday and DST start, 2027-10-31 is DST end
            expect(dh.calcGridPrice(time('2027-03-28 07:59'))).to.equal(0.30);
            expect(dh.calcGridPrice(time('2027-03-28 08:00'))).to.equal(0.60);
            expect(dh.calcGridPrice(time('2027-10-31 07:59'))).to.equal(0.30);
            expect(dh.calcGridPrice(time('2027-10-31 08:00'))).to.equal(0.60);
            expect(dh.calcGridPrice(time('2027-10-31 20:00'))).to.equal(0.30);
        });
        it('gridPriceCalculation sets capabilities', async function () {
            const {device, dh} = await createDeviceHandler(BKK_2027);
            await device.setCapabilityValue('meter_price_incl', 1);
            await dh.gridPriceCalculation(time('2027-01-04 08:00'));
            expect(device.getCapabilityValue('meter_gridprice_incl')).to.equal(0.60);
            expect(device.getCapabilityValue('meter_price_sum')).to.equal(1.60);
        });
    });

    describe('Grid capacity', function () {
        it('Six tiers when the tiers above 25 kW are not set', async function () {
            const {dh} = await createDeviceHandler({
                gridCapacity0_2: 1, gridCapacity2_5: 2, gridCapacity5_10: 3,
                gridCapacity10_15: 4, gridCapacity15_20: 5, gridCapacity20_25: 6,
                gridCapacity25_50: 0,
            });
            expect(dh.getGridCapacity(30000)).to.equal(6);
            expect(dh.getGridCapacityLevel(30000)).to.equal(5);
            expect(dh.getGridCapacity(120000)).to.equal(6);
            expect(dh.getGridCapacityLevel(120000)).to.equal(5);
        });
        it('Ten tiers for BKK 2027', async function () {
            const {dh} = await createDeviceHandler(BKK_2027);
            const limits = [0, 2000, 5000, 10000, 15000, 20000, 25000, 50000, 75000, 100000];
            const prices = [200, 325, 550, 1000, 1350, 1700, 2050, 3975, 5950, 9000];
            limits.forEach((wh, level) => {
                expect(dh.getGridCapacityLevel(wh), `${wh}`).to.equal(level);
                expect(dh.getGridCapacity(wh), `${wh}`).to.equal(prices[level]);
                if (level > 0) {
                    expect(dh.getGridCapacityLevel(wh - 1), `${wh - 1}`).to.equal(level - 1);
                }
            });
        });
        it('Only the tiers that are set are used', async function () {
            const {dh} = await createDeviceHandler({...BKK_2027, gridCapacity50_75: 0, gridCapacity75_100: 0, gridCapacity100_plus: 0});
            expect(dh.getGridCapacity(80000)).to.equal(2050);
            expect(dh.getGridCapacityLevel(80000)).to.equal(6);
        });
    });

    describe('Grid settings from gridprices.json', function () {
        const settings = [{...BKK_2026}, {...BKK_2027}];

        it('validFrom is local midnight', function () {
            expect(selectGridSettings(settings, time('2026-12-31 23:59:59')).validFrom).to.equal('2026-01-01');
            expect(selectGridSettings(settings, time('2027-01-01 00:00:00')).validFrom).to.equal('2027-01-01');
        });
        it('Not a list', function () {
            expect(selectGridSettings(BKK_2027, time('2020-01-01'))).to.equal(BKK_2027);
            expect(selectGridSettings(undefined, time('2020-01-01'))).to.equal(undefined);
        });
        it('Before the first entry, use the first entry', function () {
            expect(selectGridSettings(settings, time('2020-01-01')).validFrom).to.equal('2026-01-01');
        });
        it('Defaults for optional settings and no unknown keys', function () {
            const ds = toDeviceGridSettings({...BKK_2026, gridCapacity25_50: undefined, unknownKey: 1});
            expect(ds.validFrom).to.equal(undefined);
            expect(ds.unknownKey).to.equal(undefined);
            expect(ds.gridEnergyDayStart).to.equal(6);
            expect(ds.gridEnergyDayEnd).to.equal(22);
            expect(ds.gridCapacity25_50).to.equal(0);
            expect(ds.gridCapacity50_75).to.equal(2650);
            expect(ds.gridEnergyLowHoliday).to.equal(true);
        });
        it('Switching from 2027 back to an entry without a day window resets it', function () {
            const current = toDeviceGridSettings(BKK_2027);
            const next = toDeviceGridSettings({...BKK_2026, gridEnergyLowHoliday: undefined});
            expect(gridSettingsChanged(current, next)).to.equal(true);
            expect(next.gridEnergyDayStart).to.equal(6);
            expect(next.gridEnergyLowHoliday).to.equal(false);
            expect(gridSettingsChanged(next, {...next})).to.equal(false);
        });
        it('Year change applies new prices in the device handler', async function () {
            const {device, dh} = await createDeviceHandler(toDeviceGridSettings(selectGridSettings(settings, time('2026-12-31 23:59'))));
            expect(dh.calcGridPrice(time('2026-12-31 21:00'))).to.equal(0.4613);
            const next = toDeviceGridSettings(selectGridSettings(settings, time('2027-01-01 00:00')));
            await device.setSettings(next);
            dh.setSettings({...dh.getSettings(), ...next});
            expect(dh.calcGridPrice(time('2027-01-04 07:00'))).to.equal(0.30);
            expect(dh.calcGridPrice(time('2027-01-04 08:00'))).to.equal(0.60);
            expect(dh.getGridCapacity(4000)).to.equal(325);
        });
    });
});

describe('data/gridprices.json', function () {
    const data = require('../data/gridprices.json');
    const companies = require('../data/gridcompanies.json').companies;
    const required = ['gridCapacity0_2', 'gridCapacity2_5', 'gridCapacity5_10', 'gridCapacity10_15', 'gridCapacity15_20',
        'gridCapacity20_25', 'gridCapacityAverage', 'gridEnergyDay', 'gridEnergyNight', 'gridEnergyLowWeekends'];

    it('All entries are valid', function () {
        for (const [id, config] of Object.entries<any>(data)) {
            expect(config.id, id).to.equal(id);
            const settings = Array.isArray(config.settings) ? config.settings : [config.settings];
            for (const s of settings) {
                const ctx = `${id} ${s.validFrom}`;
                required.forEach(k => expect(s[k], `${ctx} ${k}`).to.not.equal(undefined));
                expect(s.validFrom, ctx).to.match(/^\d{4}-\d{2}-\d{2}$/);
                expect(s.gridEnergyDay, ctx).to.be.within(0, 2);
                expect(s.gridEnergyNight, ctx).to.be.within(0, 2);
                expect(s.gridEnergyNight, ctx).to.be.at.most(s.gridEnergyDay);
                const ds = toDeviceGridSettings(s);
                expect(ds.gridEnergyDayStart, ctx).to.be.below(ds.gridEnergyDayEnd);
                const caps = ['gridCapacity0_2', 'gridCapacity2_5', 'gridCapacity5_10', 'gridCapacity10_15', 'gridCapacity15_20',
                    'gridCapacity20_25', 'gridCapacity25_50', 'gridCapacity50_75', 'gridCapacity75_100', 'gridCapacity100_plus']
                    .map(k => ds[k]).filter(v => v > 0);
                caps.forEach((v, i) => i > 0 && expect(v, `${ctx} tier ${i}`).to.be.at.least(caps[i - 1]));
            }
        }
    });

    it('Settings are sorted by validFrom, unique and not empty', function () {
        for (const [id, config] of Object.entries<any>(data)) {
            expect(config.settings, id).to.be.an('array').that.is.not.empty;
            const dates = config.settings.map((s: any) => s.validFrom);
            expect(dates, id).to.deep.equal([...new Set(dates)].sort());
        }
    });

    it('All companies have a price page link', function () {
        Object.keys(data).forEach(id => expect(companies[id]?.priceUrl, id).to.match(/^https:\/\//));
    });
});
