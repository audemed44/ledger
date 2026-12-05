package store

import (
	"fmt"
	"math"
	"sort"
	"strconv"
	"time"

	"github.com/audemed44/ledger/internal/ledger"
)

// A year's Insights count spending the same way as a month's. Months
// before Ledger's first and after the current one aren't counted, so a
// partial year's monthly average is over the months it has, and a year is
// compared with the year before by that average, not by its total, and
// only when Ledger has at least MinCompareMonths of that year.

// MinCompareMonths is the fewest months of the year before worth comparing
// a year with: one stray month says little.
const MinCompareMonths = 3

// YearCategory is one category's spending in the year and the year before.
type YearCategory struct {
	CategoryID int64  `json:"category_id"`
	Category   string `json:"category"`
	Amount     int64  `json:"amount"`
	Count      int    `json:"count"`
	Refunds    int64  `json:"refunds"`
	// Previous is the year before's total; PreviousAverage its monthly
	// average over the months counted then (0 below MinCompareMonths).
	Previous        int64 `json:"previous"`
	PreviousAverage int64 `json:"previous_average"`
	// Months is the category's spending per counted month, oldest first.
	Months []int64 `json:"months"`
}

// YearInsights is the Insights page for one year.
type YearInsights struct {
	Year     int    `json:"year"`
	Currency string `json:"currency"`
	First    string `json:"first"`
	Total    int64  `json:"total"`
	Count    int    `json:"count"`
	Refunds  int64  `json:"refunds"`
	// Income and Saved are as in a month's Insights, over the counted months.
	Income int64 `json:"income"`
	Saved  int64 `json:"saved"`
	// Average is per counted month; MonthCount how many months are counted
	// (a running month counts as the share of it that has passed).
	Average    int64   `json:"average"`
	MonthCount float64 `json:"month_count"`
	// Previous is the year before's total and PreviousAverage its monthly
	// average, both 0 when Ledger has nothing for it; PreviousAverage is
	// also 0 when Ledger has fewer than MinCompareMonths of it.
	Previous        int64 `json:"previous"`
	PreviousAverage int64 `json:"previous_average"`
	// Projected, for the current year only, is the total so far plus the
	// monthly average for the months left.
	Projected  int64                `json:"projected,omitempty"`
	Current    bool                 `json:"current"`
	Months     []MonthTotal         `json:"months"`
	Categories []YearCategory       `json:"categories"`
	Largest    []ledger.Transaction `json:"largest"`
	Insights   []Insight            `json:"insights"`
}

// countedMonths is the months of year that Ledger counts, as of now: from
// first (or January) through the current month (or December), and how many
// months they come to, the running month by the share of it that's passed.
func countedMonths(year int, first string, now time.Time) ([]string, float64) {
	months := []string{}
	var count float64
	if first == "" {
		return months, 0
	}
	for m := 1; m <= 12; m++ {
		start := time.Date(year, time.Month(m), 1, 0, 0, 0, 0, now.Location())
		key := start.Format("2006-01")
		if key < first || start.After(now) {
			continue
		}
		months = append(months, key)
		if start.Year() == now.Year() && start.Month() == now.Month() {
			count += float64(now.Day()) / float64(start.AddDate(0, 1, -1).Day())
		} else {
			count++
		}
	}
	return months, count
}

// YearInsights works out the Insights for year, as of now.
func (s *Store) YearInsights(year int, now time.Time) (YearInsights, error) {
	out := YearInsights{Year: year, Current: year == now.Year(), Months: []MonthTotal{},
		Categories: []YearCategory{}, Largest: []ledger.Transaction{}}
	var err error
	if out.First, err = s.firstMonth(); err != nil {
		return out, err
	}
	from, to := strconv.Itoa(year)+"-01", strconv.Itoa(year)+"-12"
	out.Currency = s.spendingCurrency(from, to)
	sp, err := s.spending(out.Currency, strconv.Itoa(year-1)+"-01", to)
	if err != nil {
		return out, err
	}
	income, err := s.income(out.Currency, from, to)
	if err != nil {
		return out, err
	}
	months, count := countedMonths(year, out.First, now)
	before, beforeCount := countedMonths(year-1, out.First, now)
	compare := beforeCount
	if beforeCount < MinCompareMonths {
		compare = 0
	}
	out.MonthCount = count
	perMonth := func(total int64, n float64) int64 {
		if n <= 0 {
			return 0
		}
		return int64(math.Round(float64(total) / n))
	}

	for _, m := range months {
		out.Months = append(out.Months, MonthTotal{m, sp.monthly[m], income[m]})
		out.Total += sp.monthly[m]
		out.Income += income[m]
	}
	for _, m := range before {
		out.Previous += sp.monthly[m]
	}
	out.Saved = out.Income - out.Total
	out.Average = perMonth(out.Total, count)
	out.PreviousAverage = perMonth(out.Previous, compare)
	if out.Current && count > 0 {
		out.Projected = out.Total + int64(math.Round(float64(out.Average)*(12-count)))
	}

	for category, name := range sp.names {
		c := YearCategory{CategoryID: category, Category: name, Months: []int64{}}
		for _, m := range months {
			k := monthCategory{m, category}
			c.Amount += sp.amounts[k]
			c.Count += sp.counts[k]
			c.Refunds += sp.refunds[k]
			c.Months = append(c.Months, sp.amounts[k])
		}
		for _, m := range before {
			c.Previous += sp.amounts[monthCategory{m, category}]
		}
		c.PreviousAverage = perMonth(c.Previous, compare)
		out.Count += c.Count
		out.Refunds += c.Refunds
		if c.Amount == 0 && c.Count == 0 && c.Refunds == 0 && c.Previous == 0 {
			continue
		}
		out.Categories = append(out.Categories, c)
	}
	sort.Slice(out.Categories, func(i, j int) bool {
		a, b := out.Categories[i], out.Categories[j]
		if a.Amount != b.Amount {
			return a.Amount > b.Amount
		}
		if a.Previous != b.Previous {
			return a.Previous > b.Previous
		}
		return a.Category < b.Category
	})
	if len(months) > 0 {
		if out.Largest, err = s.largestBetween(months[0], months[len(months)-1], out.Currency, 10); err != nil {
			return out, err
		}
	}
	out.Insights = observeYear(out)
	return out, nil
}

