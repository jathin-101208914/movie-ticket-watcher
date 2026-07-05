const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');

// File paths
const CONFIG_PATH = path.join(__dirname, 'config.json');
const LOG_PATH = path.join(__dirname, 'watcher.log');

// Global state
let config = {};
let previousState = {};
let activeDateCodes = [];
let resolvedMovies = [];
let iterationsCount = 0;
let startTime = Date.now();
let maxRuntimeMs = null;
let lastHeartbeatTime = Date.now();
let baselineSessionIds = new Set();

/**
 * Standard logger that outputs to console and appends to a log file.
 */
function log(message, level = 'INFO') {
  const timestamp = new Date().toISOString();
  const logLine = `[${timestamp}] [${level}] ${message}`;
  console.log(logLine);
  try {
    fs.appendFileSync(LOG_PATH, logLine + '\n', 'utf8');
  } catch (err) {
    console.error(`Failed to write to log file: ${err.message}`);
  }
}

/**
 * Formats a raw YYYYMMDD date code into a human-readable date (e.g. 30 Jul 2026).
 */
function formatDateCode(dateCode) {
  if (!dateCode || dateCode.length !== 8) return dateCode;
  const year = dateCode.substring(0, 4);
  const monthIdx = parseInt(dateCode.substring(4, 6), 10) - 1;
  const day = parseInt(dateCode.substring(6, 8), 10);
  
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const monthName = months[monthIdx] || '';
  
  return `${day} ${monthName} ${year}`;
}

/**
 * Loads and parses the configuration file dynamically.
 * Re-reads on every poll to reflect changes in real-time.
 */
function loadConfig() {
  try {
    if (!fs.existsSync(CONFIG_PATH)) {
      log(`Config file not found at ${CONFIG_PATH}. Creating default config...`, 'WARN');
      const defaultConfig = {
        movie: "Spider-Man: Brand New Day",
        screen: "SCREEN 4",
        dates: ["20260730"],
        pollingIntervalSeconds: 15,
        telegram: { enabled: false, botToken: "", chatId: "" },
        cinemaCode: "PRSD",
        subregionCode: "HYD",
        venueCode: "PRHN"
      };
      fs.writeFileSync(CONFIG_PATH, JSON.stringify(defaultConfig, null, 2), 'utf8');
      config = defaultConfig;
    } else {
      const data = fs.readFileSync(CONFIG_PATH, 'utf8');
      config = JSON.parse(data);
    }
  } catch (err) {
    log(`Failed to read/parse config: ${err.message}. Using last known configuration.`, 'WARN');
  }
}

/**
 * Sends a notification to Telegram if configured.
 */
async function sendTelegramNotification(text, type = 'alert') {
  const { enabled, botToken, chatId, alertChatId, heartbeatChatId, alertThreadId, heartbeatThreadId } = config.telegram || {};
  if (!enabled || !botToken) return;

  // Determine target chat ID and thread ID based on type
  let targetChat = chatId;
  let targetThread = null;

  if (type === 'alert') {
    targetChat = alertChatId || chatId;
    targetThread = alertThreadId || null;
  } else if (type === 'heartbeat') {
    targetChat = heartbeatChatId || chatId;
    targetThread = heartbeatThreadId || null;
  }

  if (!targetChat) return;

  const chatIds = Array.isArray(targetChat) ? targetChat : [targetChat];
  const url = `https://api.telegram.org/bot${botToken}/sendMessage`;

  for (const id of chatIds) {
    try {
      const payload = { chat_id: id, text };
      if (targetThread) {
        payload.message_thread_id = parseInt(targetThread, 10);
      }

      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (!res.ok) {
        log(`Telegram API error for chat ID ${id} (thread: ${targetThread || 'default'}): HTTP ${res.status}`, 'WARN');
      } else {
        log(`Telegram alert (${type}) sent successfully to ${id} (thread: ${targetThread || 'default'}).`, 'INFO');
      }
    } catch (err) {
      log(`Telegram notification failed for chat ID ${id}: ${err.message}`, 'WARN');
    }
  }
}

/**
 * Triggers native Windows notifications, plays loud beeps, opens the booking page,
 * and calls Telegram alert if configured.
 */
