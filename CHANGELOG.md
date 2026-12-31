# Changelog

What changed in each version, newest first. The scanner and the rule catalog are versioned separately: the scanner follows `major.minor.patch`, and the catalog carries the year, the month and a counter (`2026.12.1`). Every report shows both.

When the catalog version changes, warnings from an older scan are not compared one by one with the new ones.

## 0.1.0

Rule catalog 2026.12.1. First version.

### Scanning

- One engine with two ways to run it: from the console with `node scan.js <resources folder>`, and as a FiveM resource with the `/vscan` command and a panel in the game.
- Rules for backdoors, unprotected server events, exposed data, server configuration, performance and maintenance.
- Every warning has a severity and a separate confidence, the file, the line, the code, an explanation and the fix.
- A score from 0 to 100 for each resource and for the whole server, with the formula explained in the README.
- Resources protected with Asset Escrow, compiled code and anything that cannot be read are reported as not analyzable and left out of the score.
- Secrets are masked everywhere they are shown.
- Limits on file size, number of files, folder depth and time, and a note in the report for everything they leave out.

### Reports

- A summary in the console, with exit codes for scripts.
- An HTML report in a single file that works offline, with filters and search.
- A JSON report.
- Ten languages: Portuguese, English, Arabic, Thai, French, German, Turkish, Romanian, Spanish and Polish.

### Inside the server

- `/vscan` and the panel, for players with the `vantix.scanner` permission.
- The scan runs in small steps so the server does not stall.

### Between scans

- What changed since the last full scan: resources, files, warnings, scores and txAdmin administrators.
- Warnings can be ignored with a reason, from the console or from the panel with the `vantix.scanner.manage` permission. They come back if the code changes.
- Quarantine from the console: moves a resource out of the server after asking for its name, and brings it back.
- An optional summary for a Discord webhook, off by default.
