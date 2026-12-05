package store

import (
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/audemed44/ledger/internal/alerts"
	"github.com/audemed44/ledger/internal/fixture"
)

func TestMonthInsights(t *testing.T) {
	s := testStore(t)
	p := fixture.AlertParser()
	p.Issuer, p.AccountKind, p.Direction = "HDFC", "bank", "debit"
	p, _ = s.SaveParser(p)
	n := 0
	mail := func(amount, merchant, date string) {
		n++
		raw := strings.Replace(string(fixture.Mail(fmt.Sprintf("m%d", n),
			"INR "+amount+" at "+merchant+" card 9001 on "+date)), "alerts@example.invalid", p.Sender, 1)
		if _, err := s.Ingest([]byte(raw)); err != nil {
			t.Fatal(err)
		}
	}
	// Six months of ₹30,000 rent and ₹4,000 of food, then a November with
	// a big game spend, less food, and something uncategorised.
	for m := 5; m <= 10; m++ {
		mail("30,000.00", "EXAMPLE LANDLORD", fmt.Sprintf("2026-%02d-01", m))
		mail("4,000.00", "EXAMPLE FOOD", fmt.Sprintf("2026-%02d-10", m))
	}
	mail("30,000.00", "EXAMPLE LANDLORD", "2026-11-01")
	if Payee("VPA example@okhdfc (EXAMPLE PAYEE)") != "EXAMPLE PAYEE" || Payee("SWIGGY") != "SWIGGY" {
		t.Fatal("payee")
	}
	mail("1,000.00", "EXAMPLE FOOD", "2026-11-05")
	mail("12,000.00", "EXAMPLE GAME STORE", "2026-11-08")
	mail("3,000.00", "SOMEONE", "2026-11-09")
	cats, _ := s.Categories()
	id := map[string]int64{}
	for _, c := range cats {
		id[c.Name] = c.ID
	}
	for text, cat := range map[string]string{"LANDLORD": "Rent", "EXAMPLE FOOD": "Food delivery", "GAME STORE": "Games"} {
		if _, err := s.SaveCategoryRule(CategoryRule{Contains: text, CategoryID: id[cat]}); err != nil {
			t.Fatal(err)
		}
	}

	now := time.Date(2026, 11, 10, 12, 0, 0, 0, time.Local)
	in, err := s.MonthInsights("2026-11", now)
	if err != nil {
		t.Fatal(err)
	}
	if in.Total != 4600000 || in.Count != 4 || in.Previous != 3400000 || in.Average != 3400000 ||
		in.BaselineCount != 6 || !in.Current || in.Days != 10 || in.DaysInMonth != 30 || in.Projected != 5400000 {
		t.Fatalf("%+v", in)
	}
	if len(in.Months) != TrendMonths || in.Months[11] != (MonthTotal{"2026-11", 4600000, 0}) ||
		in.Months[5] != (MonthTotal{"2026-05", 3400000, 0}) || in.Months[0].Amount != 0 {
		t.Fatal(in.Months)
	}
	if in.Categories[0].Category != "Rent" || in.Categories[0].Average != 3000000 ||
		len(in.Categories[0].Months) != TrendMonths || in.Categories[0].Months[10] != 3000000 {
		t.Fatalf("%+v", in.Categories[0])
	}
	if len(in.Daily) != 30 || in.Daily[7] != 1200000 || len(in.PreviousDaily) != 31 || in.PreviousDaily[9] != 400000 {
		t.Fatal(in.Daily, in.PreviousDaily)
	}
	if len(in.Largest) != 4 || in.Largest[0].Merchant != "EXAMPLE LANDLORD" || in.Largest[1].Category != "Games" {
		t.Fatalf("%+v", in.Largest)
	}
	got := []string{}
	for _, i := range in.Insights {
		got = append(got, i.Tone+": "+i.Text)
	}
	want := []string{
		"up: On pace for ₹54,000 this month, 59% above your 6-month average (₹34,000).",
		"up: Games is new: ₹12,000 this month, nothing in the 6 months before.",
		"info: Largest single spend: ₹30,000 on 1 Nov, EXAMPLE LANDLORD (Rent, 65% of the month).",
		"info: ₹3,000 (7%) is uncategorised, so these numbers are rougher than they could be.",
	}
	if strings.Join(got, "\n") != strings.Join(want, "\n") {
		t.Fatalf("insights:\n%s\nwant:\n%s", strings.Join(got, "\n"), strings.Join(want, "\n"))
	}

	// A finished month: no projection, and categories down on their usual.
	december := time.Date(2026, 12, 15, 12, 0, 0, 0, time.Local)
	in, _ = s.MonthInsights("2026-11", december)
	if in.Current || in.Projected != 0 || in.Days != 30 {
		t.Fatalf("%+v", in)
	}
	got = got[:0]
	for _, i := range in.Insights {
		got = append(got, i.Tone+": "+i.Text)
	}
	if got[0] != "up: Spent ₹46,000 this month, 35% above your 6-month average (₹34,000)." ||
		got[2] != "down: Food delivery: ₹1,000, 75% below its usual ₹4,000." {
		t.Fatal(strings.Join(got, "\n"))
	}
	// A category well above a usual it has: how many times over.
	mail("20,000.00", "EXAMPLE FOOD", "2026-11-20")
	in, _ = s.MonthInsights("2026-11", december)
	found := false
	for _, i := range in.Insights {
		found = found || i.Text == "Food delivery: ₹21,000, 5.2× its usual ₹4,000."
	}
	if !found {
		t.Fatal(in.Insights)
	}

	// The first month Ledger has: no baseline, so no comparisons.
	in, _ = s.MonthInsights("2026-05", december)
	if in.BaselineCount != 0 || in.Average != 0 || in.Insights[0].Text[:7] != "Largest" {
		t.Fatalf("%+v", in.Insights)
	}
}

