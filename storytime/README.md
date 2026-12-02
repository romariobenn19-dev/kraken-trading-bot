# 🌙 Story Time

Stories read to her in your voice, whenever she needs them. She installs the app once; your stories
appear on her side by themselves and are saved on her device, so they play without Wi-Fi, even when
your laptop is off.

- **Her side:** carry on where she stopped, sleep timer that fades out, plays with the screen off (and
  from the lock screen), rain / fireplace / waves under your voice, read-along words, send a heart.
- **Your side (the studio):** record in the app (pause as often as you like, listen back, record again)
  or upload a recording, add a title and a little note, publish. You see her hearts.
- **Music & effects:** on any published story, tap **✨ Music & effects**, play it back, and at the right
  moments tap 🎵 *Music from here* (moods made live: sleepy, romantic, cosy, magical, mystery, adventure,
  or your own songs), 🎭 *Voice effect from here* (giant, fairy, big hall, dreamy echo, phone/radio, close
  whisper) or 💥 *Sound here* (thunder, rain, wind, waves, heartbeat, knock, chimes, footsteps, birds).
  **Save for her** and she hears it all in time with your voice. Real songs: put music files in the
  **Music** folder inside your Story Time folder in Google Drive.

Your recordings live in a private folder in **your Google Drive** ("Story Time"). A small Google Apps
Script hands them to her app. Nothing is public: her app needs her listening code, and publishing
needs your PIN. Free, no credit card.

## Set it up (about 10 minutes, once)

### 1. The Google part
1. Go to **script.google.com** (signed in with your Gmail) → **New project**.
2. Delete what's there, paste everything from [`apps-script/Code.gs`](apps-script/Code.gs), and click 💾 **Save**.
   Name the project "Story Time".
3. In the bar at the top, choose the function **`setup`** and click **▶ Run**.
   Google asks for permission: **Review permissions** → your account → **Advanced** → **Go to Story Time (unsafe)** → **Allow**.
   (It says "unsafe" only because it's your own script, not one Google has checked.)
   The log at the bottom shows your **listening code** and your **publishing PIN**. Keep the PIN to yourself.
4. **Deploy** → **New deployment** → ⚙️ → **Web app**.
   *Execute as:* **Me**. *Who has access:* **Anyone**. → **Deploy**.
5. Choose the function **`link`** and click **▶ Run**. The log shows **her Story Time link**.
6. Optional: in the code, find `setNames('Daddy', 'Dolly')`, put your pet names in, choose the function
   **`names`** and **▶ Run**. The app then says "Hi Dolly" and "read to you by Daddy".

### 2. Her app
1. Send her the link from step 5 (WhatsApp is fine). She opens it in **Chrome**.
2. To install it: Chrome menu **⋮** → **Add to Home screen** / **Install app**. It gets its own 🌙 icon.

### 3. Your studio
Open the same link on your phone or laptop, scroll down, tap **🎙️ Open the studio**, and enter your PIN.
Record, add a title, **Publish to her ❤️**. It appears on her side the next time she opens the app.

You can also just drop an audio file (m4a, mp3...) into the **Story Time** folder in your Google Drive.
A picture with the same name becomes its cover, and a text file with the same name its words.

## Good to know
- Recordings are about 0.5 MB a minute, so a 20-minute story is about 10 MB. Google gives you 15 GB free.
- **Updating the script** (e.g. for music & effects): paste the new `Code.gs` over the old one, Save, run
  `setup` once (it adds the Music folder), then deploy again with **Deploy → Manage deployments → Edit → New version**
  (that keeps the same link).
- The app itself is hosted free on GitHub Pages (branch `storytime-site`).
