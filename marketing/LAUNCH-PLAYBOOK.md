# Brave Buddies: 14-Day Launch Playbook (500+ Copies & Bundles / 10,000+ PLN Net Profit)

**Goal:** Sell **500+ personalised Brave Buddies books** across single checkouts and prepaid 2/3/5-book bundles in 14 days, generating **10,000+ PLN net profit**, while staying strictly inside the **400 PLN/month upfront spend cap** and keeping every approval/safety gate intact (`POSTING_ENABLED` off until Anvesh approves Stage 1 + Stage 2).

> **CRITICAL POLAND LEGAL & TAX WARNING (READ BEFORE SCALING)**
> Earning **10,000+ PLN net profit** requires roughly **11,500–16,000 PLN in gross revenue**, which **EXCEEDS Poland's 2026 unregistered activity (*działalność nierejestrowana*) limit of 10,813.50 PLN per quarter** (225% of the 2026 minimum wage of 4,806 PLN/month).
>
> **Do not cross 10,813.50 PLN gross revenue in a quarter** (or launch full-scale paid campaigns) until Anvesh completes the 5-point legal & tax clearance checklist in [Section 5](#5-poland-legal--tax-warning-check-before-crossing-1081350-pln) — including residence permit business rights, the 60-month rule, BNY employer contract / OBA clearance, JDG vs. business incubator, and EU VAT / OSS.

---

## 1. Unit Economics Across PL / EU / US

Assumptions used below (conservative on fees so profit is never overstated):
- **FX reference rates:** `1 EUR = 4.30 PLN`, `1 USD = 4.00 PLN`.
- **Stripe fee benchmark:** `2.9% + 1.20 PLN` per checkout (covers cross-border/non-EEA cards and FX buffer; domestic EEA cards are lower, ~1.5% + 1.00 PLN, which improves real margin further).
- **Workers AI cost (`@cf/black-forest-labs/flux-2-klein-4b`):** `~$0.113 / book ≈ 0.45 PLN / book` (verified on R2 demo book `f6653735...`: 17 page tries + refs + vision QA).
- **VAT sensitivity:** Retail prices in PL/EU are VAT-inclusive. The table shows both **Net Pre-Tax PLN** (relevant under VAT-exempt status) and **Net After 23% VAT** (`Gross - Gross / 1.23`), which is the strictest worst-case tax stress test. *(Ask a Polish accountant whether personalised PDF storybooks qualify for the 5% e-book VAT rate or 23% standard rate if VAT-registered.)*

### Poland (PL — PLN)

| Tier | Copies | Gross (PLN) | Price / Copy | Stripe Fee (2.9% + 1.20 zł) | Workers AI (0.45 zł/book) | Net Pre-Tax (PLN) | Margin % | 23% VAT Portion | Net After 23% VAT (PLN) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Single (`single`) | 1 | 39.00 zł | 39.00 zł | 2.33 zł | 0.45 zł | **36.22 zł** | 92.9% | 7.29 zł | **28.93 zł** |
| 2-Pack (`pack2`) | 2 | 64.00 zł | 32.00 zł | 3.06 zł | 0.90 zł | **60.04 zł** | 93.8% | 11.97 zł | **48.07 zł** |
| 3-Pack (`pack3`) | 3 | 89.00 zł | 29.67 zł | 3.78 zł | 1.35 zł | **83.87 zł** | 94.2% | 16.64 zł | **67.23 zł** |
| 5-Pack (`pack5`) | 5 | 129.00 zł | 25.80 zł | 4.94 zł | 2.25 zł | **121.81 zł** | 94.4% | 24.12 zł | **97.69 zł** |

### Europe (EU — EUR @ 4.30 PLN/EUR)

| Tier | Copies | Gross (EUR) | Gross (PLN eq.) | Stripe Fee (PLN eq.) | Workers AI (PLN) | Net Pre-Tax (PLN) | Net After 23% VAT (PLN) |
|---|---:|---:|---:|---:|---:|---:|---:|
| Single | 1 | €9.99 | 42.96 zł | 2.45 zł | 0.45 zł | **40.06 zł** | **32.03 zł** |
| 2-Pack | 2 | €15.99 | 68.76 zł | 3.19 zł | 0.90 zł | **64.67 zł** | **51.81 zł** |
| 3-Pack | 3 | €21.99 | 94.56 zł | 3.94 zł | 1.35 zł | **89.27 zł** | **71.59 zł** |
| 5-Pack | 5 | €31.99 | 137.56 zł | 5.19 zł | 2.25 zł | **130.12 zł** | **104.40 zł** |

### United States (US — USD @ 4.00 PLN/USD)

| Tier | Copies | Gross (USD) | Gross (PLN eq.) | Stripe Fee (PLN eq.) | Workers AI (PLN) | Net Pre-Tax (PLN) | 23% VAT Stress Test (PLN)* |
|---|---:|---:|---:|---:|---:|---:|---:|
| Single | 1 | $12.99 | 51.96 zł | 2.71 zł | 0.45 zł | **48.80 zł** | 39.08 zł |
| 2-Pack | 2 | $21.99 | 87.96 zł | 3.75 zł | 0.90 zł | **83.31 zł** | 66.86 zł |
| 3-Pack | 3 | $29.99 | 119.96 zł | 4.68 zł | 1.35 zł | **113.93 zł** | 91.50 zł |
| 5-Pack | 5 | $42.99 | 171.96 zł | 6.19 zł | 2.25 zł | **163.52 zł** | 131.36 zł |

*\*B2C digital exports to US consumers are generally outside EU/Polish VAT when properly documented; the 23% column is shown only as a worst-case sensitivity floor.*

**Key economic insight:** Because Workers AI costs only **0.45 PLN per book** (~1.2% of retail price), every bundle keeps a **93–94% pre-tax contribution margin** while raising Average Order Value (AOV) from **39 PLN** to **67+ PLN** and cutting Stripe's fixed `1.20 PLN` transaction fee per copy by up to 80%.

---

## 2. Funnel Math: How Bundles Cut Required Checkouts in Half

Selling **500 single books** at 39 PLN requires **500 separate checkouts** — at a 3.0% landing-page conversion rate, that demands **~16,670 visits** in 14 days (~1,190/day).

With **2/3/5-book prepaid bundles** (where parents buy for siblings, upcoming worries, or birthday gifts and redeem codes anytime), we only need **~227–228 orders** at an average of **~2.2 books per order**:

| Tier | Target Orders | Share of Orders | Total Copies | PL Gross (PLN) | Stripe + AI Cost | Net Pre-Tax (PLN) | Net After 23% VAT (PLN) |
|---|---:|---:|---:|---:|---:|---:|---:|
| Single (39 zł) | 100 | 43.9% | 100 | 3,900 zł | 278 zł | 3,622 zł | 2,893 zł |
| 2-Pack (64 zł) | 50 | 21.9% | 100 | 3,200 zł | 198 zł | 3,002 zł | 2,404 zł |
| 3-Pack (89 zł) | 45 | 19.7% | 135 | 4,005 zł | 231 zł | 3,774 zł | 3,025 zł |
| 5-Pack (129 zł) | 33 | 14.5% | 165 | 4,257 zł | 237 zł | 4,020 zł | 3,224 zł |
| **Total (100% PL base)** | **228** | **100%** | **500** | **15,362 zł** | **944 zł** | **14,418 zł** | **11,546 zł** |

*Note: Even if 100% of orders were Polish (lowest price tier) AND taxed at full 23% VAT, **228 orders = 500 copies = 15,362 PLN gross = 11,546 PLN net** (and **14,418 PLN net pre-tax**). If 30% of buyers come from EU/US, gross rises to **~16,500–17,200 PLN** and net rises by another **+1,100–1,600 PLN**.*

### Traffic & Conversion Targets (14 Days)

| Stage | Target | Daily Average | Lever That Drives It |
|---|---:|---:|---|
| Impressions (Reels + FB + Creators + Etsy) | ~260,000 | ~18,600 / day | 28 Reels, 28 FB posts, 15–25 micro-creators, Etsy search |
| Storefront / Etsy clicks (~2.5% CTR) | ~6,500 | ~465 / day | Live Mila sample preview on homepage (`/api/sample`) |
| Completed checkouts (~3.5% CVR) | **228** | **~16.3 / day** | Zero-photo privacy reassurance + 15-min delivery + bundle anchor |
| Total copies delivered (~2.2 books/order) | **500** | **~35.7 / day** | Prepaid code sharing + 3-pack highlighted as "Most Popular" |

### Channel Mix Forecast (228 Orders / 500 Copies)

| Channel | Target Orders | Avg Books/Order | Target Copies | Est. Gross (PLN) | Upfront Spend |
|---|---:|---:|---:|---:|---:|
| 1. IG + FB Reels & Photo Posts (2x/day) | 60 | 2.0 | 120 | 3,900 zł | 0 zł |
| 2. Etsy Digital Book & Bundle Listings | 58 | 2.1 | 122 | 4,150 zł | 10–150 zł* |
| 3. 15–25 PL/EU Micro-Parent Creators (`pack3`) | 65 | 2.4 | 156 | 4,550 zł | ~34 zł (AI cost) |
| 4. Parenting FB Groups + Prepaid Code Viral Loop | 45 | 2.3 | 102 | 2,762 zł | 0 zł |
| **Total** | **228** | **2.19** | **500** | **15,362 zł** | **44–184 zł** |

*\*Etsy Ads stay at 0 zł until organic listings convert; capped at 150 zł max and only with Anvesh's explicit "go".*

---

## 3. Budget Allocation (Strictly Inside the 400 PLN/Month Cap)

| Line Item | Cost (PLN) | Notes |
|---|---:|---|
| 25 creator `pack3` grants (75 books × 0.45 zł Workers AI) | 34 zł | Granted via Studio/admin; zero upfront creator fee |
| Demo book + QA buffer (5 books × 0.45 zł) | 3 zł | Fictional Mila sample book published to `/api/sample` |
| Etsy listing fees (4–8 listings × $0.20) | 7 zł | Paid by Anvesh when publishing Etsy shop |
| Optional Cloudflare Workers Paid plan ($5/mo if needed) | 20 zł | Only if free tier request/Workflow limits are approached |
| Optional Etsy Ads / winning-hook Reel test (Week 2 only) | 0–150 zł | **Gated:** requires proven >3% CVR + Anvesh's explicit "go" |
| **Total Upfront Monthly Spend** | **64–214 zł** | **Leaves 186–336 zł safety buffer under the 400 PLN/month cap** |

*(Workers AI costs for paying customer books — ~225 PLN for 500 books — are variable COGS funded automatically from Stripe payouts, not upfront marketing spend.)*

---

## 4. 4-Channel 14-Day Sprint Plan

### Prerequisites (Day 0 — Before Turning Anything On)
1. **Quality check passes:** One fresh test book on `FLUX.2 klein 4B` clears `bookcheck` and `release-review` cleanly (requires Anvesh's "go").
2. **Stage-1 & Stage-2 approval in `/studio`:**
   - Generate or upgrade demo book bundle with `POST /api/admin/marketing/plan-week` (14 Reels + 14 FB photo posts across 7 days at `08:00` and `19:30 CET`).
   - Approve Stage 1 (book verified).
   - Render all 14 Reels free on laptop (`python marketing\make_reels.py`, Pillow + ffmpeg, zero AI cost).
   - Approve Stage 2 — this automatically writes R2 `social/sample.json` so the storefront's `/api/sample` puts Mila's approved demo book live immediately.
   - Keep `POSTING_ENABLED` off until Anvesh explicitly flips it to `"on"`.
3. **Rule check on all creative:** Illustrated children ONLY (never real children's faces), humanizer-checked natural copy, no AI cliché words, CET timestamps.

### Channel 1: 2x/Day IG + FB Reels & FB Photo Posts (Automated Queue)
- **Cadence:** `08:00 CET` and `19:30 CET` daily (`src/marketing.js` `planWeek` + scheduled crons `0 7 * * *` and `30 18 * * *` UTC).
- **Hook rotation (UTM-tagged per slot):**
  1. `mystery` — Mila + Juniper's brass lantern / Otis the owl / Luna the moth.
  2. `parent pain` — 40-minute bedtime debates, five cups of water, recurring worries.
  3. `wait-for-it` — Reveal of the child's name, favourite pet/toy, and zero-photo privacy.
  4. `question` — Comment-bait poll ("Dark, bad dreams, starting nursery, or new baby?") to boost reach.
  5. `gift-bundle` — Direct showcase of 2-pack (`64 zł`), 3-pack (`89 zł`), and 5-pack (`129 zł`) savings & shareable prepaid codes.
- **UTM convention:** `?utm_source=facebook&utm_medium=organic&utm_campaign=week&utm_content=d{1-7}-{am|pm}-{hook}` (and matching bio link UTM for IG).
- **Week 2 optimization loop:** On Day 7 at `22:30 CET`, read `social/learnings.json` (IG Reel plays/shares/saves) + Stripe UTM checkouts. Drop the lowest-performing hook and allocate 60% of Week 2 slots (Days 8–14) to the top 2 winning hooks + bundle CTAs.

### Channel 2: Etsy Digital Personalised Book + Bundle Listings
*(Anvesh handles Etsy shop setup personally per project rules.)*
- **Launch 4 clean listings on Day 1:**
  1. *Personalised Bedtime Picture Book PDF — Child's Name, Look & Worry (Ages 3–8)* (`39 zł` / `€9.99` / `$12.99`)
  2. *Sibling 2-Book Personalised Story Bundle — Instant Redemption Codes* (`64 zł` / `€15.99` / `$21.99`)
  3. *3-Book Worry Toolkit Bundle — Dark, Bad Dreams, Nursery & More* (`89 zł` / `€21.99` / `$29.99`)
  4. *5-Book Family & Birthday Gift Pack — Shareable Personalised Book Codes* (`129 zł` / `€31.99` / `$42.99`)
- **Listing assets:** 5 watercolour spreads from Mila's approved demo book + 1 "How it works in 15 minutes (no child photo needed)" graphic + 1 bundle savings comparison graphic.
- **Zero-manual fulfillment:** Each Etsy purchase delivers a clean PDF guide with the buyer's prepaid Brave Buddies redemption code (or link to redeem) so the parent customises the child's details directly on the site and gets their 32-page PDF in ~15 minutes.
- **SEO keywords:** *personalised bedtime book pdf*, *custom children's book fear of dark*, *personalized storybook gift toddler*, *personalizowana książka dla dziecka pdf*, *bajka na dobranoc z imieniem dziecka*.

### Channel 3: 15–25 Polish & EU Micro-Parent Creators (Free `pack3` Grants)
- **Target profile:** Polish & EU parenting, Montessori, gentle-parenting, and kid-books Instagram/FB accounts with **3,000–25,000 followers** (high comment engagement, responsive DMs, no agency fees).
- **The offer (costs 1.35 PLN/creator):**
  - Grant each creator one free `pack3` bundle code via `/studio` admin grant (3 personalised books).
  - Creator uses **1 book** for their own child (or fictional demo if they prefer privacy — remind them zero real child photos are ever uploaded!) and **gifts the other 2 codes** to followers who comment their child's biggest bedtime worry.
  - Give each creator a tracked UTM link (`?utm_source=creator&utm_medium=ig&utm_content=<handle>`) and optional 10% follower code (`FIRST10`) so conversions are directly measurable.
- **Outreach target:** Message 50 creators across Days 1–3 → aim for **15–25 yeses** (30–50% acceptance rate for a free personalised 3-book gift with zero photo upload).
- **Short DM template (adapt to Polish or English):**
  > Hi [Name], I build Brave Buddies — personalised 32-page watercolour bedtime books for ages 3–8 based on a child's specific worry (the dark, bad dreams, starting nursery, new baby). No child photos are ever uploaded; everything is hand-painted style illustration. I'd love to send you a free 3-book code: one for your family and two you can gift to followers if you like how it turns out. No obligation to post. Want me to send a code?

### Channel 4: Parenting Facebook Groups + Prepaid Bundle Viral Loop
- **Parenting FB Groups (Polish & EU English):**
  - Join 15–20 active groups (e.g. Polish *Mamy 3-latków / 4-latków / 5-latków*, *Książki dla dzieci*, *Sen dziecka*, EU expat parent groups in Warsaw/Kraków/Berlin/Amsterdam).
  - **Value-first rule (never spam links):** Answer real parent questions about fear of the dark, nightmares, or nursery separation with 2 practical bedtime tips first, mention Mila's sample story where group rules allow, and offer a DM link or comment preview.
  - Run 2 approved "small-maker showcase" posts on groups that allow promo threads (typically Fridays/weekends), highlighting the **no-photo-upload** privacy angle and **39 zł / 64 zł / 89 zł** tiers.
- **Prepaid Bundle Viral Loop (0 PLN CAC):**
  - Every `pack3` (89 zł) and `pack5` (129 zł) checkout leaves the buyer with **2–4 unused prepaid codes**.
  - On the order confirmation page & email, add a one-click copy message parents can paste straight into a family or preschool WhatsApp group: *"I grabbed a 5-book pack of personalised Brave Buddies bedtime books and have a spare code — enter it here to make one for [Child's name] in 15 mins!"*
  - Every gift recipient experiences the full book-making flow, sees the 32-page PDF quality, and sees a soft prompt to grab a 2-pack or 3-pack for upcoming birthdays.

### Day-by-Day 14-Day Execution Calendar

| Days | Focus | Concrete Actions | Target Cumulative Orders / Copies |
|---|---|---|---|
| **Day 1–2** | Launch & Seed | Stage-2 approve Week 1 (`planWeek`), sample book live on `/api/sample`, publish 4 Etsy listings, send first 30 creator DMs, start 2x/day Reels + FB posts (after Anvesh "go"). | 15 orders / 32 copies |
| **Day 3–4** | Creator Wave 1 | Send remaining 20 creator DMs, issue `pack3` codes to first 10–15 confirmed creators, post value replies in 8 parenting FB groups. | 45 orders / 98 copies |
| **Day 5–6** | Bundle Push | First creator Reels/stories + follower code giveaways go live; Friday/Saturday group promo threads featuring 2-pack & 3-pack savings. | 85 orders / 185 copies |
| **Day 7** | Midpoint Audit | Review `social/learnings.json` + Stripe UTMs + check cumulative gross revenue vs. **10,813.50 PLN quarterly threshold** (see Section 5!). | 110 orders / 240 copies |
| **Day 8–9** | Week 2 Plan | Call `POST /api/admin/marketing/plan-week` for Days 8–14, double down on top 2 hooks, render & approve Week 2 Reels, creator Wave 2 (remaining 10 creators) posts. | 145 orders / 318 copies |
| **Day 10–11** | Gift Loop | Follow up with Week 1 bundle buyers (check code redemptions), share recipient feedback quotes (anonymised, no child names/photos), test small Etsy Ads (<=100 zł) ONLY if CVR >3% and Anvesh approves. | 185 orders / 406 copies |
| **Day 12–14** | Sprint Close | Weekend birthday-gift push (`pack3` 89 zł & `pack5` 129 zł), creator reminder stories before giveaway codes close, full P&L reconciliation in `/studio` Money tab + P&L sheet. | **228+ orders / 500+ copies** |

---

## 5. Poland Legal & Tax Warning (Check Before Crossing 10,813.50 PLN)

**Hard numbers:**
- **2026 Poland Unregistered Activity (*działalność nierejestrowana*) limit:** **`10,813.50 PLN` gross revenue per quarter** (calculated as 225% of Poland's 2026 minimum wage of 4,806 PLN/month).
- **This playbook's target:** **10,000+ PLN net profit** requires **~11,500–16,000 PLN gross revenue**, which **will exceed 10,813.50 PLN** roughly halfway through the 14-day sprint (~160 orders / ~350 copies).
- Under Polish law, once revenue crosses the quarterly threshold, unregistered activity becomes a formal business activity that must be registered within **7 days** (or operated through a compliant legal vehicle beforehand).

### Mandatory 5-Point Checklist for Anvesh Before Scaling Past 10,813.50 PLN

1. **Residence Permit Business Rights (*Karta Pobytu* / Immigration Status):**
   - Verify with an immigration lawyer or *Urząd Wojewódzki* rules whether Anvesh's current residence permit legally allows *działalność nierejestrowana* and/or registering a *JDG* (*jednoosobowa działalność gospodarcza*).
   - Not all Polish temporary residence permits grant the right to open a JDG (e.g., standard single work-and-residence permits often restrict JDG, whereas permanent residence, EU long-term resident, certain family permits, or specific statutory grounds allow it). **Never assume eligibility without checking the exact legal basis (*podstawa prawna*) on the permit.**
2. **60-Month Rule:**
   - Unregistered activity (*działalność nierejestrowana*) is only available to natural persons who have **not** carried out registered business activity in Poland during the preceding **60 months**.
3. **BNY Employer Contract & Outside Business Activity (OBA) Policy:**
   - Review the BNY employment contract for moonlighting, intellectual property, non-compete, and mandatory Outside Business Activity (OBA) pre-approval requirements.
   - Obtain written internal compliance/manager sign-off if required before running a public commercial store.
4. **JDG vs. Business Incubator (*Inkubator Przedsiębiorczości*):**
   - **If JDG is permitted:** Register before crossing 10,813.50 PLN; check eligibility for *Ulga na start* (6 months exempt from social ZUS, health contribution still payable) and *Preferencyjny ZUS*, and choose tax form (*ryczałt* vs. general scale) with a Polish accountant.
   - **If residence permit restricts JDG (or to test without immediate ZUS commitment):** Evaluate a licensed Polish business incubator (e.g., Twój Startup / AIP / similar), where sales are invoiced under the incubator's NIP/company for a flat monthly fee (~350–500 PLN/month), handling VAT, bookkeeping, and legal billing while keeping full compliance.
5. **EU VAT, Polish VAT Exemption & OSS (One Stop Shop):**
   - **Domestic Poland:** Confirm whether Brave Buddies qualifies for the Polish subjective VAT exemption (*zwolnienie podmiotowe z VAT*, up to 200,000 PLN/year) and whether any digital-service / advisory exceptions apply.
   - **Cross-border EU B2C sales:** Digitally delivered PDFs sold to EU consumers outside Poland fall under EU B2C telecommunications/broadcasting/electronic (TBE) rules. Below **€10,000/year** in combined cross-border EU B2C sales, Polish VAT rules can apply; above **€10,000/year**, **VAT OSS** registration (charging each buyer's destination-country VAT rate) is mandatory.
   - **Etsy marketplace note:** For Etsy digital sales to EU/UK buyers, confirm which VAT Etsy collects and remits as a deemed supplier vs. what must still be reported in Poland.
   - **Tax rate check:** Ask a Polish tax advisor whether personalised downloadable PDF storybooks without an ISBN are taxed at **23% VAT** (standard digital service) or eligible for **5% VAT** (e-books with ISBN / CN 4901 equivalent) once VAT-registered.

### Practical Operational Guardrail
- Set a **revenue alert in `/studio` Money tab at 8,500 PLN quarterly gross** (~125 orders).
- If legal/tax structure (JDG or incubator + VAT/OSS setup) is not finalized by 8,500 PLN, **pause the engine (`config/engine.json` → `paused: true`) and pause `POSTING_ENABLED`** until cleared. Profitable growth is only worth having if it is 100% compliant.
