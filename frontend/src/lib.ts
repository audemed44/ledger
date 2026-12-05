import type { Parser, StatementParser } from "./types";

// Minor units with the currency in front: rupees as ₹1,23,456.78 (Indian
// digit grouping), other currencies as "USD 123,456.78". Built by hand so
// the browser's locale can't change it; matches ledger.Money on the server.
export function money(amount: number, currency: string) {
  const indian = !currency || currency.toUpperCase() === "INR";
  const sign = amount < 0 ? "-" : "";
  const abs = Math.abs(Math.round(amount));
  let whole = String(Math.floor(abs / 100));
  if (whole.length > 3) {
    const size = indian ? 2 : 3;
    const groups = [whole.slice(-3)];
    let head = whole.slice(0, -3);
    while (head.length > size) {
      groups.unshift(head.slice(-size));
      head = head.slice(0, -size);
    }
    whole = [head, ...groups].join(",");
  }
  const symbol = indian ? "₹" : currency.toUpperCase() + " ";
  return `${sign}${symbol}${whole}.${String(abs % 100).padStart(2, "0")}`;
}
export function dateLabel(value: string) {
  return new Date(value).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}
export const blankParser: Parser = {
  issuer: "",
  account_kind: "card",
  id: 0,
  name: "",
  sender: "",
  subject: "",
  pattern: "",
  date_layout: "2006-01-02",
  timezone: "Asia/Kolkata",
  currency: "INR",
  direction: "debit",
  enabled: true,
};
// A synthetic alert for trying the parser editor without real mail.
export const syntheticAlert = {
  sender: "alerts@example.invalid",
  subject: "Purchase alert",
  body: "Amount: INR 1290.00\nMerchant: Example Store\nCard: 4242\nDate: 2026-10-01\nReference: EXAMPLE-001\n",
};
export const newStatementParser: StatementParser = {
  balance_tolerance_paise: 99,
  id: 0,
  name: "HDFC Credit Card Parser v1",
  adapter: "hdfc-credit-card",
  password_slot: 0,
  triggers: [],
};
export function passwordLabel(slot: number) {
  return slot ? `Password ${slot}` : "Try all configured passwords";
}

// A period of the transactions list: "" (all time), "this-month",
// "last-month", "months-3"/"months-6"/"months-12" (the last N months
// including this one), "this-year", "year-YYYY", or "month-YYYY-MM". Its range is
// inclusive YYYY-MM-DD dates in local time.
export function periodRange(period: string, today = new Date()): { from: string; to: string } {
  const day = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const month = (y: number, m: number) => ({
    from: day(new Date(y, m, 1)),
    to: day(new Date(y, m + 1, 0)),
  });
  const y = today.getFullYear(),
    m = today.getMonth();
  if (period === "this-month") return month(y, m);
  if (period === "last-month") return month(y, m - 1);
  if (period === "this-year") return { from: `${y}-01-01`, to: `${y}-12-31` };
  const last = /^months-(\d+)$/.exec(period);
  if (last) return { from: day(new Date(y, m - Number(last[1]) + 1, 1)), to: month(y, m).to };
  const year = /^year-(\d{4})$/.exec(period);
  if (year) return { from: `${year[1]}-01-01`, to: `${year[1]}-12-31` };
  const named = /^month-(\d{4})-(\d{2})$/.exec(period);
  if (named) return month(Number(named[1]), Number(named[2]) - 1);
  return { from: "", to: "" };
}

// recentMonths lists the last n months, newest first, for the period menu.
export function recentMonths(n: number, today = new Date()) {
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(today.getFullYear(), today.getMonth() - i, 1);
    return {
      value: `month-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`,
      label: d.toLocaleDateString("en-GB", { month: "long", year: "numeric" }),
    };
  });
}

// payee is who a description names: the payee in brackets when it has one
// ("VPA …@okhdfc (A SHOP)"), else the whole description. It names largest
// spends and starts a category rule's text.
export function payee(merchant: string) {
  const named = /\(([^()]{3,})\)\s*$/.exec(merchant);
  return (named ? named[1] : merchant).trim();
}
