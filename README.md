# Norwegian Electricity Bill

Homey app for calculating electricity and grid costs in Norway. The app tracks consumption, pulls Nord Pool spot prices (now quarter-hour aware), and keeps grid tariffs in sync so automations can react to real-time costs.

## Overview
- Built with the Homey Apps SDK v3 and TypeScript.
- Provides flow cards for updating consumption, spot price, and grid configuration.
- Handles 15-minute Nord Pool slots, exposing slot metadata (`startsAt`, `endsAt`, `durationMinutes`) to downstream consumers.
- Calculates derived metrics such as total cost, grid capacity levels, and financial support.
- Supports Norgespris and financial support (setting "Norgespris / strømstøtte"). With Norgespris: the fixed price per year (`lib/norgespris.ts`, 2026: 40 øre, 2027: 45 øre excl. VAT) up to the monthly limit (5000 kWh for homes, 1000 kWh for cabins), the price from the price calculation (spot, fixed price or flow) above it, and no financial support. Add a new year to `NORGESPRIS_CONFIG` when the rules change.
- Ships with grid company tariff data and utilities in `data/` and `lib/`.

## Selling electricity to the grid

Export is disabled by default. On the household **Electricity Bill** device, choose an export price calculation under **Electricity sales**. Keep your existing purchase agreement and support settings. For example, choose Norgespris for purchases and Spot for sales.

| Export method | How to set the price in NOK/kWh |
| --- | --- |
| Spot | Use `PRICE_NORDPOOL` for the raw price in the device's price area. For example, `PRICE_NORDPOOL - 0.02` deducts 2 øre/kWh. |
| Fixed price | Enter a formula without `PRICE_NORDPOOL`, such as `0.75`. |
| From Flow | Use **Update export price** to supply the final price. The first price also covers readings waiting for a price. Later changes apply from the time the card runs. |

Include any applicable VAT, supplier adjustments or feed-in compensation in your sale formula or Flow price. Negative prices reduce income. Norgespris, financial support and purchase grid tariffs only apply to imports.

### Connecting a meter

1. Send the cumulative **import** register (often `meter_power`) to **Update energy (kWh)**.
2. Send the cumulative **export** register (for example, `meter_power.exported`) to **Update exported energy (kWh)**. Use energy delivered to the grid, excluding solar production used at home.
3. Send both registers regularly and in order, including unchanged readings near price boundaries. Use only one import source. If you use **Update consumption** instead of **Update energy**, negative watts count as zero import while export is enabled.

The first export reading establishes a baseline. Homey timestamps each reading when its Flow action runs. A lower register starts a new baseline, so an out-of-order value can look like a meter reset. A reading spanning price changes or midnight is split in proportion to elapsed time. This is an estimate, especially after an outage.

The device saves export totals and its last reading across restarts. Disabling export removes the export capabilities and pauses tracking. Re-enabling starts with a new baseline and keeps totals from the current day and month. **Reset all values** also clears export totals and the baseline.

### Export and net cost capabilities

| Value | Today | This month |
| --- | --- | --- |
| Exported energy (kWh) | `meter_export_today` | `meter_export_month` |
| Export income (NOK) | `meter_export_income_today` | `meter_export_income_month` |
| Net cost (NOK) | `meter_net_cost_today` | `meter_net_cost_month` |

`meter_export_price` shows the current sale price in NOK/kWh. Net cost subtracts export income from the existing combined purchase and grid costs. The current capacity estimate remains separate. When a price is missing, the affected income and net cost stay unavailable while the app retains the energy and retries pricing within the current month.

## Prerequisites
- Node.js 24 (the Node.js version Homey runs apps on).
- Homey CLI (`npm install -g homey`) for validation and deployment.
- Access to a Homey Pro/Cloud environment if you plan to run or debug the app.

## Setup
1. Clone the repository and install dependencies with `npm install` (reinstall even if `node_modules/` is tracked to ensure a clean tree).
2. Run `npm run build` to compile TypeScript into `.homeybuild/`.
3. Execute `npm test` to run the mocha suite; the `posttest` hook triggers `homey app validate`.
4. Use `homey app install --local` to side-load the build onto a development Homey when needed.

## Development Workflow
- Keep flow card logic inside `app.ts` and `drivers/UtilityCostsDevice/`.
- Add shared utilities to `lib/` and ensure corresponding tests live in `tests/`.
- Update tariff datasets under `data/` and document changes in `CHANGELOG.md`.
- Run `npm run lint` before raising pull requests; fix issues or disable rules sparingly.
- Localized strings reside in `locales/`; update all languages when modifying text.

## Project Structure
- `app.ts`: App bootstrap and flow card registration.
- `api.ts`: HTTP endpoints exposed to other Homey apps.
- `drivers/`: Device driver and capability handlers.
- `lib/`: Pricing logic, calculation utilities, and data loaders.
- `data/`: JSON datasets for grid and electricity tariffs.
- `tests/`: Mocha/Chai test suites, run with `tsx` (config in `.mocharc.json`; `tests/setup.ts` sets TZ=Europe/Oslo).
- `assets/`: Icons and imagery used by the app.

## Releasing
1. Bump the version in both `package.json` and `app.json`.
2. Document notable changes in `CHANGELOG.md`.
3. Run `npm run build`, `npm test`, and `homey app validate`.
4. Package and publish through the Homey developer portal, then tag the repository (`v<major.minor.patch>`).

## Additional Documentation
- `AGENTS.md`: Guidance for AI assistants contributing to this codebase.
- `CHANGELOG.md`: Historical release notes.
- `CONTRIBUTING.md`: Contribution guidelines and code of conduct.

## License
Distributed under the ISC license. See `LICENSE` for details.
