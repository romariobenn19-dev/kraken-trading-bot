# 🎬 Movie Night

Watch movies together from different places. Your laptop does all the heavy work; her tablet just plays.

- **Everything happens in the app.** On your laptop: **＋ Add movie**, pick the file, done. It converts in the background with a progress bar.
- **Sharpest picture her tablet can show.** Each movie is made in several qualities, up to 4K. Her Galaxy Tab A8 (1920×1200 screen) gets an extra-sharp 1080p HQ version sized for her ~7.75 Mbps.
- **Wi-Fi dips don't show.** Up to two minutes is loaded ahead. If her connection really drops, both screens pause together and resume together.
- **Keeps playing on very poor Wi-Fi.** Every movie also gets a tiny 360p version (about 0.4 Mbps). On a connection around 1 Mbps the picture goes softer instead of stopping, and it sharpens again by itself when the connection improves. This works from the first minute, even while the movie is still converting.
- **Either of you can play, pause or skip**, and it happens on both screens within a fraction of a second.
- **Made for the two of you.** Beige and bows, with cartoon versions of you two and the pup acting out movie scenes, your own faces as reactions, and the pup fetching the movie while it loads.
- **🎀 Personalize** (on the laptop): your names or pet names (e.g. Daddy & Dolly), the pup's name and the day you got together. Each of you can have several sign-in names (e.g. "Romario Benn" on the laptop and "Roman" on your phone). The laptop's name is you; when a name it isn't sure about joins, the laptop asks once **"Who's Roman?"** (That's me / That's her / Someone else). The pet names are then shown everywhere for the right person. You can change the lists under "You sign in as" / "She signs in as". The app shows "Together X days" and counts your movie nights.
- **Your photos as polaroids:** in Personalize, click **Open photos folder** and drop pictures in. They stay on your laptop and are never uploaded to GitHub or anywhere else.
- Subtitles and full screen.

---

## Setup on your laptop (once, about 10 minutes)

1. **Download Movie Night**: <https://github.com/romariobenn19-dev/kraken-trading-bot/archive/refs/heads/claude/sleepy-planck-uv5qqu.zip>
   Extract the ZIP and keep the `movie-night` folder somewhere permanent, such as `C:\Movie Night`.
2. **Double-click `setup.bat`** in that folder and click **Yes** when Windows asks for permission. It:
   - installs Node.js and FFmpeg if they're missing
   - adds a firewall rule that only lets in your Tailscale devices
   - puts a **Movie Night** icon on your desktop and in the Start menu
   - makes Movie Night start by itself whenever Windows starts
   - opens the app
3. **Install Tailscale** on the laptop only: <https://tailscale.com/download/windows>. Sign in. It's what gives her a secure link to your laptop from anywhere. She doesn't need it.
4. The first time, a note under **Her link** asks for a one-time OK in Tailscale. Click **Open Tailscale**, approve it, then click **I've done it — check again**.

If Windows says *"Windows protected your PC"*, click **More info**, then **Run anyway**.

## Setup on her tablet (once)

1. You: in Movie Night on your laptop, click **Copy** next to **Her link** and send it to her.
2. Her: open the link in Chrome, type her name, and tap **⬇ Install app** (or add it to her home screen).

That's all: she doesn't need Tailscale or any other app. Her link (`https://…ts.net/?key=…`) opens like a normal website. The secret key at the end is what keeps everyone else out, so only send it to her. (An address that guesses wrong keys 30 times is shut out for 15 minutes.)

If she already has Tailscale from before, she can switch it off or uninstall it; her link and installed app keep working.

Prefer it private? Click **Tailscale devices only** in the note under **Her link**. Then she needs Tailscale on again, as before.

## What's in the app

**Home dashboard:** across the top, days together, your time and her time side by side, your weekly streak, badges, and a memory ("A year ago today you watched…"). The banner rotates through what you're watching, the newest movie, your favourite and ones you haven't seen.

**Things to do together** (beside the movies on a laptop, below them on a phone):
- **💭 Today's question:** a new couple/movie question every day. Your answer stays sealed until you've both answered; past questions are kept.
- **🧩 Emoji movie guess:** a daily puzzle (🦁👑🌅 = The Lion King), plus ones you make for each other ("Make one for Maria"). Small typos still count. Scores are kept.
- **⚖️ This or that:** quick taste battles (Popcorn or nachos? Rom-com or horror?) and how often you agree.
- **💌 Lately:** a feed of love notes, ratings, wishes, puzzles, badges and games.
- **👫 Us:** a profile for each of you: average stars, favourite genre, go-to reaction, wins.

