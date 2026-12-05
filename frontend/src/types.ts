// Shapes of the JSON the server returns.
export type Parser = {
  issuer?: string;
  account_kind?: string;
  id: number;
  name: string;
  sender: string;
  subject: string;
  pattern: string;
  date_layout: string;
  timezone: string;
  currency: string;
  direction: string;
  enabled: boolean;
  description?: string;
  wordings?: Wording[];
};
// Wording is another way an alert is worded, with its own body pattern.
export type Wording = { pattern: string; date_layout: string; account_kind?: string };
export type Transaction = {
  account_id?: string;
  account_kind?: string;
  id: number;
  message_id: number;
  merchant: string;
  account: string;
  amount: number;
  currency: string;
  direction: string;
  date: string;
  reference: string;
  status: string;
  issuer: string;
  matched?: boolean;
  placeholder?: boolean;
  transfer?: "" | "paired" | "rule" | "manual" | "pending";
  transfer_of?: number;
  card_payment?: boolean;
  category_id?: number;
  category?: string;
  category_source?: "" | "rule" | "manual";
};
export type Category = { id: number; name: string };
export type CategoryRule = {
  id: number;
  issuer: string;
  contains: string;
  category_id: number;
  category: string;
};
export type Message = {
  id: number;
  sender: string;
  subject: string;
  date: string;
  body?: string;
  state: string;
  reason: string;
  body_format?: "plain" | "html";
  attachments?: { part: number; name: string; content_type: string }[];
  has_pdf?: boolean;
  can_parse?: boolean;
  content_error?: string;
};
export type Summary = {
  /** Foyer, the homelab's start page (HOMEPAGE_URL). */
  foyer_url?: string;
  totals: { currency: string; debit: number; credit: number }[];
  accounts: { id: string; issuer: string; kind: string; last_four: string }[];
  transactions: number;
  queued: number;
  parsers: number;
  dues: Due[];
  reminders: { enabled: boolean; days: number[]; on_statement: boolean };
  month: string;
  demo: boolean;
};
export type Due = {
  account_id: string;
  issuer: string;
  last_four: string;
  statement_date: string;
  due_date: string;
  currency: string;
  total_due: number;
  minimum_due: number;
  paid: number;
  remaining: number;
  days: number;
  settled: boolean;
  status: "paid" | "due" | "overdue";
};
export type Sync = {
  configured: boolean;
  running: boolean;
  last_sync: string;
  error: string;
  label: string;
  interval: string;
};
export type Preview = {
  matched: boolean;
  ignored: boolean;
  transaction?: Transaction;
};
export type StatementParser = {
  balance_tolerance_paise: number;
  id: number;
  name: string;
  adapter: string;
  password_slot: number;
  triggers?: Trigger[];
};
export type Trigger = { sender: string; subject: string; filename: string };
export type Mark = { field: string; start: number; end: number };
export type Example = { pattern: string; date_layout?: string; subject: string };
export type PDFConfig = {
  password_slots: number[];
  adapters: { id: string; name: string; description: string }[];
};
export type PDFResult = {
  fingerprint?: string;
  imported?: {
    statement_id: number;
    count: number;
    matched: number;
    flagged: number;
    already_imported: boolean;
  };
  automatic?: boolean;
  automatic_error?: string;
  text: string;
  password_slot: number;
  parser_name?: string;
  parse_error?: string;
  statement?: {
    transactions: Transaction[];
    issuer: string;
    account: string;
    account_kind: string;
    date: string;
    due_date: string;
    minimum_due: number;
    opening: number;
    total_due: number;
    balanced: boolean;
    rounding_accepted?: boolean;
    balance_tolerance_paise?: number;
    discrepancy: number;
    warnings: string[];
  };
};
/** A month's spending (amount) and income. */
export type MonthTotal = { month: string; amount: number; income: number };
export type CategoryInsight = {
  category_id: number;
  category: string;
  amount: number;
  count: number;
  previous: number;
  average: number;
  /** What came back in the category this month, already taken off amount. */
  refunds: number;
  /** Spending per trend month, oldest first. */
  months: number[];
};
/** A month's spending, from /api/insights. */
export type Insights = {
  month: string;
  currency: string;
  /** The earliest month Ledger has anything for, "" when it has nothing. */
  first: string;
  total: number;
  count: number;
  /** What came back this month, already taken off total. */
  refunds: number;
  /** Credits to bank accounts that aren't transfers or refunds, and what's left after spending. */
  income: number;
  saved: number;
  previous: number;
  average: number;
  baseline_count: number;
  days: number;
  days_in_month: number;
  projected?: number;
  current: boolean;
  months: MonthTotal[];
  categories: CategoryInsight[];
  daily: number[];
  previous_daily: number[];
  largest: Transaction[];
  insights: { text: string; tone: "up" | "down" | "info" }[];
};
export type YearCategory = {
  category_id: number;
  category: string;
  amount: number;
  count: number;
  refunds: number;
  /** The year before's total, and its monthly average. */
  previous: number;
  previous_average: number;
  /** Spending per counted month, oldest first. */
  months: number[];
};
/** A year's spending, from /api/insights?year=. */
export type YearInsights = {
  year: number;
  currency: string;
  first: string;
  total: number;
  count: number;
  refunds: number;
  income: number;
  saved: number;
  /** Per counted month; a running month counts as the share that's passed. */
  average: number;
  month_count: number;
  previous: number;
  previous_average: number;
  projected?: number;
  current: boolean;
  /** The months counted: from Ledger's first (or January) to now (or December). */
  months: MonthTotal[];
  categories: YearCategory[];
  largest: Transaction[];
  insights: { text: string; tone: "up" | "down" | "info" }[];
};
