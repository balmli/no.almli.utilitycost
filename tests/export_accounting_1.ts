import { expect } from 'chai';
import { describe, it } from 'mocha';
import moment from 'moment-timezone';
import { DeviceHandler } from '../lib/DeviceHandler';
import { HomeyDevice } from './HomeyDevice';

const at = (time: string) => moment(time).valueOf();
const noon = at('2026-10-10T12:00');
const minute = 60000;

function slot(start: number, price: number, minutes = 15) {
  return {
    startsAt: moment(start),
    endsAt: moment(start).add(minutes, 'minutes'),
    time: start / 1000,
    durationMinutes: minutes,
    price,
  };
}

function setup(overrides = {}) {
  const device = new HomeyDevice();
  device.settings = {
    priceArea: 'NO1',
    priceCalcMethod: 'nordpool_spot',
    costFormula: 'PRICE_NORDPOOL * 1.25',
    costFormulaFixedAmount: '0',
    exportPriceCalcMethod: 'nordpool_spot',
    exportCostFormula: 'PRICE_NORDPOOL + 0.05',
    gridEnergyDay: 0.35,
    gridEnergyNight: 0.25,
    ...overrides,
  };
  const handler = new DeviceHandler(device);
  const prices = [slot(noon, 0.8)];
  const read = (time: number, energy?: number, price?: number) => handler.updateExport(
    { at: time, energy, price }, (day) => prices.filter((p) => p.startsAt.isSame(moment(day), 'day')),
  );
  const value = (name: string) => device.getCapabilityValue(name);
  return {
    device, handler, prices, read, value,
  };
}

const fixed = { exportPriceCalcMethod: 'fixed', exportCostFormula: '0.75' };

