# Kharcha Tracker: AD/BS, Nepali localization, and expanded tracker features

## Summary
- Upgrade `Kharcha_Tracker.html` to a self-contained, responsive Kharcha Pro interface.
- Add English/Nepali language and Gregorian AD/Bikram Sambat (BS) toggles.
- Support BS calendar dates from 2000 through 2199. The 2000–2083 range is attested, 2084–2099 is based on projections, and 2100–2199 is an indicative extrapolation rather than an officially ratified calendar.
- Keep transaction dates in AD ISO storage and synchronize/format them in BS for entry, period navigation, summaries, and transaction lists.
- Include transaction types for expenses, income, loans given/taken; category and account management; budgets; reports; shopping; wishlist; JSON/CSV export and restore; and optional passcode protection.
- On first launch, migrate existing `kharcha` IndexedDB transactions, shopping items, wishlist, and budget into the new local store without modifying or deleting the original IndexedDB records.

## Validation
- Calendar dataset checked against `bs_calendar_2000_2199.json`: 200 consecutive BS years, 2000–2199.
- AD alignment checked using the repository dataset: 1 Baisakh 2000 BS = 1943-04-14 AD; Poush 1, 2083 BS = 2026-12-16 AD; Poush 30, 2083 BS = 2027-01-14 AD.
- `git diff --check`

## Notes
The page is delivered as one self-contained HTML file suitable for the repository's GitHub Pages deployment. Dates from 2100–2199 are indicative projections and may change; they are not official calendar dates.
