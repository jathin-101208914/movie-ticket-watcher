# GitHub Actions 24/7 Deployment Guide

This guide details how to host and run your real-time BookMyShow ticket watcher 24/7 for free using **GitHub Actions**.

---

## Step 1: Initialize Git and Commit Code

Open your terminal or PowerShell, navigate to your project directory, and initialize a Git repository:

```bash
cd E:\WorkSpace\movie-ticket-watcher
git init
git add .
git commit -m "Initial commit of BookMyShow ticket watcher"
```

---

## Step 2: Create a Public GitHub Repository

1. Go to [GitHub - New Repository](https://github.com/new).
2. Set the repository name to `movie-ticket-watcher`.
3. Set the visibility to **Public** *(This is important! GitHub Actions is 100% free and unlimited for Public repositories. Private repositories have a 2,000-minute monthly limit)*.
4. Leave **Add README**, **Add .gitignore**, and **Choose a license** **unchecked** (we already have our own files).
5. Click **Create repository**.

---

## Step 3: Link and Push Code to GitHub

Copy the commands displayed on the repository setup page or run these in your terminal:

```bash
git branch -M main
git remote add origin https://github.com/<YOUR_GITHUB_USERNAME>/movie-ticket-watcher.git
git push -u origin main
```
*(Replace `<YOUR_GITHUB_USERNAME>` with your actual GitHub username).*

---

## Step 4: Configure Repository Secrets

To avoid committing sensitive credentials like your Telegram bot token to a public repository, you must store them securely as **Repository Secrets** in your GitHub Settings:

1. Open your repository on GitHub.
2. Click the **Settings** tab at the top.
3. On the left sidebar, expand **Secrets and variables** and click **Actions**.
4. Click **New repository secret** (the green button) and add the following secrets:

| Secret Name | Secret Value | Purpose |
| :--- | :--- | :--- |
| `TELEGRAM_ENABLED` | `true` | Enables Telegram alerts |
| `TELEGRAM_BOT_TOKEN` | `8972903520:AAHV0fvoHWfltQ5S5D9K2oS4BT2YujSLLt4` | Your Telegram Bot Token |
| `TELEGRAM_CHAT_ID` | `-1004462133493` | Group Chat ID |
| `TELEGRAM_ALERT_CHAT_ID` | `-1004462133493` | Alert destination chat |
| `TELEGRAM_HEARTBEAT_CHAT_ID` | `-1004462133493` | Heartbeat destination chat |
| `TELEGRAM_ALERT_THREAD_ID` | `5` | Topic Thread ID for ticket alerts |
| `TELEGRAM_HEARTBEAT_THREAD_ID` | `3` | Topic Thread ID for heartbeats |

---

## Step 5: Test and Activate the Watcher

1. Go to the **Actions** tab on your GitHub repository page.
2. Click **Movie Ticket Watcher** on the left menu.
3. Click the **Run workflow** dropdown on the right and click **Run workflow**.
4. The workflow will initialize and start executing. You will get the **🤖 Watcher Started Successfully!** notification on your phone's Telegram app within 1 minute!
5. The workflow will run continuously for **55 minutes** (polling BookMyShow every 15 seconds) and exit. At the start of the next hour, GitHub's cron scheduler will start it again automatically, keeping it running 24/7!
