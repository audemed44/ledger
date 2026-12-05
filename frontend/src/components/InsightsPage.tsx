import { useEffect, useState } from "preact/hooks";
import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-preact";
import { api } from "../api";
import { dateLabel, money, payee } from "../lib";
import type { CategoryInsight, Insights, Transaction, YearInsights } from "../types";
import { MonthColumns, RunningTotal } from "./charts";
import { ErrorNote, Field, Section } from "./ui";

// whole is an amount to the rupee, for averages: ₹38,368.
function whole(amount: number, currency: string) {
  return money(Math.round(amount / 100) * 100, currency).replace(/\.00$/, "");
}

function monthName(month: string, long = true) {
  return new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, 1).toLocaleDateString(
    "en-GB",
    long ? { month: "long", year: "numeric" } : { month: "long" },
  );
}

// change is how far a is from b, signed: "+35%", "−12%", or "new".
function change(a: number, b: number) {
  if (b <= 0) return a > 0 ? "new" : "—";
  const p = Math.round(((a - b) / b) * 100);
  return p === 0 ? "±0%" : (p > 0 ? "+" : "−") + Math.abs(p) + "%";
}

function Delta({ a, b, against }: { a: number; b: number; against: string }) {
  const text = change(a, b);
  const Icon =
    text.startsWith("+") || text === "new"
      ? ArrowUpRight
      : text.startsWith("−")
        ? ArrowDownRight
        : Minus;
  return (
    <p class="delta">
      <Icon size={13} /> <strong>{text}</strong> {against}
    </p>
  );
}