func TestInsightsTakeRefundsOffTheirCategory(t *testing.T) {
	s := testStore(t)
	out := fixture.AlertParser()
	out.Issuer, out.AccountKind, out.Direction = "HDFC", "card", "debit"
	out, _ = s.SaveParser(out)
	in := fixture.AlertParser()
	in.Name, in.Issuer, in.AccountKind, in.Direction = "In", "HDFC", "card", "credit"
	in.Sender = "in@example.invalid"
	in, _ = s.SaveParser(in)
	n := 0
	mail := func(p alerts.Parser, amount, merchant, date string) {
		n++
		raw := strings.Replace(string(fixture.Mail(fmt.Sprintf("r%d", n),
			"INR "+amount+" at "+merchant+" card 4242 on "+date)), "alerts@example.invalid", p.Sender, 1)
		if _, err := s.Ingest([]byte(raw)); err != nil {
			t.Fatal(err)
		}
	}
	mail(out, "1,000.00", "EXAMPLE FOOD", "2026-11-02")
	mail(in, "400.00", "EXAMPLE FOOD REFUND", "2026-11-03")
	mail(out, "3,540.00", "ANNUAL FEE", "2026-11-04")
	mail(in, "5,000.00", "ANNUAL FEE REVERSAL", "2026-11-05")
	mail(in, "50,000.00", "SALARY", "2026-11-06")
	cats, _ := s.Categories()
	id := map[string]int64{}
	for _, c := range cats {
		id[c.Name] = c.ID
	}
	s.SaveCategoryRule(CategoryRule{Contains: "EXAMPLE FOOD", CategoryID: id["Food delivery"]})
	s.SaveCategoryRule(CategoryRule{Contains: "ANNUAL FEE", CategoryID: id["Fees & charges"]})

	got, err := s.MonthInsights("2026-11", time.Date(2026, 12, 1, 0, 0, 0, 0, time.Local))
	if err != nil {
		t.Fatal(err)
	}
	// Food: 1,000 - 400. Fees: 3,540 - 5,000, but never below zero. The
	// uncategorised salary isn't spending at all.
	// A credit on a card isn't income either: only bank accounts take it.
	if got.Total != 60000 || got.Refunds != 540000 || got.Count != 2 || got.Income != 0 {
		t.Fatalf("%+v", got)
	}
	amounts := map[string][2]int64{}
	for _, c := range got.Categories {
		amounts[c.Category] = [2]int64{c.Amount, c.Refunds}
	}
	if amounts["Food delivery"] != [2]int64{60000, 40000} || amounts["Fees & charges"] != [2]int64{0, 500000} {
		t.Fatal(amounts)
	}
	if got.Daily[1] != 100000 || got.Daily[2] != -40000 || got.Daily[5] != 0 {
		t.Fatal(got.Daily)
	}
}

