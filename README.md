# BookMyShow / Prasads Ticket Availability Watcher

An automated, lightweight watcher that polls BookMyShow's backend API to detect new showtimes and seat unblocks (releases) for Prasads Multiplex (specifically tailored for high-demand screenings like Screen 4 HDR by Barco).

## Features

- **No Browser Required for Polling:** Utilizes internal, lightweight JSON endpoints from BookMyShow's partner API, bypassing Cloudflare's bot protection completely.
- **Dynamic Event Matching:** Automatically searches the active event listings to resolve search terms (e.g., `"Spider-Man: Brand New Day"`) into internal EventCodes.
- **Dynamic Date Tracking:** If no dates are specified, the script automatically resolves and watches all active booking dates for the matched movies. If new dates are released, it alerts you immediately.
- **Showtime Detection:** Notifies you immediately if a new showtime (e.g., morning/evening shows) is added.
- **Seat Release Detection:** Monitors available seats for each screening. If the available seat count increases (indicating BookMyShow unblocked seats), it triggers an alert.
- **Rich Alerts & Desktop Integration:**
  - Standard Windows toast notifications.
  - Custom audible beeps to ensure you hear the alert.
  - Automatically opens the exact seat layout page in your default browser.
- **Optional Telegram Integration:** Send instant push alerts directly to your phone via Telegram Bot.
- **Hot-Reload Config:** The script re-reads `config.json` on every loop, allowing you to change preferences without restarting the process.
- **Smart Jittering:** Polling intervals are slightly randomized (+/- 15%) to avoid uniform request patterns that trigger rate limiters.

## Installation

Ensure you have [Node.js](https://nodejs.org/) installed (version 18 or above, which supports native `fetch`).

1. Navigate to the project directory:
   ```powershell
   cd E:\WorkSpace\movie-ticket-watcher
   ```
2. No NPM dependencies are required! The script runs purely on native Node.js and Windows PowerShell API.

## Configuration (`config.json`)

Configure your settings in the `config.json` file. 

Example configuration:
```json
{
  "movie": "Spider-Man: Brand New Day",
  "screen": "SCREEN 4",
  "dates": ["20260730"],
  "pollingIntervalSeconds": 15,
  "telegram": {
    "enabled": false,
    "botToken": "YOUR_TELEGRAM_BOT_TOKEN",
    "chatId": "YOUR_TELEGRAM_CHAT_ID"
  },
  "cinemaCode": "PRSD",
  "subregionCode": "HYD",
  "venueCode": "PRHN"
}
```

### Config Options

- `movie`: Substring of the movie name to search for (case-insensitive).
- `screen`: Screen preference (e.g., `SCREEN 4`, `SCREEN 2`, etc.). Matches case-insensitively as a substring.
- `dates`: List of date codes (`YYYYMMDD` format). If left empty `[]`, it will query **all available dates** dynamically and notify you if a new date is opened.
- `pollingIntervalSeconds`: Time to wait between calls (default is 15-20 seconds).
- `telegram`:
  - `enabled`: Set to `true` to enable Telegram alerts.
  - `botToken`: Your Telegram Bot API token.
  - `chatId`: Your Telegram Chat ID.
- `cinemaCode` / `subregionCode` / `venueCode`: Configured for Prasads Multiplex, Hyderabad (`PRSD`, `HYD`, `PRHN` respectively).

## Running the Watcher

Run the following command in your terminal:
```powershell
npm start
```

## Logs

All actions are logged with timestamps in the console and written to `watcher.log` in the project directory.

Example output:
```text
[2026-07-05T12:00:00.000Z] [INFO] Starting Real-Time Movie Ticket Watcher...
[2026-07-05T12:00:01.000Z] [INFO] Updating event and date indices from source API...
[2026-07-05T12:00:01.500Z] [INFO] Resolved 1 matching event title(s) for "Spider-Man: Brand New Day":
[2026-07-05T12:00:01.500Z] [INFO]   - [ET00505091] Spider-Man: Brand New Day (HDR By Barco) - English
[2026-07-05T12:00:02.000Z] [INFO] Monitoring user-configured date(s): 20260730
[2026-07-05T12:00:02.100Z] [INFO] Polling seat availability for 1 movie(s) across 1 date(s)...
[2026-07-05T12:00:02.500Z] [INFO] === Watcher Initialization Summary ===
[2026-07-05T12:00:02.500Z] [INFO] Watching: Spider-Man: Brand New Day (HDR By Barco) - English | 20260730 | 08:00AM | SCREEN 4 | Seats Available: 20
[2026-07-05T12:00:02.500Z] [INFO] =======================================
[2026-07-05T12:00:02.500Z] [INFO] Polling cycle complete. Next cycle in 16 seconds.
...
[2026-07-05T12:00:18.500Z] [ALERT] === ALERT === Seats Released / Unblocked!: Spider-Man: Brand New Day (HDR By Barco) - English at 08:00AM (SCREEN 4) has unblocked 52 new seats. Available now: 72 (was: 20).
```