function triggerAlert(title, message, url) {
  log(`=== ALERT === ${title}: ${message}`, 'ALERT');

  // Trigger Windows Native Toast & Sound via PowerShell
  const tempPsFile = path.join(__dirname, 'temp_notify.ps1');
  const escapedTitle = title.replace(/'/g, "''").replace(/"/g, '`"');
  const escapedMessage = message.replace(/'/g, "''").replace(/"/g, '`"');
  const escapedUrl = url ? url.replace(/'/g, "''") : '';

  const psScript = `
[void][System.Reflection.Assembly]::LoadWithPartialName('System.Windows.Forms')
$objNotifyIcon = New-Object System.Windows.Forms.NotifyIcon
$objNotifyIcon.Icon = [System.Drawing.SystemIcons]::Information
$objNotifyIcon.BalloonTipIcon = 'Info'
$objNotifyIcon.BalloonTipTitle = "${escapedTitle}"
$objNotifyIcon.BalloonTipText = "${escapedMessage}"
$objNotifyIcon.Visible = $True
$objNotifyIcon.ShowBalloonTip(15000)

# Loud Audio Alert
[System.Media.SystemSounds]::Hand.Play()
[Console]::Beep(1000, 300)
Start-Sleep -m 100
[Console]::Beep(1000, 300)
Start-Sleep -m 100
[Console]::Beep(1200, 600)
Start-Sleep -m 100
[Console]::Beep(1200, 600)
Start-Sleep -m 100
[Console]::Beep(1400, 1000)

if ('${escapedUrl}') {
  Start-Process '${escapedUrl}'
}
`.trim();

  try {
    fs.writeFileSync(tempPsFile, psScript, 'utf8');
    exec(`powershell -ExecutionPolicy Bypass -File "${tempPsFile}"`, (err) => {
      if (err) {
        log(`PowerShell alert invocation failed: ${err.message}`, 'WARN');
      }
      // Delete temporary script after a short duration
      setTimeout(() => {
        try {
          if (fs.existsSync(tempPsFile)) {
            fs.unlinkSync(tempPsFile);
          }
        } catch (e) {}
      }, 8000);
    });
  } catch (err) {
    log(`Failed to write alert script: ${err.message}`, 'WARN');
  }

  // Telegram alert
  sendTelegramNotification(`🚨 ${title} 🚨\n\n${message}\n\nBook here: ${url || 'N/A'}`);

  // Twilio alert
  if (config.twilio && config.twilio.enabled) {
    sendTwilioAlert(message);
  }
}

/**
 * Sends SMS and/or triggers a Voice Call alert via Twilio REST API.
 */
async function sendTwilioAlert(message) {
  const { accountSid, authToken, fromNumber, toNumber, type } = config.twilio || {};
  if (!accountSid || !authToken || !fromNumber || !toNumber) {
    log('Twilio is enabled but configuration is incomplete. Missing credentials.', 'WARN');
    return;
  }

  const auth = Buffer.from(`${accountSid}:${authToken}`).toString('base64');
  const baseHeaders = {
    'Authorization': `Basic ${auth}`,
    'Content-Type': 'application/x-www-form-urlencoded'
  };

  const sendSms = async () => {
    const url = `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`;
    const body = new URLSearchParams({
      To: toNumber,
      From: fromNumber,
      Body: `Ticket Watcher Alert: ${message}`
    });
    try {
      const res = await fetch(url, { method: 'POST', headers: baseHeaders, body });
      if (!res.ok) {
        log(`Twilio SMS API error: HTTP ${res.status}`, 'WARN');
      } else {
        log('Twilio SMS sent successfully.', 'INFO');
      }
    } catch (err) {
      log(`Twilio SMS failed: ${err.message}`, 'WARN');
    }
  };

  const makeCall = async () => {
    const url = `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Calls.json`;
    const twiml = `
<Response>
  <Say voice="alice">Attention! Ticket availability has changed for Spider-Man Brand New Day at Prasads. Check your phone and book now.</Say>
  <Pause length="1"/>
  <Say voice="alice">I repeat. Ticket availability has changed for Spider-Man. Check your phone immediately.</Say>
</Response>
`.trim();
    const body = new URLSearchParams({
      To: toNumber,
      From: fromNumber,
      Twiml: twiml
    });
    try {
      const res = await fetch(url, { method: 'POST', headers: baseHeaders, body });
      if (!res.ok) {
        log(`Twilio Call API error: HTTP ${res.status}`, 'WARN');
      } else {
        log('Twilio Voice Call initiated successfully.', 'INFO');
      }
    } catch (err) {
      log(`Twilio Voice Call failed: ${err.message}`, 'WARN');
    }
  };

  log(`Triggering Twilio alerts (Mode: ${type})...`);
  if (type === 'sms' || type === 'both') {
    await sendSms();
  }
  if (type === 'call' || type === 'both') {
    await makeCall();
  }
}

/**
 * Searches the active event catalog on BookMyShow to find matching EventCodes.
 */
async function resolveMovies() {
  const url = `https://cinemas.bookmyshow.com/api/getDEData?cmd=IBVGETEVENTBYSUBREGION&cc=${config.cinemaCode}&sr=${config.subregionCode}&et=MT&f=json`;
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Referer': 'https://cinemas.bookmyshow.com/iframe?domain=www.prasadz.com'
      }
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const data = await res.json();
    const events = data?.BookMyShow?.arrEvents || [];
    
    const searchStr = config.movie.toLowerCase();
    const matched = events
      .filter(e => e.EventTitle.toLowerCase().includes(searchStr))
      .map(e => ({ code: e.EventCode, title: e.EventTitle }));

    if (matched.length === 0) {
      log(`No active movies match the title: "${config.movie}"`, 'WARN');
    } else {
      // Update global matching list
      resolvedMovies = matched;
      log(`Resolved ${resolvedMovies.length} matching event title(s) for "${config.movie}":`);
      resolvedMovies.forEach(m => log(`  - [${m.code}] ${m.title}`));
    }
  } catch (err) {
    log(`Error fetching active movie list: ${err.message}`, 'ERROR');
  }
}