// observeYear picks out what's worth saying about a year: its monthly
// average against the year before, the largest categories, the ones that
// moved most since last year, its busiest month, the largest spend, and
// how much is uncategorised.
func observeYear(in YearInsights) []Insight {
	out := []Insight{}
	money := func(v int64) string { return rupees(v, in.Currency) }
	const floor = 200000 // ₹2,000 a month: smaller differences aren't worth a line
	if in.Total == 0 {
		return out
	}
	last := strconv.Itoa(in.Year - 1)

	if in.Average > 0 && in.PreviousAverage > 0 {
		p := percent(in.Average, in.PreviousAverage)
		tone, how := "info", fmt.Sprintf("in line with %s's %s", last, money(in.PreviousAverage))
		switch {
		case p >= 10:
			tone, how = "up", fmt.Sprintf("%d%% above %s's %s", p, last, money(in.PreviousAverage))
		case p <= -10:
			tone, how = "down", fmt.Sprintf("%d%% below %s's %s", -p, last, money(in.PreviousAverage))
		}
		out = append(out, Insight{fmt.Sprintf("Averaging %s a month, %s.", money(in.Average), how), tone})
	}
	if in.Income > 0 {
		when := "in " + strconv.Itoa(in.Year)
		if in.Current {
			when = "so far this year"
		}
		out = append(out, savedLine(in.Income, in.Total, money, when))
	}
	if in.Current && in.Projected > 0 {
		out = append(out, Insight{fmt.Sprintf("On pace for %s by the end of the year.", money(in.Projected)), "info"})
	}

	// The largest category, then the ones furthest from last year's monthly average.
	type move struct {
		c    YearCategory
		diff int64
	}
	moves, named := []move{}, false
	for _, c := range in.Categories {
		if c.CategoryID == 0 || c.Amount == 0 {
			continue
		}
		if !named {
			named = true
			out = append(out, Insight{fmt.Sprintf("%s was the largest category: %s, %d%% of the year.",
				c.Category, money(c.Amount), int(math.Round(float64(c.Amount)/float64(in.Total)*100))), "info"})
		}
		if in.MonthCount > 0 && c.PreviousAverage > 0 {
			average := int64(math.Round(float64(c.Amount) / in.MonthCount))
			if d := average - c.PreviousAverage; d >= floor || -d >= floor {
				moves = append(moves, move{c, d})
			}
		}
	}
	sort.Slice(moves, func(i, j int) bool { return abs(moves[i].diff) > abs(moves[j].diff) })
	for i, m := range moves {
		if i == 2 {
			break
		}
		average := m.c.PreviousAverage + m.diff
		tone, word := "up", "up from"
		if m.diff < 0 {
			tone, word = "down", "down from"
		}
		out = append(out, Insight{fmt.Sprintf("%s: %s a month, %s %s in %s.", m.c.Category, money(average), word,
			money(m.c.PreviousAverage), last), tone})
	}

	// The busiest whole month (the running one hasn't finished).
	var busiest MonthTotal
	for _, m := range in.Months {
		if in.Current && m.Month == in.Months[len(in.Months)-1].Month {
			continue
		}
		if m.Amount > busiest.Amount {
			busiest = m
		}
	}
	if busiest.Amount > 0 && len(in.Months) > 1 {
		date, _ := time.Parse("2006-01", busiest.Month)
		out = append(out, Insight{fmt.Sprintf("Most spent in %s: %s.", date.Format("January"), money(busiest.Amount)), "info"})
	}

	if len(in.Largest) > 0 {
		t := in.Largest[0]
		date, _ := time.Parse("2006-01-02", t.Date[:min(10, len(t.Date))])
		out = append(out, Insight{fmt.Sprintf("Largest single spend: %s on %s, %s.",
			money(t.Amount), date.Format("2 Jan"), Payee(t.Merchant)), "info"})
	}
	for _, c := range in.Categories {
		if c.CategoryID == 0 && c.Amount > 0 && c.Amount*20 >= in.Total {
			out = append(out, Insight{fmt.Sprintf("%s (%d%%) is uncategorised, so these numbers are rougher than they could be.",
				money(c.Amount), int(math.Round(float64(c.Amount)/float64(in.Total)*100))), "info"})
		}
	}
	return out
}

func abs(v int64) int64 {
	if v < 0 {
		return -v
	}
	return v
}