**✨ Discover** (needs the TMDB key): "Because you loved…" suggestions of movies you don't have yet. Tap one to add it to your wishlist.

**Home:** a big banner for what you're watching, then rows: *Continue watching* (with how much is left), *Series*, *New*, *Anime*, *Favourites ♥* and *Movies*. Tap ♡ on any movie to make it a favourite.

**Real posters and descriptions (optional):** in 🎀 Personalize on the laptop, paste a free TMDB key (themoviedb.org → Settings → API). Movies and episodes get real posters, backdrops, descriptions, ratings and genres.

**Series:** episodes are recognised from their names ("Show S01E14", "Show Episode 166", "Show - 07") and grouped into one show with seasons. When an episode ends, the next one starts on both screens after a 12-second countdown (you can cancel). **Skip intro** shows near the start of episodes; set the intro length per show on its page.

**While watching:**
- **💋 Three kisses before every movie:** when you press play, both screens say "Don't forget our three kisses". Tap **Blow a kiss** three times: each kiss flies onto the other person's screen and your three lips fill up. When you've both sent three, "💞 Enjoy the movie!" and it starts together. (**Start the movie ▶** skips it, e.g. if one of you isn't there. Pausing and resuming doesn't ask again, and neither does the next episode playing on its own.)
- 💬 live chat that pops up on both screens
- 🤗 hold to cuddle: the other person sees a bubble asking for a cuddle back. When you both hold it, a living room scene opens (seen from behind the sofa: the two of you and the pup in Santa hats, his tail wagging) and the movie slides onto the TV in front of you. It goes back to full screen a few seconds after you let go
- 🎄 In December the reaction faces wear Santa hats, and kisses (the three before the movie and 💋 in ✨) become the two of you kissing under the mistletoe
- 💌 love notes: leave a note at a moment in a movie; it pops up for the other person when they reach it
- 📸 snapshot: saves the current frame to your diary (and the "Our moments" strip)