/**
 * Fetches show dates for matched movies, or uses configured values.
 */
async function resolveDates() {
  if (config.dates && config.dates.length > 0) {
    activeDateCodes = config.dates;
    log(`Monitoring user-configured date(s): ${activeDateCodes.map(formatDateCode).join(', ')}`);
    return;
  }

  const datesSet = new Set();
  for (const movie of resolvedMovies) {
    const url = `https://cinemas.bookmyshow.com/api/getDEData?cmd=IBVGETSHOWDATESBYEVENT&cc=${config.cinemaCode}&sr=${config.subregionCode}&et=MT&ec=${movie.code}&f=json`;
    try {
      const res = await fetch(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          'Referer': 'https://cinemas.bookmyshow.com/iframe?domain=www.prasadz.com'
        }
      });
      if (!res.ok) continue;
      const data = await res.json();
      const showDates = data?.BookMyShow?.arrShowDates || [];
      showDates.forEach(d => {
        datesSet.add(d.ShowDateCode);
      });
    } catch (err) {
      log(`Error resolving dates for event ${movie.title}: ${err.message}`, 'WARN');
    }
  }

  const newDates = Array.from(datesSet).sort();
  if (iterationsCount > 0) {
    const newlyAdded = newDates.filter(d => !activeDateCodes.includes(d));
    if (newlyAdded.length > 0) {
      triggerAlert(
        "New Date Released!",
        `Prasads Multiplex has released tickets for new date(s): ${newlyAdded.map(formatDateCode).join(', ')}`,
        `https://prasadz.com/`
      );
    }
  }

  activeDateCodes = newDates;
  log(`Active monitoring date(s) (resolved dynamically): ${activeDateCodes.map(formatDateCode).join(', ')}`);
}

/**
 * Executes a single polling tick.
 */
