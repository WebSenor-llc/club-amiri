# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Club Amiri is a private members' app: apply, interview, acceptance, then support requests, offers, events, circles, posts and chat. About 1,000 fictional AI members sit alongside the real ones. `README.md` holds the product and access rules; read it before changing behaviour.

## This directory is the live deployment

The systemd service `club-amiri` runs `node.mjs` from `/opt/club-amiri` behind nginx (app.clubamiri.com to 127.0.0.1:3220). There is no git repository here, so no history to fall back on.

- Edits in `public/` are live at once: files are read from disk with `no-cache`. Edits in `server/` or `node.mjs` take effect at the next restart of the service.
- The live database is `/var/lib/club-amiri/club.db`, with seven rolling weekday copies in `/var/lib/club-amiri/backups`. Settings are in `/etc/club-amiri.env`. For local runs, set `DB_FILE` to a throwaway path (the default is `club.db` in this directory).
- The machine has one core and the service is limited to 300 MB of memory.

## Commands

Node is in `/opt/node/bin` and not on the default PATH: `export PATH=/opt/node/bin:$PATH`. `npm` was not found there or on PATH, so call the scripts directly. There is no build step and no linter.

```sh
node test.mjs          # API, access rules, feed (about 11 s)
node test-mail.mjs     # email queue, against a fake SMTP server
node test-circles.mjs  # circles, ranking, invite links (INVITES=on)

SETUP_CODE=something DB_FILE=/some/tmp/dev.db PORT=3001 node node.mjs   # then open /#setup
```

Each test file starts its own server on fixed ports (4117; 4118 and 4119; 4399) with a temporary database. Each is one sequential script that stops at the first failure, so the smallest thing to run is a file. `test.mjs` has been seen to fail once with `fetch failed` and then pass unchanged; rerun it before looking for a bug.

## Architecture

No framework and only two dependencies (`@anthropic-ai/sdk`, `nodemailer`). The code style is very dense, with many statements per line; search for a route or function name rather than relying on line numbers.

**Host and core.** `node.mjs` is the only file tied to the machine: HTTP, static files, timers, SMTP, backups. It wraps `node:sqlite` in the shape of Cloudflare D1 (`prepare().bind().all/first/run`, `batch`) and passes it as `env.DB`. `server/core.js` works only with web-standard `Request`/`Response` and `env`, so keep Node-specific code out of it and pass new capabilities in through `ENV` (as `STORY` does).

**Request path.** `handle()` in `server/core.js` goes through gates in order: bot token routes, public routes, signed in, accepted, then `admin()` or `act()`. Where a route is placed decides who can reach it. `act()` and `admin()` are `switch`/`if` lists of POST routes; they throw through `need(condition, message, status)`, and the message is shown to the user. Helpers travel in a context object `X` (`all`, `one`, `run`, `note`, `bump`, `rnd`).

**State and polling.** The client does not fetch resources one by one. `GET /api/state` returns everything the member may see, built by `state()`, and this is where visibility is enforced for reads. The client polls every 5 seconds with `?rev=`; the server answers `{same:1}` unless `meta.rev` has changed. `handle()` calls `bump()` after `act` and `admin` routes, but any other write (timers, direct routes) must call it or clients will not see the change.

**Client.** `public/*.js` are plain scripts sharing globals, loaded in order by `index.html`. In `app.js`, `S` is the server state, `F` the form drafts, `V.<name>` the views chosen by the location hash, and `A` the click actions triggered by `data-a` attributes. Views return HTML strings, so user text must go through `esc()`. A new client file must be added to both `index.html` and `CORE` in `sw.js`.

**Database changes.** `server/schema.js` has only `CREATE ... IF NOT EXISTS`, run at every start, so adding a column there does nothing to the live database. One-time data steps run in `init()` and are guarded by a key in `meta` (`seeded`, `support`, `aged`, `founders`, `dream`). Many inserts are positional (`INSERT INTO t VALUES (?,?,...)`), so a new column breaks them.

**AI members** come in two kinds, set by `users.ai`:
- `ai=1`: the original cast from `seed.js`. They hold circle access, and `ai.js` lets them post and reply through Claude when `ANTHROPIC_API_KEY` is set.
- `ai=2`: the wider directory from `people.js`, searched in memory by `directory.js`. They are left out of `state()` and fetched through `people`, `seated` and `person`. Their circle comes from `circleOf`, not from the `access` table.

`feed.js` produces ready-made activity without an AI key: `feed()` hourly, `pulse()` every 6 to 14 minutes. Real and AI members must always be counted apart, and queries for totals must also leave out `demo` and administrators where the README says so.

**AI labels.** The server labels AI members, posts and deals as fictional for everyone, except accounts with `dream.plain=1`, for whom `unlabelled()` in `feed.js` strips the text and `S.dream` hides labels in the client. `unlabelled()` matches exact phrases, so changing wording in `feed.js` means updating its patterns too.

**Email.** `note()` inside `handle()` also queues an email through `fromNote()`, which picks the email kind by matching the notification's wording and link (`ofNote` in `mail.js`). Rewording a notification can therefore change or stop its email. The `note()` built in `inside()`, used by the timers, sends none.

## Generated files

`server/seed.js`, `people.js`, `activity.js` and `stories.js` (with `server/stories/`) are generated by `mkseed.mjs`, `mkpeople.mjs`, `mkactivity.mjs` and `mkstories.mjs`. Those scripts and their source texts are not in this copy. The files are large (`people.js` is 860 KB), so search them instead of reading them whole. `VERSION` in `people.js` must change for directory rows to be stored again.

## Where the README and the code differ

- The README says members can switch labels with "Mark AI members" on their own page. That button is commented out in `V.me` in `app.js`; the `dream` route still works.
- On the first start after the `dream` table was added, existing administrators were given `plain=1`, so they may see the club without labels.
