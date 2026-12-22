import { registerHooks } from 'node:module';
import { expect } from 'chai';
import { describe, it } from 'mocha';
import { exportCapabilities } from '../lib/exportAccounting';

function householdDevice() {
  const hooks = registerHooks({
    resolve(id, context, next) {
      if (id === 'homey') return { shortCircuit: true, url: 'homey:mock' };
      return next(id, context);
    },
    load(url, context, next) {
      if (url !== 'homey:mock') return next(url, context);
      return { shortCircuit: true, format: 'commonjs', source: 'module.exports = { Device: class {} };' };
    },
  });
  try {
    const Household = require('../drivers/UtilityCosts/device');
    return new Household();
  } finally {
    hooks.deregister();
  }
}

describe('Household export settings', () => {
  it('Waits for the next refresh before accessing newly added capabilities', async () => {
    const device = householdDevice();
    const capabilities = new Set<string>();
    const decimals: number[] = [];
    let settings = { exportPriceCalcMethod: 'disabled', priceDecimals: 'DEC5' };
    let saving = false;
    let published = false;
    Object.assign(device, {
      _dh: {
        getSettings: () => settings,
        setSettings: (next: typeof settings) => {
          settings = next;
        },
        validateExportFormula() {},
      },
      logger: {
        debug() {},
        error(err: Error) {
          throw err;
        },
      },
      commandQueue: { add: (task: () => Promise<void>) => task() },
      priceFetcher: { start() {} },
      gridPriceFetcher: { start() {} },
      pricesFetchClient: { clearStorage() {} },
      gridPricesFetchClient: { clearStorage() {} },
      scheduleCheckTime() {},
      setFetcherOptions() {},
      updatePriceDecimals() {},
      hasCapability: (id: string) => capabilities.has(id),
      addCapability: (id: string) => capabilities.add(id),
      removeCapability: (id: string) => capabilities.delete(id),
      getCapabilityOptions(id: string) {
        throw new Error(`Invalid Capability: ${id}`);
      },
      setCapabilityOptions(id: string, options: { decimals: number }) {
        expect(saving).eq(false);
        expect(id).eq('meter_export_price');
        decimals.push(options.decimals);
      },
      syncExport() {
        if (!capabilities.size) return;
        expect(saving).eq(false);
        published = true;
      },
    });

    for (const [method, precision] of [['nordpool_spot', 'DEC5'], ['disabled', 'DEC5'], ['fixed', 'DEC2']]) {
      saving = true;
      published = false;
      await device.onSettings({
        oldSettings: settings,
        newSettings: { exportPriceCalcMethod: method, priceDecimals: precision },
        changedKeys: ['exportPriceCalcMethod', 'priceDecimals'],
      });
      saving = false;
      expect([...capabilities]).eql(method === 'disabled' ? [] : exportCapabilities);
      await device.refreshExport();
      expect(published).eq(method !== 'disabled');
    }
    expect(decimals).eql([5, 2]);
  });
});
