# Tidal Waves (LMA school paper)

Deploy on Render: New > Web Service > this repo.
- Build command: `npm install`
- Start command: `npm start`
- Environment variables:
  - `ADMIN_PASSWORD` = the staff password you choose
  - `MONGODB_URI` = your MongoDB Atlas connection string

How it works:
- Anyone: "Write for us" submits an article (Google Doc link or typed) for review. One waiting submission per device.
- Staff: "Are you staff?" (top right) > sign in with ADMIN_PASSWORD > approve/reject submissions or publish directly.

Storage: MongoDB Atlas (database `tidalwaves`: `articles` and `submissions`).
In Atlas > Network Access, allow `0.0.0.0/0` so Render can connect.
