# Vantix Backdoor Scanner

**English** · [Español](README.es.md)

A free, open-source scanner for FiveM servers that looks for backdoors and other security problems in the scripts you have installed. It tells you, in plain words, what is risky, where it is and how to fix it. You do not need to know how to program to use it.

It works on any server: ESX, QBCore, Qbox, vRP, your own framework or none at all. It has no dependencies and does not need a database.

[![Watch the video](docs/video.jpg)](https://www.youtube.com/watch?v=PzfwjC6_yMg)

[Watch the video on YouTube](https://www.youtube.com/watch?v=PzfwjC6_yMg)

![The report: overall score, what changed since the last scan and every warning](docs/report.png)

| | |
|:-:|:-:|
| ![A warning: what is wrong, how to fix it and the line of code](docs/report-detail.png) | ![The console](docs/console.png) |
| ![The in-game panel](docs/panel.png) | ![A resource in the panel, with a warning that was ignored on purpose](docs/panel-detail.png) |

## What it looks for

- **Backdoors**: code downloaded from the internet and run, code built on the fly, hidden or encoded text, system commands, scripts that write into other resources, files pretending to be something else, data sent to addresses nobody knows.
- **Unprotected server events**: events any player can fire to get money, items or permissions, commands without a permission check, database queries built by joining text.
- **Exposed data**: webhooks, tokens, passwords and keys in files that every player downloads, and sensitive settings that scripts read.
- **Server configuration**: dangerous permissions in `server.cfg`, resources it starts that do not exist, duplicate resources.
- **Performance**: loops that never wait or that run on every frame without needing to. These are estimates made by reading the code, not measurements.
- **Maintenance**: old manifests, deprecated functions, missing dependencies.

Every warning has a severity (critical, high, medium, low) and, separately, how sure the scanner is (certain, likely, needs review). It also has the file, the line, the piece of code, an explanation and the fix.

Resources protected with Asset Escrow are shown as **Cannot be analyzed**. Their code is encrypted, so nobody can check it: they are left out of the score and never counted as safe.

A resource without warnings says **No known problems found**. That is all a tool like this can honestly say.

## Installation

There are two ways to use it. Both take under two minutes, and you can use both.

### From the console

This is the complete scan: it also checks `server.cfg` and it can run with the server stopped. You need [Node.js](https://nodejs.org) 16 or newer on the machine.

1. Download the [latest release](https://github.com/krrr002/vantix-backdoor-scanner/releases/latest) and extract it anywhere. It does not have to be inside your server.
2. Open a terminal in that folder and give it your server's `resources` folder:

   ```
   node scan.js C:\server\resources --html report.html
   ```

3. Read the summary in the terminal and open `report.html` in your browser.

There is nothing to install: no `npm install`, no build step.

### Inside the server

This adds the `/vscan` command and a panel in the game. FXServer runs it by itself, so Node.js is not needed here.

1. Download the [latest release](https://github.com/krrr002/vantix-backdoor-scanner/releases/latest), extract the folder into `resources` and call it `vantix-backdoor-scanner`.
2. Add these lines to `server.cfg`:

   ```
   ensure vantix-backdoor-scanner
   add_ace group.admin vantix.scanner allow
   add_ace group.admin vantix.scanner.manage allow
   ```

   The first permission lets your admins open the panel and scan. The second one lets them ignore warnings; leave it out if only you should do that. Without these lines nobody can use the command, whatever their rank in your framework is.
3. Restart the server.

Then:

- `/vscan` in the game opens the panel. `/vscan name` scans a single resource.
- `vscan` in the server console scans everything, prints the summary and saves an HTML report in `vantix-backdoor-scanner/reports/`.

Scanning inside a running server is done in small steps so players do not notice it, and the report says how long the longest pause was.

What the scan inside the server does not cover: FXServer does not let a resource read `server.cfg`, so the configuration checks only run from the console. Quarantine is also console only.

## Reading the results

| Severity | What it means |
|---|---|
| Critical | Somebody can take over the server or its data. Look at it today. |
| High | A real hole or a leaked secret. |
| Medium | Risky or worth knowing about, depending on the rest of the script. |
| Low | Maintenance and small things. |

| Confidence | What it means |
|---|---|
| Certain | The scanner sees the whole problem. |
| Likely | Very probably a problem; a small part could not be confirmed. |
| Needs review | It looks like a problem, but legitimate scripts do this too. Somebody has to look. |

Secrets are always masked in the console, the reports, the panel and Discord: `https://discord.com/api/webhooks/1182…/kP3x…Qm7a`. The code is shown as text, never run and never rendered.

### How the score is calculated

Each resource starts at 100 and loses points for every warning.

| Severity | Points |
|---|---|
| Critical | 40 |
| High | 20 |
| Medium | 8 |
| Low | 2 |

| Confidence | Multiplier |
|---|---|
| Certain | ×1 |
| Likely | ×0.7 |
| Needs review | ×0.35 |

Three more rules:

1. Critical and high warnings are added up on one side, medium and low on the other.
2. In each of those two groups, ordered from most to fewest points, the first three count in full, the fourth counts half, the fifth a third, the sixth a quarter and so on. Fifty copies of the same mistake do not weigh fifty times more.
3. Medium and low points are divided by the size of the resource: lines of code ÷ 1000, never less than 1 and never more than 5. A big resource is not marked down just for being big. Critical and high points are never divided.

The score is 100 minus both totals, rounded, and never below 0.

**An example.** A resource with 2,500 lines of code and seven warnings:

| Warning | Points |
|---|---|
| Critical, certain | 40 × 1 = 40 |
| High, likely | 20 × 0.7 = 14 |
| High, likely | 20 × 0.7 = 14 |
| High, needs review | 20 × 0.35 = 7 |
| Medium, likely | 8 × 0.7 = 5.6 |
| Medium, needs review | 8 × 0.35 = 2.8 |
| Low, certain | 2 × 1 = 2 |

- Critical and high: 40 + 14 + 14 in full, and the fourth one at half, 7 ÷ 2 = 3.5. Total 71.5.
- Medium and low: 5.6 + 2.8 + 2 = 10.4. The resource has 2,500 lines, so it is divided by 2.5: 4.16.
- Score: 100 − 71.5 − 4.16 = 24.34, which is shown as **24**.

The **overall score** is the plain average of every resource that could be analyzed. One bad resource cannot sink it alone: three resources at 100 and one at 57 give 89. So always look at the lowest score and at the critical warnings too, not just at the big number.

Next to the score and the date, every report shows the scanner version and the version of the rule catalog, so two reports can be compared knowing whether they used the same rules.

## Changes between scans

The scanner remembers the last full scan of each server and the next one starts by telling you what is different: new and removed resources, files that changed, new warnings, warnings that are gone and how each score moved. From the console it also watches txAdmin's administrator list and tells you when somebody was added or changed.

What it keeps is names, file hashes and scores, in its own `data/` folder. No code and no secrets. The console and the server each keep their own memory. `--no-history` skips all of this for one scan.

If the rule catalog changed between two scans, warnings are not compared one by one, because "new" would mean nothing.

## Ignoring a warning

When you have looked at a warning and decided it is fine, you can ignore it, always with a reason. In the panel, use **Ignore** next to the warning. From the console, use the code shown next to each warning:

```
node scan.js C:\server\resources --suppress 669a3ef70135 --reason "Our own updater, reviewed"
```

- An ignored warning does not count for the score, but it never disappears: every report lists it with the reason, who ignored it and when.
- It stays ignored if lines are added above it. It comes back by itself if the code it points at changes, or if the same rule finds something else in that file.
- `--suppressed` lists them and `--unsuppress <id>` shows one again.

## Quarantine

Quarantine moves a resource out of the server so it cannot start. It deletes nothing.

```
node scan.js C:\server\resources --quarantine updater
```

It shows where the resource will go and asks you to type its name to confirm. If the server is running and the resource is started, it refuses and tells you to stop it first. Afterwards it lists the lines in your configuration that still try to start it; you delete them yourself, because the scanner never edits your files.

`--quarantined` lists what is there, and `--restore updater` brings a resource back, checking first that nobody touched the files. The quarantined copy stays as a backup.

By default the folder is `vantix-quarantine`, next to `resources`.

## Discord summary

Off by default. To get a short summary in a Discord channel after each scan, copy `config.example.json` to `config.json` and set:

```json
"webhook": { "enabled": true, "url": "https://discord.com/api/webhooks/..." }
```

The message has the score, the number of warnings by severity, the names of the resources that need attention and what changed. It never includes code or secrets. Only Discord webhook addresses are accepted. This is the only thing the scanner ever sends to the internet.

## Console options

| Option | What it does |
|---|---|
| `--only <name>` | Scan a single resource |
| `--ignore <names>` | Skip these resources (comma separated, `*` allowed) |
| `--lang <code>` | Language |
| `--html <file>` | Save the report as an HTML page |
| `--json <file>` | Save the result as JSON |
| `--fail-on <level>` | Exit with code 1 when there is a warning of this severity or higher: `critical`, `high`, `medium`, `low` or `none`. Default: `high` |
| `--quiet` | Print only the summary |
| `--config <file>` | Configuration file. Default: `config.json` next to `scan.js` |
| `--no-history` | Do not compare with the last scan and do not remember this one |
| `--suppress <id>` `--reason <text>` | Ignore a warning |
| `--unsuppress <id>` | Show an ignored warning again |
| `--suppressed` | List the ignored warnings |
| `--quarantine <names>` | Move resources out of the server |
| `--restore <name>` | Bring a resource back from quarantine |
| `--quarantined` | List what is in quarantine |
| `--no-redact` | Show secrets in full. For debugging only: do not share a report made this way |
| `--help` | Show the help |

Exit codes: `0` nothing at or above the threshold, `1` warnings at or above it, `2` the scan could not run. That makes it easy to run before every deploy.

## Configuration

Everything works without a configuration file. To change something, copy `config.example.json` to `config.json`. The console and the server both read it.

| Key | What it is |
|---|---|
| `lang` | Language of the console and the reports |
| `failOn` | Same as `--fail-on` |
| `ignore` | Resources to skip, for example `["test_*", "my-map"]` |
| `scanSelf` | Scan the scanner too. Default `false` |
| `scanSystem` | Inside the server, also scan the resources that come with FXServer. Default `false` |
| `serverCfg` | Path to `server.cfg` when it is not next to `resources` |
| `txData` | Path to txAdmin's data folder when it is not found by itself |
| `knownHosts` | Domains your scripts normally talk to, so sending data there is not reported |
| `history` | `false` to never remember scans |
| `dataDir` | Where the memory and the ignored warnings are kept. Default: `data/` in the scanner's folder |
| `quarantineDir` | Where quarantined resources go |
| `endpoint` | Address of your server, for example `127.0.0.1:30120`, when quarantine cannot work it out from `server.cfg` |
| `webhook` | The Discord summary |
| `limits` | The limits below |

## Languages

Português, English, العربية, ไทย, Français, Deutsch, Türkçe, Română, Español and Polski. Use `--lang` or `lang` in the console. Inside the server each admin picks a language in the panel, and the default comes from `set vantix_scanner_lang "es"` in `server.cfg`, then `lang` in `config.json`, then the server's own locale.

English and Spanish are the reference texts. Corrections to any translation are welcome.

## What the scanner itself does

A tool that reads your whole server has to be careful with it.

- It never runs the code it analyzes. It only reads it as text.
- It sends nothing to the internet, except the Discord summary if you turn it on.
- It never deletes or changes your scripts. Quarantine only moves a folder, and only when you type its name.
- Inside the server, permission is checked on the server for every request. The panel only shows what the server sends it.
- Code and names are shown as text, never as HTML.
- It does not follow links that point outside the folder it was given.
- Reports mask secrets, so you can share one to ask for help.

## Limits

Read this before you trust the result.

- **It is not an antivirus and it does not prove a resource is safe.** It finds known patterns. A backdoor written to avoid them, or hidden somewhere the scanner cannot read, will not be found.
- **It cannot read encrypted or compiled code.** Asset Escrow resources and compiled Lua are reported as not analyzable.
- **It reads Lua and JavaScript**, plus manifests and `server.cfg`. C# resources are compiled, so they are reported as code that cannot be read.
- **It reads code without running it.** It does not follow values across files, so some warnings need a person to decide, which is what "Needs review" means. Heavily obfuscated code is reported as suspicious, not understood.
- **Protected events are judged by what the handler shows.** If the check lives in another file or in the framework, the scanner may ask you to review an event that is fine.
- **Performance warnings are estimates.** Use the server's own profiler to measure.
- **It does not look at your database, your players or the network.** Only at files.
- **Size limits**, so one huge file cannot hang the scan: 2 MB per file, 8 folder levels inside a resource, 150 ms of analysis per file, 100 warnings per resource, and 20,000 files and 10 minutes per scan. Whatever is left out is listed in the report, never skipped in silence. All of them can be changed under `limits` in the configuration.
- **A good score is not a certificate.** It means none of the known problems was found in what could be read.

## Adding rules

Rules live in `rules/`, one file each, and are plain data. Most of them need no engine changes.

```js
module.exports = {
  id: 'process-exit',
  category: 'backdoor',
  severity: 'medium',
  confidence: 'review',
  sides: ['server'],
  patterns: {
    lua: [/\bos\s*\.\s*exit\s*\(/g],
    js: [/\bprocess\s*\.\s*exit\s*\(/g],
  },
  escalate: [
    { if: { inHandler: true }, severity: 'high', confidence: 'likely' },
  ],
  title: {
    en: 'Can shut the server down',
    es: 'Puede apagar el servidor',
  },
  what: {
    en: 'This script can close the whole server process.',
    es: 'Este script puede cerrar el proceso entero del servidor.',
  },
  fix: {
    en: 'Check when it happens. If a player can trigger it, remove it.',
    es: 'Mira cuándo ocurre. Si lo puede provocar un jugador, quítalo.',
  },
};
```

- `category` is `backdoor`, `events`, `secrets`, `performance` or `maintenance`.
- `sides` says where the rule applies: `server`, `client`, `shared` or `unknown` (a file the manifest does not load).
- `patterns` are searched with comments and the contents of strings blanked out, so a rule does not go off on a comment. Write a pattern as `{ re: /.../g, view: 'code' }` when it has to see inside strings.
- `escalate` changes the severity or the confidence when a condition holds. The first step that matches wins. Conditions can look at the side, the path, the same line (`lineHas`), the whole file (`fileHas`), whether the code is inside an event handler (`inHandler`), whether players download the file (`clientVisible`), or whether another rule saw something nearby (`signal`). Combine them with `all`, `any` and `not`.
- Rules that need more than a pattern use a `detector` from `engine/detectors.js` instead of `patterns`.

Then:

1. Add the file to the list in `rules/index.js` and raise the catalog `version`.
2. Add the texts for the other languages under `rules` in each `locales/<language>.js`.
3. Add two examples: `tests/fixtures/<id>/hit/resources/...` with a harmless copy of the problem, which the rule must report, and `tests/fixtures/<id>/pass/resources/...` with legitimate code that looks similar, which it must leave alone. Examples may only use addresses that do not exist, such as `example.invalid`.
4. Run `node tests/run.js --update` once to record the expected results, look at what changed in `tests/snapshot.json`, and from then on `node tests/run.js`.

The tests fail if a rule has no examples, if a language is missing a text, or if any score changes without the snapshot being updated.

A rule is only useful if people can act on it: say what is wrong and what to do in words a server owner understands, and prefer "needs review" to a false alarm marked as certain.

## Tests

```
node tests/run.js
```

The tests come with the repository, not with the release download. No dependencies here either. To see the panel in a browser without the game:

```
node tests/panel/serve.js C:\server\resources
```

## Reporting problems

For a false alarm or something that was not detected, open an issue: say which rule and, if you can, the few lines of code involved. For security problems in the scanner itself, see [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE).