**✨ Fun & games** (tap ✨ while watching):
- **Reactions** float up on both screens and leave little marks on the seek bar where you reacted most. **Reaction replay:** when you rewatch a movie, your reactions from last time pop up at the same moments.
- **💋 Send a kiss:** a lipstick mark appears on both screens.
- **🍿 Snack break:** pauses both screens with a 5-minute countdown (+2 min if you need it); the movie carries on together when it ends, or press "Back to the movie".
- **✏️ Doodle:** pauses and lets you both draw on the picture; you see each other's drawing live. **Save to diary** keeps it.
- **🎯 Movie bingo:** you each get a card of things that happen in movies like this one (horror, romance, action…). Tap a square when it happens; the first line gets a celebration on both screens.
- **🔮 Predictions:** guess what happens and how many stars you'll give. They stay secret until the end, then show on the rating card and in the diary.
- **🎬 Quote quiz:** after the movie, a quiz made from its subtitles ("finish the line", "which came first?", "when was this said?"). You both answer; scores go in the diary. Needs subtitles on the movie. (Subtitles don't say who's speaking, so it's quotes rather than "who said it".)
- **🎁 Surprise movie:** tap 🎁 on a movie and its name stays hidden on both screens until the curtains open.

**Also new:** 26 **badges** (streaks, marathons, first horror night, anniversary night…) in the diary, **✨ Our Year Wrapped** (a story-style recap of your year), a **💌 postcard** for each movie (save or share it), a **mood picker** on the home screen (cosy, scary, laugh, cry… needs the TMDB key), **Our wishlist** (add movies you want; the laptop gets a note, and it's ticked off when the movie arrives), **seasonal themes** (snow at Christmas, bats at Halloween, hearts on Valentine's and your anniversary), and the cartoon three of you **dress up for the movie** (blanket for horror, 3D glasses for action, tissues for drama, Santa hats in December).

**🎬 Reviews, critic style:** near the end of a movie you're each asked for your review, and you can review any movie any time with **★** on its tile (tap ★ again to edit). A review has **half stars** (★★★★½ "Loved it"), **your quote** (the line critics get on the poster), **highlights** (😭 Made me cry, 💘 Romantic, 🎭 Great acting…) and an optional **full review**. Your partner's review stays **sealed 🔒 until you've written yours**, so you don't influence each other (there's a "peek anyway"). Once you've both reviewed, the movie gets **your score** and a verdict: 💞 Couple's Choice, ⚡ Split decision, 👍 Good night in or 🙈 Not for us, shown on its tile too.

**📖 Our diary:** after each movie you're both asked for your review. Each movie becomes a scrapbook page with your ratings, quotes, love notes and snapshots, plus stats: movies together, hours together, each of your favourites.

**🎲 Pick together:** swipe ♥ or ✗ on what you haven't watched. When you both ♥ the same one it's a match.

**🎡 Our wheel** (top of Pick together): tap **✏️ Choose films** and pick exactly what goes on it, from two films for a toss-up up to 12 (quick buttons: your matches, or 6 random unwatched). Either of you can change it, and you both see the same wheel. **📣 Call Maria to watch** sends her a notification and pops up "Romario is about to spin the wheel!" wherever she is in the app; she taps **👀 Come watch** and you see "Maria is here 👀". Then **Spin!**: it spins on both screens and lands on the same film (the laptop picks it, fairly).

**📅 Movie-night countdown:** plan the next one; the home screen shows the countdown and the time for each of you (e.g. 3:00 PM yours, 9:00 PM hers).

**🔔 Notifications (her tablet):** tap 🔔 Notifications once. She gets a notification when a new movie is ready, when you start Movie Night, and 30 minutes before a planned movie night.

## 🎮 Our world (look test)

**Switched off for now**: the game is no longer in the app (the tab is gone and old links go back to the movies). Its code is still here, so it can come back later.

The first step toward your own game: tap **🎮 Our world** at the top of Movie Night. It's a rainy winter night in London, in black and white like an old noir film: wet cobbled-looking streets, Victorian terraces with your house (black front door) among them, gas-style street lamps glowing in the rain, bare plane trees, a red phone box and post box, the Thames embankment and Big Ben in the distance showing the real London time. Days are grey and overcast; 🌙 skips between day and night and 🔊 turns the rain sound on or off. You walk around together and see each other live, with your pet names over your heads.

- **Laptop:** WASD or the arrow keys to walk, Shift to run, drag to look around, scroll to zoom, **G** to dance, **K** to blow a kiss.
- **Tablet:** the left thumb stick to walk (push it all the way to run), drag on the right to look around, buttons for 🏃 run, 💃 dance and 💋 kiss.
- **Graphics** (top right): High, Medium or Low. The laptop starts on High, the tablet on Low; the fps number shows how smoothly it runs.
- **Your own characters:** put Mixamo characters (downloaded "With Skin", "T-pose", FBX) in `game-assets\Characters` named `him.fbx` and `her.fbx` (or .glb). All the moves are fitted to them automatically.
- **Real moves:** put your Mixamo animations and their `manifest.json` in `game-assets\Mixamo`. If a walk, run or idle animation comes out wrong (arms stuck out, "zombie" walk), the game skips it and uses the built-in one instead, and tells you which file it skipped.
- **Real materials:** the brick, flagstones, road, stone, stucco and slate are photographed surfaces from Poly Haven (free, CC0), plus a photographed rainy street at night for the reflections, and real 3D models of a Victorian street lamp, a wall lantern and cars under covers. On High the materials are twice as sharp (2k). The lighting of the street is precalculated in Blender (soft shadows, light bouncing off the walls, warm pools under every lamp; see `tools/bake`). The street is lived in: rain-streaked, grimy walls with rising damp, puddles that ripple in the rain, misty beams under the lamps, bins and bin bags, telecom cabinets, crates, litter in the gutters, a pub A-board and roadworks. People walk the pavements in the rain, some under umbrellas, and step aside for you. The laptop downloads it all (about 100 MB) the first time you open Our World after updating.
- The 3D models and textures (about 12 MB) are fetched by the laptop the first time and kept there; they aren't stored in GitHub. The characters come from the three.js examples (Mixamo models), for your own use.

## Install it as an app

**Laptop:** open Movie Night in Chrome or Edge and click **⬇ Install app** (top right), or the install icon at the end of the address bar. It gets its own window and a desktop / Start menu icon.

**Her tablet:** she opens her link in Chrome and taps **⬇ Install app** (or Chrome menu → **Add to Home screen → Install**).

If the laptop is off when she opens the app, she sees a friendly "Movie Night isn't on" page, and it retries by itself.

**One of you at a time:** if you open Movie Night in a second browser, tab or device, the newest one takes over and the old one pauses with a "Use here instead" button.

## Which browser?

Use **Google Chrome** on the laptop and on her tablet. Chrome plays the HEVC versions out of the box on modern graphics. Microsoft Edge can't, unless the "HEVC Video Extensions" app is installed. The desktop icon opens Chrome automatically when it's installed. If a device can't play a movie, it says so on screen instead of waiting forever.

## Every movie night

1. You: nothing to start. Movie Night starts by itself when you sign in to Windows (keep its minimised window open; it's fine to minimise it). Your laptop just needs to be on and awake.
2. Her: open the Movie Night app or her link.
3. Pick a movie, press ▶, and talk on a WhatsApp call.

## Auto-add folder (easiest)

Save movies into **Videos\Movie Night** on the laptop. That's it: each one is added and converted by itself, and you can start watching within about a minute while the rest converts.

- **Subtitles:** save the subtitle file in the same folder (or in the movie's own subfolder). It's matched automatically, even if the names differ: `Frieren - 14.mkv` + `[Group] Frieren - 14 [English].srt`, or a film's folder with `english.srt` inside. Several languages work (`Film.en.srt`, `Film.el.srt`).
- **Subtitles you save later** are added to the movie automatically. No reconverting.
- **Add several at once:** everything you drop in appears straight away on both screens under **Just added ⏳**. Tap any of them (either of you) and it jumps the queue: it opens on both screens about a minute later, even while another one is converting. Switch between them whenever you like.
- Order: the watchable versions of every movie (the sharp one plus the tiny 360p safety one, made side by side) come first, then the backup versions for Wi-Fi dips.
- Half-finished downloads (`.part`, `.crdownload`) are ignored until they're done, and "sample" clips are skipped.
- Your original files are never moved or deleted (Movie Night needs them for adding built-in subtitles later).
- On the laptop, the home screen shows the folder with **Open folder** and **Change…** buttons.

## Adding movies

In Movie Night on your laptop, click **＋ Add movie**:
- Pick a place (Downloads, Videos…), then the movie file.
- Check the title. It's tidied automatically, e.g. "Resident.Evil.2026.REPACK.1080p…" becomes "Resident Evil (2026)".
- Optional: **Clean up film grain**, for older or grainy films, so they look sharper.
- Optional: **Skip H.264 backups**, about a third faster. The app checks every device you two use (her tablet, your phone, the laptop's browser) and ticks this for you only when all of them can play HEVC.
- **Quick** (ticked by default): only makes the versions her tablet uses: 1080p HQ, 1080p, **1080p Lite** (full 1080p at about 1.6 Mbps, so slow Wi-Fi can stay at 1080p), 480p and the 360p safety version. Untick it if you also want 4K / 1440p versions.
- Click **Prepare movie**. **You can start watching within about a minute**: the movie appears (marked "⏳ Converting · watch now") once the first ~30 seconds are ready, and conversion keeps running ahead of you. Until it's finished you can only skip within the part that's done; the time shows "ready up to …". The backup versions (used if her Wi-Fi dips) keep going in the background; the card says "finishing backups…" until they're done.

Good to know:
- Subtitles: put a matching `.srt` next to the movie (`Film.mkv` and `Film.srt`) and they're picked up automatically.
- Disk space: about 3–5 GB per 1080p film, more for 4K. Delete movies with the 🗑 on their card. Your original file is never touched.
- Only movie files you have work. Netflix and other paid services lock their video so it can't be converted.

## Subtitles

- **While watching:** tap **CC** to pick a language or turn them off, change the **text size**, or nudge the **timing** by ½ second if the words are early or late. Each of you sets this on your own device, and it's remembered (timing per movie).
- **Add subtitles to a movie you already have:** on the laptop, click **CC+** (or **CC 2**…) on its card. Pick a track from the original file, or **Choose a subtitle file…**. It takes seconds, and they show up even mid-movie.
- Old `.srt` files in non-UTF-8 encodings (common for Greek and accented languages) are converted correctly.
- **Downloaded subtitle files are lined up automatically.** The laptop listens to when people talk in the movie and moves the subtitles to match, including files made for a different release (a delay, or a 25 fps vs 23.976 fps speed difference). If it can't find a clear match, it leaves the file alone; the ½-second timing nudge is still there for fine-tuning.
- **Anime subtitles (.ass) are converted cleanly:** no doubled lines, no lines blinking off and on, and on-screen signs and song lyrics go to the top so the dialogue stays put.
- Hidden TV captions inside some video files are ignored, so they can't pop up on top of your subtitles.
- Movies added before version 2.7 get their subtitles repaired once, in the background, a minute after Movie Night starts.

## Updating

Click **Check for updates** in the app. If there's a new version, it installs it and restarts by itself.

---

## Save a movie on her device (for weak Wi-Fi)

On her side, each movie has a **⬇** button. She picks a quality (it shows the size and, once she has saved one, roughly how long it takes on her Wi-Fi), and the movie is saved in her browser ahead of time. When you watch it together, it plays from her device: the connection only carries the play / pause / skip sync, reactions and chat (a few kilobytes), so her Wi-Fi dropping can't make it buffer or go blurry.

- **New movies save themselves.** Her tablet saves the newest 3 films ahead of time, one after another, in 1080p when the film is 1080p. Films she has watched make room for new ones. She can switch this off at the bottom of any **⬇** sheet. Removing a film stops it being saved again.
- **It carries on in the background.** On her tablet, Chrome's own download manager does the saving: she can close Movie Night or turn the screen off, and if the Wi-Fi drops it carries on when it's back (a "Saving … for movie night" notification shows progress). If a browser can't do that, Movie Night saves it while it's open instead, and resumes where it stopped.
- The laptop has to be on.
- Sizes for a 2-hour film: 1080p about 2.9 GB (HEVC; the recommended one), 1080p HQ about 4 GB, 1080p Lite about 1.5 GB; on devices without HEVC, 1080p is about 2.2 GB. At her ~7.75 Mbps, 1080p takes about an hour, Lite about half an hour.
- **Only 720p?** Then the laptop's original file of that film is 720p (the sheet says so). Add a 1080p copy of the film to get 1080p. If a film is 1080p but not in a format her tablet plays, the sheet has an **Ask the laptop for a 1080p copy** button.

## What her connection can handle

Her speed test showed **7.75 Mbps**. Your 42 Mbps upload is plenty.

| Quality | HEVC (her tablet) | H.264 (backup) |
|---|---|---|
| 2160p (4K) | ~9 Mbps | – |
| 1440p | ~5 Mbps | – |
| **1080p HQ** | **~4.5 Mbps** | – |
| 1080p | ~3.2 Mbps | ~5 Mbps |
| 720p | ~1.6 Mbps | ~2.5 Mbps |
| 480p | ~0.8 Mbps | ~1.1 Mbps |
| 360p (safety) | ~0.4 Mbps | ~0.55 Mbps (only for H.264-only movies) |

Around 1 Mbps or less, it plays the 360p version rather than pausing. 1080p is only held onto while the connection can really carry it.

## Troubleshooting

| Problem | Fix |
|---|---|
| Her link won't load | Is your laptop on and awake, with Tailscale connected on the laptop? Click the desktop icon to make sure Movie Night is running. |
| "Start Tailscale on this laptop to get her link" | Open Tailscale on the laptop and connect, then refresh the page |
| You have to start Movie Night every time | A note under **Her link** says so if Windows isn't starting it. Click **Start it with Windows**. |
| It keeps pausing for her | Movies added before version 2.4 have no 360p safety version: delete and re-add them (or let the auto-add folder do it). Check her bubble's Mbps number. Moving closer to the router, or switching the router to 5 GHz Wi-Fi, helps most. |
| A movie failed to prepare | The error shows in its progress box. Send a screenshot. |
| Something odd | Movie Night runs in a minimised window called "Movie Night" on your taskbar. Open it to see messages. Closing it stops Movie Night; the desktop icon starts it again. |

Settings → System → Power: set the laptop to never sleep while plugged in, or a movie can stop halfway through.

## How it works

- `server.js` runs on your laptop. It serves the app and the movie chunks, and keeps playback in sync.
- `host.js` holds the laptop-only tools: adding and deleting movies, the conversion queue, and updates. They only answer requests from the laptop itself.
- `prepare.js` converts a movie with FFmpeg and your graphics card into HEVC and H.264 versions in 4-second chunks. The version she watches gets the slowest, sharpest settings; the backups get faster ones.
- Her tablet picks the best quality its screen and connection can handle, keeps up to 2 minutes loaded ahead, and reports its health every second. The server pauses everyone if anyone runs dry.
- Her link contains a random secret key, created on first run and stored in `config.json`. Without it, the server refuses every request.
