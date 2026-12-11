# Contributing

## Good first contributions
- A parser for a broker or statement format not yet supported
- Anonymised sample files (remove names, PAN, client IDs, account numbers)
- Tests for edge cases: bonuses, splits, buybacks, mergers, grandfathered shares
- CA review of tax rules in `docs/`

## Rules
1. **Never commit real personal data.** Samples must be fully anonymised.
2. All processing stays in the browser — no network calls with user data.
3. Every tax rule must cite its section/notification and the assessment year it applies to.
4. Parser changes need a sample file and a test.

## Workflow
Fork → branch → PR with a short description and test results.
