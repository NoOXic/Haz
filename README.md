# HAZ · Tri-Alliance Clash

Battle plan site for alliance HAZ (Server 745).

- `index.html`, `css/styles.css`, `js/*.js` — the site (GitHub Pages). Plan, map, roles, Bear Hunt, KvK, Prep and R4/R5 tools.
- `Code.gs` — the backend. Paste it into Extensions → Apps Script of the Google Sheet
  "HAZ Sign-up Site (data)" and deploy it as a Web app (Execute as: Me, Who has access: Anyone).
  Then paste the web-app URL into `API_URL` at the top of `js/data.js`.

Roles are calculated automatically from sign-ups: max 30 per slot including 2 Commanders
(picked by R4/R5), plus 10 substitutes. Routes follow the in-game map and our start sector (A, B or C).