// The months the menu offers, newest first, as YYYY-MM: from this one back
// to Ledger's first, plus the chosen one if it's outside that.
export function menuMonths(current: string, first: string, chosen: string) {
  const out: string[] = [];
  const [y, m] = current.split("-").map(Number);
  for (let i = 0; i < 240; i++) {
    const d = new Date(y, m - 1 - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    if (i > 0 && (!first || key < first)) break;
    out.push(key);
  }
  if (!out.includes(chosen)) out.push(chosen);
  return out.sort().reverse();
}

// The years the menu offers, newest first: this one back to Ledger's first.
export function menuYears(current: number, first: string, chosen: number) {
  const from = first ? Math.min(Number(first.slice(0, 4)), current) : current;
  const out = Array.from({ length: current - from + 1 }, (_, i) => current - i);
  if (!out.includes(chosen)) out.push(chosen);
  return out.sort((a, b) => b - a);
}

// IncomeFigures sets income beside spending: what came in, what's left,
// and the share of income that is.
function IncomeFigures({
  income,
  saved,
  currency,
  running,
}: {
  income: number;
  saved: number;
  currency: string;
  running: boolean;
}) {
  const rate = income > 0 ? Math.round((saved / income) * 100) : null;
  return (
    <div class="figures insight-figures income-figures">
      <div class="figure wide">
        <span class="eyebrow">Income{running ? " so far" : ""}</span>
        <div class="figure-value">{money(income, currency)}</div>
        <p class="hint">
          {income > 0
            ? "Money into your bank accounts: no transfers, refunds or card credits"
            : "Nothing came into your bank accounts"}
        </p>
      </div>
      <div class={"figure" + (saved < 0 ? " attention" : "")}>
        <span class="eyebrow">{saved < 0 ? "Overspent" : "Saved"}</span>
        <div class="figure-value">{money(Math.abs(saved), currency)}</div>
        <p class="hint">Income less spending; investments count as saved</p>
      </div>
      <div class="figure">
        <span class="eyebrow">Savings rate</span>
        <div class="figure-value">{rate === null ? "—" : `${rate}%`}</div>
        <p class="hint">
          {running ? "Income that hasn’t arrived yet isn’t counted" : "Of income, kept"}
        </p>
      </div>
    </div>
  );
}

function StandsOut({ insights }: { insights: Insights["insights"] }) {
  if (!insights.length) return null;
  return (
    <>
      <Section index="01" title="What stands out" />
      <ul class="insight-list">
        {insights.map((i) => (
          <li key={i.text} class={i.tone}>
            {i.tone === "up" ? (
              <ArrowUpRight size={15} aria-label="More than usual" />
            ) : i.tone === "down" ? (
              <ArrowDownRight size={15} aria-label="Less than usual" />
            ) : (
              <Minus size={15} aria-hidden="true" />
            )}
            <span>{i.text}</span>
          </li>
        ))}
      </ul>
    </>
  );
}

function Largest({ index, list }: { index: string; list: Transaction[] }) {
  return (
    <>
      <Section index={index} title="Largest spends" />
      {list.length ? (
        <div class="insight-largest">
          {list.map((t) => (
            <div class="trigger" key={t.id}>
              <span>
                <strong title={t.merchant}>{payee(t.merchant)}</strong>
                <span class="hint">
                  {" "}
                  · {dateLabel(t.date)} · {t.category || "Uncategorised"}
                </span>
              </span>
              <span class="mono">{money(t.amount, t.currency)}</span>
            </div>
          ))}
        </div>
      ) : (
        <p class="hint">Nothing yet.</p>
      )}
    </>
  );
}

// Trend is the columns of months, for all spending or one category, with
// a table to read them from.
function Trend({
  index,
  months,
  focus,
  currency,
  chosen,
  clear,
  label,
  pick,
}: {
  index: string;
  months: { month: string; amount: number; income?: number }[];
  focus: string;
  currency: string;
  chosen: string | null;
  clear: () => void;
  label: string;
  pick: (month: string) => void;
}) {
  const [table, setTable] = useState(false);
  return (
    <>
      <Section index={index} title={chosen !== null ? `${chosen} by month` : "By month"}>
        {chosen !== null && (
          <button class="text-link" onClick={clear}>
            Show all spending
          </button>
        )}
      </Section>
      {months.length ? (
        <MonthColumns months={months} focus={focus} currency={currency} label={label} pick={pick} />
      ) : (
        <p class="hint">No months to show.</p>
      )}
      <p class="hint">
        Pick a month to see it.{" "}
        <button class="text-link" onClick={() => setTable(!table)}>
          {table ? "Hide the table" : "Show as a table"}
        </button>
      </p>
      {table && (
        <table class="insight-table">
          <thead>
            <tr class="eyebrow">
              <td>Month</td>
              <td class="right">Spent</td>
              {chosen === null && <td class="right">Income</td>}
              {chosen === null && <td class="right">Saved</td>}
            </tr>
          </thead>
          <tbody>
            {[...months].reverse().map((m) => (
              <tr key={m.month}>
                <td>{monthName(m.month)}</td>
                <td class="right">{money(m.amount, currency)}</td>
                {chosen === null && <td class="right">{money(m.income ?? 0, currency)}</td>}
                {chosen === null && (
                  <td class="right">{money((m.income ?? 0) - m.amount, currency)}</td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}

type Loaded = { view: "month"; data: Insights } | { view: "year"; data: YearInsights };

export function InsightsPage({ version, month: thisMonth }: { version: number; month: string }) {
  const thisYear = Number(thisMonth.slice(0, 4));
  const [view, setView] = useState<"month" | "year">("month"),
    [month, setMonth] = useState(thisMonth),
    [year, setYear] = useState(thisYear),
    [first, setFirst] = useState(""),
    [loaded, setLoaded] = useState<Loaded | null>(null),
    [picked, setPicked] = useState<number | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState("");
  useEffect(() => {
    let current = true;
    setLoading(true);
    const asked = view;
    api<Insights | YearInsights>(
      asked === "year" ? `insights?year=${year}` : `insights?month=${month}`,
    )
      .then((d) => {
        if (!current) return;
        setLoaded(
          asked === "year"
            ? { view: "year", data: d as YearInsights }
            : { view: "month", data: d as Insights },
        );
        setFirst(d.first ?? "");
        setError("");
      })
      .catch((e) => current && setError(e.message))
      .finally(() => current && setLoading(false));
    return () => {
      current = false;
    };
  }, [view, month, year, version]);

  // Picking a month in the year's columns opens that month.
  const openMonth = (m: string) => {
    setMonth(m);
    setView("month");
  };
  return (
    <section class={"insights" + (loading ? " refreshing" : "")}>
      <div class="filters insights-filters">
        <Field label="View">
          <select
            value={view}
            onChange={(e) => {
              const v = e.currentTarget.value as "month" | "year";
              if (v === "year") setYear(Number(month.slice(0, 4)));
              setView(v);
            }}
          >
            <option value="month">Month</option>
            <option value="year">Year</option>
          </select>
        </Field>
        {view === "month" ? (
          <Field label="Month">
            <select value={month} onChange={(e) => setMonth(e.currentTarget.value)}>
              {menuMonths(thisMonth, first, month).map((m) => (
                <option key={m} value={m}>
                  {monthName(m)}
                </option>
              ))}
            </select>
          </Field>
        ) : (
          <Field label="Year">
            <select value={year} onChange={(e) => setYear(Number(e.currentTarget.value))}>
              {menuYears(thisYear, first, year).map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </Field>
        )}
      </div>
      <ErrorNote error={error} />
      {!loaded || loaded.view !== view ? (
        <div class="loading" role="status">
          Loading insights…
        </div>
      ) : loaded.view === "month" ? (
        <MonthView data={loaded.data} picked={picked} setPicked={setPicked} pick={setMonth} />
      ) : (
        <YearView data={loaded.data} picked={picked} setPicked={setPicked} pick={openMonth} />
      )}
    </section>
  );
}

function MonthView({
  data,
  picked,
  setPicked,
  pick,
}: {
  data: Insights;
  picked: number | null;
  setPicked: (id: number | null) => void;
  pick: (month: string) => void;
}) {
  const c = data.currency;
  const categories = data.categories ?? [];
  const spent = categories.filter((x) => x.amount > 0);
  const largest = Math.max(...spent.map((x) => x.amount), 1);
  const chosen = picked === null ? null : categories.find((x) => x.category_id === picked);
  // The trend leaves out months before Ledger's first.
  const trend = data.months
    .map((m, i) => (chosen ? { month: m.month, amount: chosen.months[i] ?? 0 } : m))
    .filter((m) => !data.first || m.month >= data.first || m.month === data.month);
  const previousMonth = data.months.at(-2)?.month ?? "";
  const usual = data.baseline_count === 1 ? "last month" : `${data.baseline_count}-month average`;
  const link = (x: CategoryInsight) =>
    `#transactions?category=${x.category_id || "none"}&period=month-${data.month}`;
  return (
    <>
      <div class="figures insight-figures">
        <div class="figure wide">
          <span class="eyebrow">
            Spent in {monthName(data.month, false)}
            {data.current ? " so far" : ""}
          </span>
          <div class="figure-value hero">{money(data.total, c)}</div>
          {data.refunds > 0 && (
            <p class="hint">After {money(data.refunds, c)} of refunds and money back</p>
          )}
          {data.previous > 0 && (
            <Delta
              a={data.total}
              b={data.previous}
              against={`vs ${monthName(previousMonth, false)}`}
            />
          )}
          {data.average > 0 && (
            <Delta
              a={data.current ? (data.projected ?? data.total) : data.total}
              b={data.average}
              against={`${data.current ? "pace " : ""}vs your ${usual} (${whole(data.average, c)})`}
            />
          )}
        </div>
        <div class="figure">
          <span class="eyebrow">{data.current ? "On pace for" : "Daily average"}</span>
          <div class="figure-value">
            {money(
              data.current
                ? (data.projected ?? 0)
                : Math.round(data.total / Math.max(1, data.days)),
              c,
            )}
          </div>
          <p class="hint">
            {data.current
              ? `Spent so far, plus your everyday rate (spends under ₹5,000) for the ${data.days_in_month - data.days} days left`
              : `Over ${data.days_in_month} days`}
          </p>
        </div>
        <div class="figure">
          <span class="eyebrow">Transactions</span>
          <div class="figure-value">{String(data.count).padStart(2, "0")}</div>
          <p class="hint">
            {spent.length} {spent.length === 1 ? "category" : "categories"}, transfers excluded
          </p>
        </div>
      </div>

      <IncomeFigures
        income={data.income ?? 0}
        saved={data.saved ?? 0}
        currency={c}
        running={data.current}
      />

      <StandsOut insights={data.insights ?? []} />

      <Section index="02" title="By category">
        <span class="eyebrow">{monthName(data.month)}</span>
      </Section>
      {spent.length ? (
        <div class="insight-categories">
          <div class="insight-category head eyebrow">
            <span>Category</span>
            <span />
            <span class="right">Spent</span>
            <span class="right">Usual</span>
            <span class="right">Change</span>
          </div>
          {spent.map((x) => (
            <div
              key={x.category_id}
              class={
                "insight-category" +
                (x.category_id ? "" : " uncategorised") +
                (picked === x.category_id ? " picked" : "")
              }
            >
              <button
                class="category-pick"
                aria-pressed={picked === x.category_id}
                title="Show this category's months in the trend"
                onClick={() => setPicked(picked === x.category_id ? null : x.category_id)}
              >
                {x.category || "Uncategorised"}
              </button>
              <span class="category-track">
                <span class="category-fill" style={{ width: `${(x.amount / largest) * 100}%` }} />
              </span>
              <a
                class="right category-amount"
                href={link(x)}
                title={
                  x.refunds
                    ? `${money(x.amount + x.refunds, c)} spent, ${money(x.refunds, c)} back. List these transactions`
                    : "List these transactions"
                }
              >
                {money(x.amount, c)}
                {x.refunds > 0 && <span class="refunded">−{whole(x.refunds, c)} back</span>}
              </a>
              <span class="right hint">{x.average ? whole(x.average, c) : "—"}</span>
              <span class="right category-change">{change(x.amount, x.average)}</span>
            </div>
          ))}
        </div>
      ) : (
        <p class="hint">No spending in {monthName(data.month)}.</p>
      )}
      <p class="hint">
        Refunds and money paid back count against their category in the month they arrive. “Usual”
        is the {usual}. Pick a category to see its months below; its amount lists its transactions.
      </p>

      <Trend
        index="03"
        months={trend}
        focus={data.month}
        currency={c}
        chosen={chosen ? chosen.category || "Uncategorised" : null}
        clear={() => setPicked(null)}
        label={`${chosen ? chosen.category || "Uncategorised" : "Spending"} per month, the last 12 months`}
        pick={pick}
      />

      <Section index="04" title="Through the month" />
      <div class="chart-legend">
        <span>
          <span class="line-key now" /> {monthName(data.month, false)}{" "}
          <strong>{money(data.total, c)}</strong>
        </span>
        {previousMonth && (
          <span>
            <span class="line-key before" /> {monthName(previousMonth, false)}{" "}
            <strong>{money(data.previous, c)}</strong>
          </span>
        )}
      </div>
      <RunningTotal
        daily={data.daily}
        previous={data.previous_daily}
        days={data.days}
        currency={c}
        names={[monthName(data.month, false), monthName(previousMonth, false)]}
      />

      <Largest index="05" list={data.largest ?? []} />
    </>
  );
}

function YearView({
  data,
  picked,
  setPicked,
  pick,
}: {
  data: YearInsights;
  picked: number | null;
  setPicked: (id: number | null) => void;
  pick: (month: string) => void;
}) {
  const c = data.currency;
  const last = String(data.year - 1);
  const categories = data.categories ?? [];
  const spent = categories.filter((x) => x.amount > 0);
  const largest = Math.max(...spent.map((x) => x.amount), 1);
  const chosen = picked === null ? null : categories.find((x) => x.category_id === picked);
  const months = data.months ?? [];
  const trend = chosen
    ? months.map((m, i) => ({ month: m.month, amount: chosen.months[i] ?? 0 }))
    : months;
  const perMonth = (amount: number) =>
    data.month_count > 0 ? Math.round(amount / data.month_count) : 0;
  const counted =
    months.length === 12
      ? "all 12 months"
      : months.length
        ? `${monthName(months[0].month, false)} to ${monthName(months[months.length - 1].month, false)}`
        : "no months yet";
  const link = (x: { category_id: number }) =>
    `#transactions?category=${x.category_id || "none"}&period=year-${data.year}`;
  return (
    <>
      <div class="figures insight-figures">
        <div class="figure wide">
          <span class="eyebrow">
            Spent in {data.year}
            {data.current ? " so far" : ""}
          </span>
          <div class="figure-value hero">{money(data.total, c)}</div>
          {data.refunds > 0 && (
            <p class="hint">After {money(data.refunds, c)} of refunds and money back</p>
          )}
          {data.previous_average > 0 && (
            <Delta
              a={data.average}
              b={data.previous_average}
              against={`a month vs ${last} (${whole(data.previous_average, c)})`}
            />
          )}
        </div>
        <div class="figure">
          <span class="eyebrow">{data.current ? "On pace for" : "Monthly average"}</span>
          <div class="figure-value">
            {money(data.current ? (data.projected ?? data.total) : data.average, c)}
          </div>
          <p class="hint">
            {data.current
              ? `Spent so far, plus ${whole(data.average, c)} a month for the rest of the year`
              : `Over ${counted}`}
          </p>
        </div>
        <div class="figure">
          <span class="eyebrow">Transactions</span>
          <div class="figure-value">{String(data.count).padStart(2, "0")}</div>
          <p class="hint">
            {spent.length} {spent.length === 1 ? "category" : "categories"}, transfers excluded
          </p>
        </div>
      </div>

      <IncomeFigures
        income={data.income ?? 0}
        saved={data.saved ?? 0}
        currency={c}
        running={data.current}
      />

      <StandsOut insights={data.insights ?? []} />

      <Section index="02" title="By category">
        <span class="eyebrow">{data.year}</span>
      </Section>
      {spent.length ? (
        <div class="insight-categories">
          <div class="insight-category head eyebrow">
            <span>Category</span>
            <span />
            <span class="right">Spent</span>
            <span class="right">A month</span>
            <span class="right">vs {last}</span>
          </div>
          {spent.map((x) => (
            <div
              key={x.category_id}
              class={
                "insight-category" +
                (x.category_id ? "" : " uncategorised") +
                (picked === x.category_id ? " picked" : "")
              }
            >
              <button
                class="category-pick"
                aria-pressed={picked === x.category_id}
                title="Show this category's months in the trend"
                onClick={() => setPicked(picked === x.category_id ? null : x.category_id)}
              >
                {x.category || "Uncategorised"}
              </button>
              <span class="category-track">
                <span class="category-fill" style={{ width: `${(x.amount / largest) * 100}%` }} />
              </span>
              <a
                class="right category-amount"
                href={link(x)}
                title={
                  x.refunds
                    ? `${money(x.amount + x.refunds, c)} spent, ${money(x.refunds, c)} back. List these transactions`
                    : "List these transactions"
                }
              >
                {money(x.amount, c)}
                {x.refunds > 0 && <span class="refunded">−{whole(x.refunds, c)} back</span>}
              </a>
              <span class="right hint">{whole(perMonth(x.amount), c)}</span>
              <span class="right category-change">
                {data.previous_average > 0 ? change(perMonth(x.amount), x.previous_average) : "—"}
              </span>
            </div>
          ))}
        </div>
      ) : (
        <p class="hint">No spending in {data.year}.</p>
      )}
      <p class="hint">
        Counts {counted}
        {data.current ? ", this month as far as it’s gone" : ""}.{" "}
        {data.previous_average > 0
          ? `“vs ${last}” compares the monthly average with ${last}’s.`
          : `Ledger has too little of ${last} to compare with.`}{" "}
        Pick a category to see its months below; its amount lists its transactions.
      </p>

      <Trend
        index="03"
        months={trend}
        focus=""
        currency={c}
        chosen={chosen ? chosen.category || "Uncategorised" : null}
        clear={() => setPicked(null)}
        label={`${chosen ? chosen.category || "Uncategorised" : "Spending"} per month in ${data.year}`}
        pick={pick}
      />

      <Largest index="04" list={data.largest ?? []} />
    </>
  );
}