async function poll() {
  iterationsCount++;
  loadConfig();

  // Refresh movie list and date indices every 40 polls (approx 10 minutes)
  // to dynamically monitor new releases/days.
  if (iterationsCount === 1 || iterationsCount % 40 === 0) {
    log('Updating event and date indices from source API...');
    await resolveMovies();
    await resolveDates();
  }

  if (resolvedMovies.length === 0) {
    log('No movies currently match configuration. Skipping poll cycle.', 'WARN');
    scheduleNextPoll();
    return;
  }

  if (activeDateCodes.length === 0) {
    log('No active show dates available. Skipping poll cycle.', 'WARN');
    scheduleNextPoll();
    return;
  }

  const currentState = {};
  log(`Polling seat availability for ${resolvedMovies.length} movie(s) across ${activeDateCodes.length} date(s)...`);

  for (const movie of resolvedMovies) {
    for (const dateCode of activeDateCodes) {
      const url = `https://cinemas.bookmyshow.com/api/getDEData?cmd=IBVGETSHOWTIMESBYEVENT&cc=${config.cinemaCode}&dc=${dateCode}&ec=${movie.code}&sr=${config.subregionCode}&et=MT&f=json`;
      
      try {
        const res = await fetch(url, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            'Referer': 'https://cinemas.bookmyshow.com/iframe?domain=www.prasadz.com'
          }
        });
        if (!res.ok) {
          log(`BMS API error for ${movie.title} on ${dateCode}: HTTP ${res.status}`, 'WARN');
          continue;
        }

        const data = await res.json();
        const showtimes = data?.BookMyShow?.arrShowTimes || [];

        for (const show of showtimes) {
          const screen = show.ScreenName || '';
          
          // Case-insensitive substring match for screen names
          if (!screen.toUpperCase().includes(config.screen.toUpperCase())) {
            continue;
          }

          const sessionId = show.SessionId;
          const showTime = show.ShowTimeDisplay;
          const seats = parseInt(show.SeatsAvailable, 10) || 0;
          const isSoldOut = show.SoldOut === '1';

          const stateKey = `${movie.code}_${dateCode}_${sessionId}`;
          currentState[stateKey] = {
            movieTitle: movie.title,
            movieCode: movie.code,
            dateCode,
            sessionId,
            showTime,
            screenName: screen,
            seatsAvailable: seats,
            isSoldOut
          };
        }
      } catch (err) {
        log(`Failed polling showtimes for ${movie.title} on ${dateCode}: ${err.message}`, 'ERROR');
      }
    }
  }

  const currentKeys = Object.keys(currentState);
  const previousKeys = Object.keys(previousState);

  // If first run, establish baseline show IDs to flag them as irrelevant (❌)
  if (iterationsCount === 1) {
    currentKeys.forEach(key => {
      baselineSessionIds.add(currentState[key].sessionId);
    });
  }

  // Construct status summary for Telegram alerts
  let statusSummary = '';
  currentKeys.forEach(key => {
    const item = currentState[key];
    const isBaseline = baselineSessionIds.has(item.sessionId);
    statusSummary += `• ${item.showTime} (${isBaseline ? '❌' : '✅ NEW'})\n`;
  });

  if (iterationsCount === 1) {
    // Initial run: establish baseline
    log('=== Watcher Initialization Summary ===');
    if (currentKeys.length === 0) {
      log(`No active showtimes matching screen "${config.screen}" are loaded yet.`);
    } else {
      currentKeys.forEach(key => {
        const item = currentState[key];
        log(`Watching: ${item.movieTitle} | Date: ${formatDateCode(item.dateCode)} | Time: ${item.showTime} | Screen: ${item.screenName} | Status: ${item.isSoldOut ? 'SOLD OUT' : 'OPEN'}`);
      });
    }
    log('=======================================');

    // Send startup verification message to Telegram
    const startupMsg = `🤖 Watcher Started Successfully!\n\n` +
      `Movie: ${config.movie}\n` +
      `Screen: ${config.screen}\n` +
      `Date(s): ${activeDateCodes.map(formatDateCode).join(', ')}\n\n` +
      `Current Showtimes Status:\n${statusSummary || 'None active yet.'}`;
    sendTelegramNotification(startupMsg, 'heartbeat');
  } else {
    // Audit current state against baseline
    for (const key of currentKeys) {
      const current = currentState[key];
      const previous = previousState[key];
      const layoutUrl = `https://in.bookmyshow.com/movies/hyderabad/seat-layout/${current.movieCode}/${config.venueCode}/${current.sessionId}/${current.dateCode}`;

      if (!previous) {
        // Entirely new showtime entry!
        const title = "New Showtime Released!";
        const message = `Showtime added: ${current.showTime} on ${current.screenName} for date ${formatDateCode(current.dateCode)}. Status: OPEN.`;
        triggerAlert(title, message, layoutUrl);
      } else {
        // Showtime existed previously. Assess state transitions.
        if (previous.isSoldOut && !current.isSoldOut) {
          // Tickets unblocked or bookings cancelled, making it available again
          const title = "Tickets Released / Unblocked!";
          const message = `Tickets have been unblocked! ${current.movieTitle} show at ${current.showTime} on ${current.screenName} (Date: ${formatDateCode(current.dateCode)}) is now OPEN.`;
          triggerAlert(title, message, layoutUrl);
        } else if (!previous.isSoldOut && current.isSoldOut) {
          // Show went from Open to Sold Out
          log(`Show sold out: ${current.movieTitle} at ${current.showTime} (${current.screenName}) for date ${formatDateCode(current.dateCode)}`);
        }
      }
    }

    // Identify expired showtimes
    for (const key of previousKeys) {
      if (!currentState[key]) {
        const prev = previousState[key];
        log(`Showtime completed or removed: ${prev.movieTitle} at ${prev.showTime} (${formatDateCode(prev.dateCode)})`);
      }
    }

    // Send heartbeat based on time interval (configured in config.json)
    const heartbeatIntervalMs = (config.telegram.heartbeatIntervalMinutes || 5) * 60 * 1000;
    if (Date.now() - lastHeartbeatTime >= heartbeatIntervalMs) {
      const elapsedMins = Math.round((Date.now() - startTime) / 60000);
      const heartbeatMsg = `💚 Heartbeat Report (Active for ${elapsedMins} minutes)\n\n` +
        `Current Showtimes Status:\n${statusSummary || 'None active yet.'}`;
      sendTelegramNotification(heartbeatMsg, 'heartbeat');
      lastHeartbeatTime = Date.now();
    }
  }

