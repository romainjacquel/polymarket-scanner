import Decimal from 'decimal.js';

export const ZERO = new Decimal(0);
export const ONE = new Decimal(1);
export const HUNDRED = new Decimal(100);
export const TEN_THOUSAND = new Decimal(10_000);

export function toDecimal(value: Decimal.Value | null | undefined): Decimal {
  if (value === null || value === undefined || value === '') {
    return ZERO;
  }

  return new Decimal(value);
}

export function maybeDecimal(value: Decimal.Value | null | undefined): Decimal | null {
  if (value === null || value === undefined || value === '') {
    return null;
  }

  return new Decimal(value);
}

export function bpsToFraction(bps: Decimal.Value): Decimal {
  return toDecimal(bps).div(TEN_THOUSAND);
}

export function clampDecimal(value: Decimal, min: Decimal.Value, max: Decimal.Value): Decimal {
  return Decimal.max(new Decimal(min), Decimal.min(new Decimal(max), value));
}

export function sumDecimals(values: Array<Decimal.Value | null | undefined>): Decimal {
  return values.reduce<Decimal>((accumulator, value) => accumulator.add(toDecimal(value)), new Decimal(0));
}

export function formatDecimal(value: Decimal.Value | null | undefined, decimalPlaces = 6): string {
  return toDecimal(value).toDecimalPlaces(decimalPlaces, Decimal.ROUND_HALF_UP).toString();
}

export function formatUsd(value: Decimal.Value | null | undefined, decimalPlaces = 2): string {
  return `$${toDecimal(value).toDecimalPlaces(decimalPlaces, Decimal.ROUND_HALF_UP).toString()}`;
}

export function formatPercentFromFraction(
  value: Decimal.Value | null | undefined,
  decimalPlaces = 2,
): string {
  return `${toDecimal(value).mul(HUNDRED).toDecimalPlaces(decimalPlaces, Decimal.ROUND_HALF_UP).toString()}%`;
}
