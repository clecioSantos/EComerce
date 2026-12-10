import Decimal from "decimal.js";

export function cents(value: Decimal.Value) {
  return new Decimal(value).mul(100).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toNumber();
}

/** Cumulative allocation ensures repeated partial returns add up to the exact discounted line total. */
export function returnedLineAmount(
  netTotal: Decimal.Value,
  sold: number,
  previouslyReturned: number,
  quantity: number,
) {
  if (
    ![sold, previouslyReturned, quantity].every(Number.isSafeInteger) ||
    sold <= 0 ||
    quantity <= 0 ||
    previouslyReturned < 0 ||
    previouslyReturned + quantity > sold
  )
    throw new Error("A quantidade excede o saldo disponível para devolução.");
  const net = new Decimal(netTotal);
  if (!net.isFinite() || net.isNegative())
    throw new Error("Valor original do item inconsistente.");
  const before = net
    .mul(previouslyReturned)
    .div(sold)
    .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const after = net
    .mul(previouslyReturned + quantity)
    .div(sold)
    .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  return after.minus(before).toNumber();
}

export function settlementDescription(balance: number) {
  return balance > 0
    ? "Cliente paga a diferença"
    : balance < 0
      ? "Loja devolve ao cliente"
      : "Sem diferença a acertar";
}
