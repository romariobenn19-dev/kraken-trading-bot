# 🌙 Story Time

Stories read to her in your voice, whenever she needs them. She installs the app once; your stories
appear on her side by themselves and are saved on her device, so they play without Wi-Fi, even when
your laptop is off.

- **Her side:** carry on where she stopped, sleep timer that fades out, plays with the screen off (and
  from the lock screen), rain / fireplace / waves under your voice, read-along words, send a heart.
- **Your side (the studio):** record in the app (pause as often as you like, listen back, record again)
  or upload a recording, add a title and a little note, publish. You see her hearts.
  Reading from a script: tap the text as you go (poems step one line at a time, with the rhymes in gold);
  slipped up? Tap **↺ Read this verse again** and the slip is cut out of the recording when you finish.
- **Music & effects:** on any published story, tap **✨ Music & effects**, play it back, and at the right
  moments tap 🎵 *Music from here* (moods made live: sleepy, romantic, cosy, magical, mystery, adventure, lullaby, plus beats: weekend R&B, battle trap, stealth;
  or your own songs), 🎭 *Voice effect from here* (giant, fairy, big hall, dreamy echo, phone/radio, close
  whisper, velvet, pillow talk, dreamy glow, floating haze, mountain echo, underwater, robot, ghostly; each has its own strength slider) or 💥 *Sound here* (thunder, rain, wind, waves, heartbeat, knock, chimes, footsteps, birds, rifle, pistol, sniper, explosion, reload, bullets flying past, distant firefight, plane, smoke grenade, glass cracking).
  The *Your voice* slider makes your whole voice softer and warmer, or crisper and sharper. The *Music volume* slider sets how loud the background music is for that story.
  **Save for her** and she hears it all in time with your voice. Real songs: put music files in the
  **Music** folder inside your Story Time folder in Google Drive.

Your recordings live in a private folder in **your Google Drive** ("Story Time"). A small Google Apps
Script is only a **storage box**: it stores and hands out files, nothing else, and never needs changing.
Everything else (stories, notes, music & effects, hearts, names) lives in the app, so fixes and new
features arrive with app updates. Nothing is public: reading needs her listening code, changing anything
needs your PIN (her app can only leave hearts). Free, no credit card.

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
6. Your names ("Hi Dolly 🌙 · read to you by Daddy") are set in the app: studio → **Your names**.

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
- **Coming from the first version of the script?** Paste the final `Code.gs` over it once, Save, run
  `setup` (it adds the Music and data folders; your codes stay the same), then **Deploy → Manage deployments →
  ✏️ → Version: New version → Deploy** (that keeps the same link). Stories you already published keep working.
- The app itself is hosted free on GitHub Pages (branch `storytime-site`).

Script extras for reading: `[read: slow and soft]` shows a reading direction on the teleprompter (never recorded);
`[pause: 2]` makes him hold for 2 seconds with a countdown (e.g. to let a gunshot land) before the next part lights up
with "Go". Sounds and music with no pause after them are marked "keep reading" and play under his voice. With
"Smooth out long pauses" on, long accidental silences (losing his place, the gap around a retake) are trimmed to a
natural breath when he finishes; the timed holds are left exactly as they are.

Listens: her app counts a listen once she has played 30 seconds of a story (a third of a short one) and notes when
she plays it to the end. The tally is saved in his Drive as `data/heart-<story>-plays.json` (the storage script
lets her app write only `heart-…` files, so no script update is needed). In the studio, each published story shows
"🎧 Listened N times · finished … · last …"; tap it for the list of recent listens. Plays on his own device
(it has his PIN) are not counted.

Your own song in a script: `[song: Crimson Weight]` (after the title lines) names a song in the Music folder of the
Story Time Drive folder (matched by file name; part of the name is enough), or one that comes with the app
(`site/music/`, listed in `music/index.json`). Songs are added from the studio with 🎵 Add a song. Every song is
brought to the same loudness, ducks under his voice and dips in the voice's frequencies while he talks. Then `[music: song 0:00 loop 0:11.22-0:36.48]`
plays it from 0:00 and loops that section with a crossfade, `[music: song loop 1:25-1:50]` loops a section, and
`[music: song 1:53.45 loud]` plays from there to the end once, a little louder. A `[pause: N]` after the last paragraph
(up to 30 s) holds at the end, e.g. to let the song play out before Finish.
`[music: fade 14]` dims whatever music is playing slowly away to silence over 14 s (eased, so it lingers first).
A hold can carry words for the teleprompter: `[pause: 16 let the music soar]`; back-to-back holds count down in turn.
`[breathe: 2.5]` (near the top of a script) adds a 2.5 s hold between every two paragraphs that don't already have one, so the music rises and settles before he reads on.
