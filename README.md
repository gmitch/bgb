# Board Game Buddies

A home page for Mitch, Judy, Callie, Debbie, Kendra and Joe: score games, plan game nights, and keep the records.

**Address once published:** https://gmitch.github.io/bgb/

## What it does

- **Play:** score Swoop (lowest total wins) or any other game round by round, or open the Flip 7 scorer. Finished games go to the records. Games scored somewhere else can be logged with their final totals.
- **Game night:** pick a date, time, host and games, then copy the invite text for the group chat, add it to Google Calendar, or download a calendar file. Everyone taps their name on the home page to say in, maybe or out.
- **Records:** wins and win rate for each buddy, record winning score and biggest win for each game, and every game played.

No email addresses or phone numbers are stored. Invites go out from your own group chat or calendar.

## How it works

Like the Flip 7 scorer: static files on GitHub Pages, with a Google Apps Script web app that saves to a Google Sheet.

Until `apiUrl` in `config.js` is set, the site runs in preview mode and saves only in the browser it's open in.

## Connecting the shared Google Sheet

1. Make a new Google Sheet (for example "Board Game Buddies Records").
2. In the sheet, open **Extensions → Apps Script**, paste in `appscript/Code.gs`, and save.
3. Optional: add a **Settings** tab and type a word the group shares in cell **B1**. The site then asks for it once per device before it shows or saves anything. Leave B1 empty to turn it off.
4. **Deploy → New deployment → Web app**, execute as **Me**, access **Anyone**. Copy the web app address (it ends in `/exec`).
5. Put that address in `apiUrl` in `config.js` and push.

The sheet gets a **Games** tab (one row per player per game, like the Swoop History tab) and a **Nights** tab.

## Script updates deploy themselves

A push to `main` that changes anything in `appscript/` runs the **Deploy Apps Script** workflow. It uses clasp to push the code to the sheet's script and update the existing web app deployment, so the `/exec` address never changes. It can also be run by hand from the Actions tab.

One-time setup:

1. On your computer, run `npm install -g @google/clasp`, then `clasp login`. This makes a sign-in file at `~/.clasprc.json`.
2. In the repo on GitHub, open **Settings → Secrets and variables → Actions → New repository secret**. Name it `CLASPRC_JSON` and paste the whole contents of `~/.clasprc.json`.
3. Make sure the Apps Script API is on at https://script.google.com/home/usersettings.
4. `.clasp.json` holds the script ID (Apps Script → Project Settings → Script ID). The deployment ID is in the workflow file.

The secret is a sign-in to your Google account for Apps Script and Drive. Keep it only as a repo secret, never in a file in the repo. To cut it off, remove the secret and sign clasp out with `clasp logout`, or remove clasp's access at https://myaccount.google.com/permissions.

## Changing the group or games

Edit `buddies` and `games` in `config.js`. The first six buddies get a meeple colour each.
