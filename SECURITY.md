# Security policy

Vantix Backdoor Scanner reads every script on a server, and people decide what to trust based on what it says. A fault in the scanner itself is therefore worth reporting carefully.

Puedes escribir el aviso en español.

## What to report in private

- A way to make the scanner run code from the resources it reads, instead of only reading it.
- A resource, file name or piece of code that gets shown as HTML in a report or in the panel instead of as text.
- A secret that appears unmasked in the console, a report, the panel or the Discord summary without `--no-redact`.
- A panel action or command that works without the `vantix.scanner` or `vantix.scanner.manage` permission it should need.
- A way to make the scanner read, write, move or delete something outside the folders it is meant to touch, including through links and through quarantine or restore.
- Anything the scanner sends over the network other than the Discord summary the user turned on.

## How to report it

Use GitHub's private reporting on this repository: **Security** tab > **Report a vulnerability**. Only the maintainers can see what you send there.

Please include:

- The scanner version and the rule catalog version. Both are printed in the summary and shown in every report.
- Whether it happens from the console, inside the server or both, and the FXServer artifact number or the Node.js version.
- What happens and what you expected to happen.
- The smallest resource that reproduces it. Make it harmless: use addresses that do not exist, such as `example.invalid`, and never attach real malware, real webhooks or real keys.

## What to expect

This is a free project maintained in spare time, so there is no guaranteed response time. Reports are read, the fix goes into the next version, and you are credited in the changelog unless you ask not to be. Please give a fix a reasonable chance to ship before talking about the problem in public.

## What is not a vulnerability

Open a normal issue for these:

- **False alarms.** Say which rule went off and paste the few lines involved.
- **Something the scanner did not detect.** No scanner finds everything, and the README lists the limits. A missed pattern is a request for a new rule, and a welcome one: describe the technique without publishing a working backdoor.
- A translation that is wrong or reads badly.
- Bugs in the report or the panel that do not let anyone do something they should not be able to do.

## Testing

Only scan servers you own or run, or resources you are allowed to read.

## Supported versions

Only the latest release gets fixes.