describe('Electricity export', () => {
  it('Leaves existing devices unchanged until enabled', async () => {
    const { device, read } = setup({ exportPriceCalcMethod: undefined });
    await read(noon);
    expect(device.store.size).eq(0);
    expect(device.capabilities.size).eq(0);
  });

  it('Keeps both directions within a slot independent under Norgespris', async () => {
    const { handler, read, value } = setup({ supportScheme: 'norgespris' });
    await handler.spotPriceCalculation(0.8);
    await handler.gridPriceCalculation(noon);
    await handler.updateEnergy(500, noon);
    await read(noon, 50);
    await handler.updateEnergy(502, noon + 10 * minute);
    const peak = value('meter_consumption_maxmonth');
    await read(noon + 10 * minute, 51.5);
    expect(value('meter_energy')).eq(502);
    expect(value('meter_power.month')).eq(2);
    expect(value('meter_consumption_maxmonth')).eq(peak);
    expect(value('meter_price_incl')).eq(0.5);
    expect(value('meter_sum_day')).closeTo(1.7, 1e-9);
    expect(value('meter_export_price')).eq(0.85);
    expect(value('meter_export_today')).eq(1.5);
    expect(value('meter_export_income_today')).closeTo(1.275, 1e-9);
    expect(value('meter_net_cost_today')).closeTo(0.425, 1e-9);
    expect(value('meter_net_cost_month')).closeTo(value('meter_sum_month') - 1.275, 1e-9);
  });

  it('Uses raw slots independently of adjusted import prices', async () => {
    const { handler, read, value } = setup({ supportScheme: 'financial_support' });
    await handler.spotPriceCalculation(0.74);
    await read(noon, 0);
    expect(value('meter_price_incl')).eq(0.925);
    expect(value('meter_export_price')).eq(0.85);
  });

  it('Separates fixed import from spot export and spot import from fixed export', async () => {
    const a = setup({ priceCalcMethod: 'fixed', costFormula: '1.10' });
    await a.handler.fixedPriceCalculation();
    await a.read(noon, 0);
    expect(a.value('meter_price_incl')).eq(1.1);
    expect(a.value('meter_export_price')).eq(0.85);
    const b = setup(fixed);
    await b.handler.spotPriceCalculation(0.8);
    await b.read(noon, 0);
    expect(b.value('meter_price_incl')).eq(1);
    expect(b.value('meter_export_price')).eq(0.75);
  });

  it('Rejects a spot variable in fixed mode and invalid formulas', () => {
    const { handler, device } = setup(fixed);
    const validate = (exportCostFormula: string) => handler.validateExportFormula({ ...device.settings, exportCostFormula });
    expect(() => validate('PRICE_NORDPOOL')).to.throw();
    expect(() => validate('1 + (')).to.throw();
    expect(() => validate('0')).not.to.throw();
  });

  it('Allocates elapsed energy across negative, zero and positive slots at exact boundaries', async () => {
    const { prices, read, value } = setup({ exportCostFormula: 'PRICE_NORDPOOL' });
    prices.push(slot(noon + 15 * minute, -1), slot(noon + 30 * minute, 0));
    await read(noon + 10 * minute, 100);
    await read(noon + 30 * minute, 104);
    expect(value('meter_export_income_today')).closeTo(-2.2, 1e-9);
    expect(value('meter_net_cost_today')).closeTo(2.2, 1e-9);
    expect(value('meter_export_price')).eq(0);
    await read(noon + 40 * minute, 105);
    expect(value('meter_export_income_today')).closeTo(-2.2, 1e-9);
  });

  it('Persists missing price intervals and settles once using the original formula', async () => {
    const {
      device, read, prices, value,
    } = setup();
    await read(noon, 10);
    await read(noon + 20 * minute, 14);
    expect(value('meter_export_month')).eq(4);
    expect(value('meter_export_income_month')).eq(null);
    expect(value('meter_net_cost_today')).eq(null);
    device.settings.exportCostFormula = 'PRICE_NORDPOOL + 1';
    prices.push(slot(noon + 15 * minute, 0.5));
    const restored = new DeviceHandler(device);
    const update = { at: noon + 21 * minute, energy: 14 };
    await restored.updateExport(update, () => prices);
    await restored.updateExport(update, () => prices);
    expect(value('meter_export_price')).eq(1.5);
    expect(value('meter_export_income_month')).closeTo(3.1, 1e-9);
    expect(value('meter_export_month')).eq(4);
  });

  it('Restores a saved delta after interrupted capability publication without double counting', async () => {
    const { device, read, value } = setup(fixed);
    await read(noon, 10);
    const publish = device.setCapabilityValue;
    device.setCapabilityValue = async () => {
      throw new Error('Interrupted');
    };
    const result = await read(noon + minute, 12).catch((err) => err);
    expect(result.message).eq('Interrupted');
    device.setCapabilityValue = publish;
    const restored = new DeviceHandler(device);
    await restored.updateExport({ at: noon + 2 * minute, energy: 12 }, () => []);
    expect(value('meter_export_month')).eq(2);
    expect(value('meter_export_income_month')).eq(1.5);
  });

  it('Applies a new sale formula only from the setting change', async () => {
    const { handler, read, value } = setup(fixed);
    await read(noon, 10);
    handler.setSettings({ ...handler.getSettings(), exportCostFormula: '1.25' });
    await read(noon + minute);
    await read(noon + 4 * minute, 14);
    expect(value('meter_export_income_today')).eq(4.5);
  });

  it('Keeps separate Flow prices and splits readings at export price changes', async () => {
    const { handler, read, value } = setup({ priceCalcMethod: 'flow', exportPriceCalcMethod: 'flow' });
    await handler.updatePrice(1.1);
    await read(noon, 10);
    await read(noon + minute, 11);
    expect(value('meter_export_income_today')).eq(null);
    await read(noon + 2 * minute, undefined, 0.5);
    await read(noon + 3 * minute, undefined, -0.1);
    await read(noon + 5 * minute, 15);
    expect(value('meter_price_incl')).eq(1.1);
    expect(value('meter_export_price')).eq(-0.1);
    expect(value('meter_export_income_today')).closeTo(1.3, 1e-9);
  });

  it('Replays missing days against their own slots after a long outage', async () => {
    const { prices, read, value } = setup({ exportCostFormula: 'PRICE_NORDPOOL' });
    const start = at('2026-10-08T23:30');
    const end = at('2026-10-10T00:30');
    await read(start, 0);
    await read(end, 25);
    expect(value('meter_export_month')).eq(25);
    expect(value('meter_export_today')).eq(0.5);
    expect(value('meter_export_income_month')).eq(null);
    prices.length = 0;
    prices.push(slot(start, 1, 30), slot(start + 30 * minute, 2, 1440));
    await read(end + minute);
    expect(value('meter_export_income_month')).eq(null);
    prices.push(slot(end - 30 * minute, 3), slot(end - 15 * minute, 4));
    await read(end + 2 * minute);
    expect(value('meter_export_income_today')).eq(1.75);
    expect(value('meter_export_income_month')).eq(50.25);
  });

  it('Ignores stale readings, resets decreased counters and excludes disabled intervals', async () => {
    const {
      handler, device, read, value,
    } = setup(fixed);
    await read(noon, 50);
    await read(noon + minute, 51);
    await read(noon, 95);
    await read(noon + 2 * minute, 0);
    await read(noon + 3 * minute, 2);
    handler.setSettings({ ...device.settings, exportPriceCalcMethod: 'disabled' });
    await read(noon + 4 * minute);
    handler.setSettings(device.settings);
    await read(noon + 5 * minute, 90);
    expect(value('meter_export_today')).eq(3);
    await handler.updateExport({ at: noon + 6 * minute, reset: true }, () => []);
    await read(noon + 7 * minute, 95);
    expect(value('meter_export_month')).eq(0);
  });

  it('Does not treat a dropped import counter or negative watts as sold energy', async () => {
    const { handler, read, value } = setup(fixed);
    await read(noon, 4);
    await handler.updateEnergy(1000, noon);
    await handler.updateEnergy(1, noon + minute);
    await handler.updateConsumption(-200, noon + 2 * minute);
    expect(value('meter_power.month')).eq(0);
    expect(value('meter_export_today')).eq(0);
  });

  it('Splits midnight, resets monthly totals and excludes stale import totals', async () => {
    const {
      device, handler, read, value,
    } = setup(fixed);
    const midnight = at('2026-11-30T00:00');
    handler.getStoreValues().lastConsumptionUpdate = midnight - minute;
    await device.setCapabilityValue('meter_sum_day', 10);
    await device.setCapabilityValue('meter_sum_month', 100);
    await read(midnight - minute, 20);
    await read(midnight + minute, 22);
    expect(value('meter_net_cost_today')).eq(-0.75);
    expect(value('meter_net_cost_month')).eq(98.5);
    const december = at('2026-12-01T00:00');
    await read(december - minute, 22);
    await read(december + minute, 24);
    expect(value('meter_export_month')).eq(1);
    expect(value('meter_net_cost_month')).eq(-0.75);
  });

  for (const [start, end] of [
    ['2026-03-29T01:45:00+01:00', '2026-03-29T03:15:00+02:00'],
    ['2026-10-25T02:45:00+02:00', '2026-10-25T02:15:00+01:00'],
  ]) {
    it(`Uses elapsed time through the Oslo clock change at ${start}`, async () => {
      const { prices, read, value } = setup();
      prices.push(slot(at(start), 1), slot(at(start) + 15 * minute, 2));
      await read(at(start), 30);
      await read(at(end), 32);
      expect(value('meter_export_income_today')).closeTo(3.1, 1e-9);
    });
  }
});
