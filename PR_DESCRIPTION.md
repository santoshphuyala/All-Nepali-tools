# Kharcha Tracker: AD/BS, Nepali localization, and expanded tracker features

## Summary
- Upgrade `Kharcha_Tracker.html` to a self-contained, responsive Kharcha Pro interface.
- Add English/Nepali language and Gregorian AD/Bikram Sambat BS toggles.
- Keep transaction dates in AD ISO storage and synchronize/format them in BS for entry, period navigation, summaries, and transaction lists.
- Include transaction types for expenses, income, loans given/taken; category and account management; budgets; reports; shopping; wishlist; JSON/CSV export and restore; and optional passcode protection.
- On first launch, migrate existing `kharcha` IndexedDB transactions, shopping items, wishlist, and budget into the new local store without modifying or deleting the original IndexedDB records.

## Validation
- `npx tsc --noEmit`
- `npm run build`
- BS date alignment checked against the reference tracker: Poush 1, 2083 BS = 2026-12-16 AD and Poush 30 = 2027-01-14 AD.

## Notes
The page is delivered as one self-contained HTML file suitable for the repository's GitHub Pages deployment.