// Runtime limitations (useful for running inside GitHub Actions workflows)

// Parse CLI runtime arguments or environment variables
const runtimeArgIndex = process.argv.indexOf('--max-runtime');
if (runtimeArgIndex !== -1 && process.argv[runtimeArgIndex + 1]) {
  maxRuntimeMs = parseInt(process.argv[runtimeArgIndex + 1], 10) * 1000;
} else if (process.env.MAX_RUNTIME) {
  maxRuntimeMs = parseInt(process.env.MAX_RUNTIME, 10) * 1000;
}

if (maxRuntimeMs) {
  log(`Watcher will run with a strict runtime limit of ${maxRuntimeMs / 1000} seconds.`);
}

// Commit current state to memory
  previousState = currentState;
  await scheduleNextPoll();
}

/**
 * Handles scheduling with custom interval and random jitter to avoid patterns.
 */
async function scheduleNextPoll() {
  const intervalSec = config.pollingIntervalSeconds || 15;

  // If a max runtime is set, verify we won't exceed it on the next poll cycle
  if (maxRuntimeMs) {
    const elapsed = Date.now() - startTime;
    const nextCycleEstimated = elapsed + (intervalSec * 1.15) * 1000;
    if (nextCycleEstimated > maxRuntimeMs) {
      await gracefulExit('Nearing max runtime limit. Handing over to next scheduled execution cycle.', 0);
    }
  }

  // Apply a +/- 15% random jitter to polling times
  const jitterSec = (Math.random() * 0.3 - 0.15) * intervalSec;
  const sleepMs = Math.max(5000, Math.round((intervalSec + jitterSec) * 1000));
  
  log(`Polling cycle complete. Next cycle in ${Math.round(sleepMs / 1000)} seconds.`);
  setTimeout(poll, sleepMs);
}

// Start the watcher
log('Starting Real-Time Movie Ticket Watcher...');
poll();

// Start a lightweight HTTP server to prevent cloud services (like Glitch or Render) from sleeping
const http = require('http');
const PORT = process.env.PORT || 3000;

const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Ticket Watcher is active and monitoring!\n');
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    log(`Port ${PORT} is in use. Retrying on a random available port...`, 'WARN');
    server.listen(0);
  } else {
    log(`HTTP server error: ${err.message}`, 'ERROR');
  }
});

server.listen(PORT, () => {
  const address = server.address();
  const actualPort = typeof address === 'string' ? address : address.port;
  log(`HTTP server active on port ${actualPort}. Ready for keep-awake pings.`);
});

// Handle graceful exits and crashes to send notifications
async function gracefulExit(message, code = 0) {
  log(`Shutting down: ${message}`, 'INFO');
  try {
    await sendTelegramNotification(`🛑 Watcher Stopped: ${message}`, 'heartbeat');
  } catch (e) {}
  process.exit(code);
}

process.on('SIGINT', async () => {
  await gracefulExit('Process interrupted manually by user (SIGINT).', 0);
});

process.on('SIGTERM', async () => {
  await gracefulExit('Process terminated by hosting environment (SIGTERM).', 0);
});

process.on('uncaughtException', async (err) => {
  log(`CRITICAL: Uncaught Exception: ${err.stack}`, 'ERROR');
  await gracefulExit(`Watcher CRASHED! Error: ${err.message}`, 1);
});

process.on('unhandledRejection', async (reason) => {
  log(`CRITICAL: Unhandled Rejection: ${reason}`, 'ERROR');
  await gracefulExit(`Watcher CRASHED! Reason: ${reason}`, 1);
});
