import moment from 'moment-timezone';
import type { NordpoolPrices } from '@balmli/homey-utility-prices';
import type { DeviceSettings } from './types';

const quarterHourMs = 15 * 60 * 1000;

export const exportCapabilities = [
  'meter_export_price', 'meter_export_today', 'meter_export_month',
  'meter_export_income_today', 'meter_export_income_month',
  'meter_net_cost_today', 'meter_net_cost_month',
];

export const exportEnabled = (settings: DeviceSettings) => Boolean(
  settings.exportPriceCalcMethod && settings.exportPriceCalcMethod !== 'disabled',
);

interface Rate {
  from: number;
  formula?: string;
  area?: string;
  price?: number;
}

interface Pending {
  at: number;
  end: number;
  kwh: number;
  rate: Rate;
}

export interface ExportState {
  day: number;
  month: number;
  today: number;
  monthly: number;
  incomeToday: number;
  incomeMonth: number;
  meter?: { at: number; kwh: number };
  rates: Rate[];
  pending: Pending[];
}

export interface ExportUpdate {
  at: number;
  energy?: number;
  price?: number;
  reset?: boolean;
}

export type ReadPrices = (day: number, area: string) => NordpoolPrices;
type Evaluate = (formula: string, spot: number | undefined, at: number) => number;

function currentRate(settings: DeviceSettings, update: ExportUpdate, last?: Rate): Rate {
  if (settings.exportPriceCalcMethod === 'flow') {
    return { from: update.at, price: update.price ?? last?.price };
  }
  const formula = settings.exportCostFormula ?? 'PRICE_NORDPOOL';
  const area = settings.exportPriceCalcMethod === 'nordpool_spot' ? settings.priceArea : undefined;
  return { from: update.at, formula, area };
}

function rateAt(rate: Rate, at: number, prices: ReadPrices, evaluate: Evaluate) {
  const day = moment(at).startOf('day');
  let end = day.clone().add(1, 'day').valueOf();
  if (rate.formula === undefined) return { price: rate.price, end };

  let spot: number | undefined;
  if (rate.area !== undefined) {
    const slot = prices(day.valueOf(), rate.area).find((p) => at < p.endsAt.valueOf());
    if (!slot) return { price: undefined, end };
    if (slot.startsAt.valueOf() > at) return { price: undefined, end: Math.min(end, slot.startsAt.valueOf()) };
    if (!Number.isFinite(slot.price)) return { price: undefined, end: Math.min(end, slot.endsAt.valueOf()) };
    spot = slot.price;
    end = Math.min(end, slot.endsAt.valueOf());
  }
  const price = evaluate(rate.formula, spot, at);
  return { price: Number.isFinite(price) ? price : undefined, end };
}

export function calculateExport(
  previous: ExportState | undefined, settings: DeviceSettings, update: ExportUpdate,
  prices: ReadPrices, evaluate: Evaluate,
) {
  const { at, energy, reset } = update;
  const day = moment(at).startOf('day').valueOf();
  const month = moment(at).startOf('month').valueOf();
  const sameDay = !reset && previous?.day === day;
  const sameMonth = !reset && previous?.month === month;
  const state: ExportState = {
    day,
    month,
    today: sameDay ? previous.today : 0,
    monthly: sameMonth ? previous.monthly : 0,
    incomeToday: sameDay ? previous.incomeToday : 0,
    incomeMonth: sameMonth ? previous.incomeMonth : 0,
    rates: reset ? [] : [...(previous?.rates ?? [])],
    pending: [],
  };
  const last = previous?.rates.at(-1);
  const current = currentRate(settings, update, last);
  if (!exportEnabled(settings)) {
    state.pending = sameMonth ? previous.pending : [];
    return { state, price: undefined };
  }

  const meter = reset ? undefined : previous?.meter;
  const { rates } = state;
  if (reset || !last) {
    state.rates = [current];
  } else if (last.formula !== current.formula || last.area !== current.area || last.price !== current.price) {
    if (!meter) {
      state.rates = [current];
    } else if (last.formula === undefined && last.price === undefined && update.price !== undefined) {
      rates[rates.length - 1] = { ...last, price: update.price };
    } else {
      rates.push(current);
    }
  }

  const book = (start: number, stop: number, energyKwh: number, rate: Rate) => {
    let time = start;
    while (time < stop) {
      const { price, end } = rateAt(rate, time, prices, evaluate);
      const until = Math.min(stop, end);
      const kwh = energyKwh * ((until - time) / (stop - start));
      if (price === undefined) {
        const prior = state.pending.at(-1);
        if (prior && prior.end === time && prior.rate.from === rate.from
          && Math.floor(prior.at / quarterHourMs) === Math.floor((until - 1) / quarterHourMs)) {
          prior.kwh += kwh;
          prior.end = until;
        } else {
          state.pending.push({
            at: time, end: until, kwh, rate,
          });
        }
      } else {
        state.incomeMonth += kwh * price;
        if (time >= day) state.incomeToday += kwh * price;
      }
      time = until;
    }
  };

  if (sameMonth) {
    for (const entry of previous.pending) {
      const rate = entry.rate.formula === undefined && update.price !== undefined
        ? { ...entry.rate, price: update.price } : entry.rate;
      book(entry.at, entry.end, entry.kwh, rate);
    }
  }

  state.meter = meter;
  if (energy !== undefined && (!meter || at > meter.at)) {
    if (meter && energy > meter.kwh) {
      const delta = energy - meter.kwh;
      const duration = at - meter.at;
      let start = Math.max(month, meter.at);
      state.monthly += delta * ((at - start) / duration);
      state.today += delta * ((at - Math.max(day, meter.at)) / duration);
      let index = 0;
      while (start < at) {
        while (rates[index + 1]?.from <= start) index += 1;
        const stop = Math.min(at, rates[index + 1]?.from ?? at);
        book(start, stop, delta * ((stop - start) / duration), rates[index]);
        start = stop;
      }
    }
    state.meter = { at, kwh: energy };
    state.rates = [state.rates.at(-1)!];
  }
  const { price } = rateAt(current, at, prices, evaluate);
  return { state, price };
}
