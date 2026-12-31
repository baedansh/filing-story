# Filing story

A one-page view of a company's filings for business owners, CAs and lawyers: what happened each year, how revenue and profit changed, and which records need checking.

The bundled company, Tarangini Packaging Private Limited, and all its figures are made up.

**Live site:** [https://file-story-4yay.vercel.app/](https://file-story-4yay.vercel.app/)

## Features

- Company overview and a short summary generated from the data
- Revenue line chart and profit/loss bar chart sharing the same years, with tap, hover and keyboard selection
- Year-by-year timeline, newest first
- Data checks that separate items needing verification from those handled automatically, with links to the source records
- Every original record, including duplicates and superseded filings
- Loading another JSON file (read in the browser, not uploaded) and restoring the original
- Layouts for mobile and desktop

## Tech stack

HTML, CSS and vanilla JavaScript (ES modules), hand-drawn SVG charts, and Node's built-in test runner. There are no packages to install and no build step. Geist fonts load from Google Fonts, with system fallbacks.

A framework or chart library was not needed for one page with limited interaction.

## Architecture

```
data/filings.json   original data, never modified
js/load.js          reads the JSON and rejects unusable input
js/analyse.js       deduplication, conversion, grouping and checks
js/format.js        money, date and percentage formatting
js/ui/              rendering, charts, story text and layout
scripts/            local server and command-line report
tests/              analysis and input tests
```

The flow is `load → analyse → render`. Business rules live in `analyse.js`; the UI works from its output.

## Run locally

Requires Node.js 18 or later.

```bash
node scripts/serve.js      # open http://localhost:3000
node --test                # run the tests
node scripts/report.js     # print the analysis in the terminal
```

Opening `index.html` directly will not work, because browsers block loading the modules and data from a `file://` page.

## Replace the dataset

To try a file temporarily, use **Load another JSON** (5 MB limit). To change the default:

1. Replace `data/filings.json`.
2. Change or remove `INTRO` in `js/ui/main.js`, which is written for the bundled company.
3. Update the "supplied data" test in `tests/analyse.test.js`. It checks the original dataset's counts and flags, so it will fail with different data.

The file needs a `company` name, an optional `note` and a `filings` list:

```json
{
  "company": "Example Private Limited",
  "filings": [
    {
      "id": "A1",
      "form": "Accounts",
      "filed": "2025-10-30",
      "financial_year": "2024-25",
      "unit": "lakhs",
      "revenue": 120.5,
      "profit": 8.2
    }
  ]
}
```

Units can be rupees, lakhs or crores. Dates can be `YYYY-MM-DD` or `DD/MM/YYYY`. Other fields follow the bundled file (`directors`, `name`, `shareholders`, `lender`, `amount_inr` and so on). A different schema needs code changes.

## Anomalies in the original data

The file has 19 records: 8 accounts used, 1 superseded, 1 duplicate, 3 annual returns and 6 events.

| Anomaly | Why it matters | How it is handled |
|---|---|---|
| **S1239** (2023-24) states revenue of 8.91 lakhs, about 72 times below the year before and 126 times below the year after | It would look like a collapse followed by a huge recovery | Shown as filed, marked for verification, with crores suggested as a possible unit. Growth figures to and from this year are omitted |
| **S1190** records a loan repayment (30 Jun 2019) before **S1102** registers a loan (20 Jan 2020) for the same lender and amount | The sequence may be wrong, or these may be different loans | Both dates are kept and the pair is marked for verification |
| **No 2020-21 accounts** | A gap could be mistaken for zero | Shown as missing, with no estimate. Director changes for that year still appear |
| **S1081** appears twice | Counting both would duplicate a year | Counted once; both remain in the original records |
| **S1081** dates use two formats | Dates could be misread or the copies treated as different | Both are read as 29 Oct 2019 |
| **S1171** revises **S1166** (2021-22): revenue 402.9 → 412.9 lakhs, profit 31.5 → 29.8 lakhs | Two different sets of figures exist | The revision is used; the earlier filing is kept as superseded |
| **Units** are rupees, lakhs and crores | Raw numbers cannot be compared | Converted using each filing's stated unit |

The first three need verification. The others are handled automatically.

## Technical decisions

- **Reported figures are not corrected.** Conversion uses only the stated unit. A suspected unit error is a warning, not a fix.
- **Unusual-scale rule:** revenue must be at least 20 times higher or lower than both reference years (the neighbouring years with positive revenue, or the two nearest for the first and last). A unit is suggested only if it brings the value within 5 times of both. A 100-times threshold would have missed S1239 on one side.
- **Conflicts are not guessed.** If records disagree and nothing settles which is right, no figure is shown.
- **Order does not matter.** Records are sorted consistently before analysis, and a test shuffles the input.
- **Gaps and zeroes differ.** Missing values stay empty; a genuine zero is plotted as zero.

## Assumptions

- Financial years run from April to March.
- Events without a stated financial year are placed by filing date, which may differ from when they happened.
- Slash dates are day/month/year.
- A filing is a revision only if its `note` starts with "Revised".
- Loan records with the same lender and amount are treated as a possible match, not proof of the same loan.

## Known limitations

- The scale check looks only at revenue, needs at least three years with positive revenue, and can miss consecutive wrong years. A genuine sharp change may also be flagged.
- A revision worded differently (for example, "This filing is revised") is not recognised.
- Missing annual returns are not checked. The bundled data has returns for only three years.
- The checks are not an audit, and figures are not verified against source documents.
- Long chart histories scroll sideways, including the value labels.
- Automated tests cover analysis and input, not the UI. Screen reader, contrast, Safari and Firefox testing has not been done formally.

## How AI was used

I used Claude to study the data, plan the architecture and page, write the code and tests, and check layouts in headless Chromium. I used ChatGPT to test the data logic independently.

That testing found edge cases the first version and its tests missed, including conflicting records appearing as events, unrelated loan records being matched, "Not revised" being read as a revision, and very large values becoming `Infinity`. Each was reproduced, fixed and covered by a regression test.

I set the direction on the main choices: keeping reported figures unchanged, avoiding assumptions not supported by the data, using vanilla JavaScript and defining the visual design. I also reviewed the site locally and asked for UI changes.

## AI Conversations

[Browse the original Claude and ChatGPT conversations](./ai-chats/) about the filing analysis, implementation and independent testing.