func TestYearInsightsAndEmptyMonths(t *testing.T) {
	s := testStore(t)
	p := fixture.AlertParser()
	p.Issuer, p.AccountKind, p.Direction = "HDFC", "bank", "debit"
	p, _ = s.SaveParser(p)
	n := 0
	mail := func(amount, merchant, date string) {
		n++
		raw := strings.Replace(string(fixture.Mail(fmt.Sprintf("m%d", n),
			"INR "+amount+" at "+merchant+" card 9001 on "+date)), "alerts@example.invalid", p.Sender, 1)
		if _, err := s.Ingest([]byte(raw)); err != nil {
			t.Fatal(err)
		}
	}
	// Ledger starts in September 2025: ₹20,000 of rent a month that year,
	// ₹30,000 from January, and one ₹12,000 game in March.
	for m := 9; m <= 12; m++ {
		mail("20,000.00", "EXAMPLE LANDLORD", fmt.Sprintf("2025-%02d-01", m))
	}
	for m := 1; m <= 4; m++ {
		mail("30,000.00", "EXAMPLE LANDLORD", fmt.Sprintf("2026-%02d-01", m))
	}
	mail("12,000.00", "EXAMPLE GAME STORE", "2026-03-08")
	// ₹50,000 of salary into the bank account each month of 2026.
	in := fixture.AlertParser()
	in.Name, in.Issuer, in.AccountKind, in.Direction = "In", "HDFC", "bank", "credit"
	in.Sender = "in@example.invalid"
	in, _ = s.SaveParser(in)
	for m := 1; m <= 4; m++ {
		n++
		raw := strings.Replace(string(fixture.Mail(fmt.Sprintf("m%d", n),
			"INR 50,000.00 at EXAMPLE EMPLOYER card 9001 on "+fmt.Sprintf("2026-%02d-20", m))), "alerts@example.invalid", in.Sender, 1)
		if _, err := s.Ingest([]byte(raw)); err != nil {
			t.Fatal(err)
		}
	}
	cats, _ := s.Categories()
	id := map[string]int64{}
	for _, c := range cats {
		id[c.Name] = c.ID
	}
	for text, cat := range map[string]string{"LANDLORD": "Rent", "GAME STORE": "Games"} {
		if _, err := s.SaveCategoryRule(CategoryRule{Contains: text, CategoryID: id[cat]}); err != nil {
			t.Fatal(err)
		}
	}
	// 15 April: half of April has passed.
	now := time.Date(2026, 4, 15, 12, 0, 0, 0, time.Local)

	// A month before Ledger's first has nothing, as empty lists.
	empty, err := s.MonthInsights("2025-06", now)
	if err != nil || empty.First != "2025-09" || empty.Categories == nil || len(empty.Categories) != 0 || empty.Total != 0 {
		t.Fatalf("%+v %v", empty, err)
	}

	y, err := s.YearInsights(2026, now)
	if err != nil {
		t.Fatal(err)
	}
	if y.First != "2025-09" || !y.Current || y.Total != 13200000 || y.Count != 5 || y.MonthCount != 3.5 ||
		y.Previous != 8000000 || y.PreviousAverage != 2000000 || len(y.Months) != 4 ||
		y.Months[2] != (MonthTotal{"2026-03", 4200000, 5000000}) || y.Average != 3771429 {
		t.Fatalf("%+v", y)
	}
	if y.Income != 20000000 || y.Saved != 6800000 {
		t.Fatalf("income %d saved %d", y.Income, y.Saved)
	}
	march, _ := s.MonthInsights("2026-03", now)
	if march.Income != 5000000 || march.Saved != 800000 ||
		!strings.Contains(fmt.Sprint(march.Insights), "Saved ₹8,000 of ₹50,000 income this month (16%).") {
		t.Fatalf("%+v", march)
	}
	if april, _ := s.MonthInsights("2026-04", now); strings.Contains(fmt.Sprint(april.Insights), "income") {
		t.Fatal("a running month says what's saved", april.Insights)
	}
	if y.Projected != 13200000+int64(3771429*8.5+0.5) {
		t.Fatal("projected", y.Projected)
	}
	if len(y.Categories) != 2 || y.Categories[0].Category != "Rent" || y.Categories[0].Amount != 12000000 ||
		y.Categories[0].PreviousAverage != 2000000 || len(y.Categories[0].Months) != 4 || y.Categories[1].Category != "Games" {
		t.Fatalf("%+v", y.Categories)
	}
	if len(y.Largest) != 5 || y.Largest[0].Amount != 3000000 {
		t.Fatalf("%+v", y.Largest)
	}
	said := ""
	for _, i := range y.Insights {
		said += i.Text + "\n"
	}
	for _, want := range []string{
		"Averaging ₹37,714 a month, 89% above 2025's ₹20,000.",
		"Rent was the largest category: ₹1,20,000, 91% of the year.",
		"Rent: ₹34,286 a month, up from ₹20,000 in 2025.",
		"Most spent in March: ₹42,000.",
		"Saved ₹68,000 of ₹2,00,000 income so far this year (34%).",
	} {
		if !strings.Contains(said, want) {
			t.Errorf("missing %q in:\n%s", want, said)
		}
	}

	// 2025 counts September to December; a year with nothing is empty.
	last, _ := s.YearInsights(2025, now)
	if last.Current || last.Total != 8000000 || len(last.Months) != 4 || last.Average != 2000000 || last.Projected != 0 {
		t.Fatalf("%+v", last)
	}
	// Fewer than MinCompareMonths of the year before aren't compared with.
	s.DB.Exec("DELETE FROM transactions WHERE substr(date,1,7) IN ('2025-09','2025-10')")
	if y, _ = s.YearInsights(2026, now); y.Previous != 4000000 || y.PreviousAverage != 0 ||
		y.Categories[0].PreviousAverage != 0 || strings.Contains(fmt.Sprint(y.Insights), "2025") {
		t.Fatalf("%+v", y)
	}
	none, _ := s.YearInsights(2020, now)
	if none.Total != 0 || len(none.Months) != 0 || none.Categories == nil || len(none.Insights) != 0 {
		t.Fatalf("%+v", none)
	}
}
