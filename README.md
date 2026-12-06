# Tidal Waves (LMA school paper)

Deploy on Render: New > Web Service > this repo.
- Build command: `npm install`
- Start command: `npm start`
- Environment variable: `ADMIN_PASSWORD` = the staff password you choose

Publishing: click "Write for us", paste a Google Docs link (sharing must be
"Anyone with the link can view"), enter the password.
The text is copied at publish time; to update a story, remove it and publish again.

Storage: articles live in `data/articles.json`. On Render's free plan that file
is wiped on redeploy/restart. To keep articles, add a Render Disk mounted at
`/var/data` and set env var `DATA_DIR=/var/data`.
