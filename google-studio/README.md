# History with Me Studio — free version (Google Apps Script)

Your private Studio as a web page that runs for free under your own Google account. Only you can open it, and it works in the phone browser and from a home-screen icon.

| Tab | What you can do |
|---|---|
| 🏠 Home | Monetization goal (subscribers of 1,000, how many a day you need, days left), your agent's status and latest runs, videos waiting, recent uploads |
| 🎬 Make | Ask the agent for a Short, a Loop Short or a 15-minute movie, with your topic or one of the strategist's picks |
| ⬆️ Upload | SEO pack (title, description, tags, comment to pin) with Copy buttons. One tap uploads to YouTube: publish now, at the next slot (7 pm / 12:30 pm / 6:30 pm IST) or private. Also Remake and Discard |
| 💡 Ideas | History Shorts taking off on YouTube right now (make your own version in one tap), the strategist's queue, and a box for your own ideas |
| ⚙️ Settings | Connect your agent (GitHub token), pause or resume daily videos, see which YouTube channel uploads go to |

**Big files:** videos go to YouTube in 16 MB pieces, so 15-minute movies of several hundred MB upload fine (Google's limit is 50 MB per request). Every upload is marked AI-made (*Altered or synthetic content*), Education, not made for kids. The Studio also sets the thumbnail, posts the comment for you to pin, and tells your agent, which then marks the video as uploaded on Telegram.

**Cost:** free. Each script may make 100 YouTube uploads and 100 YouTube searches a day. *Find viral topics* uses 5 searches and remembers the result for 3 hours.

## Set it up (once, about 10 minutes)

The script editor needs a big screen: use a computer, or on your phone use Chrome with **⋮ → Desktop site** ticked.

1. Be signed in to Google with the account that owns History with Me. **If the browser is signed in to several Google accounts, sign out of the others first.** Otherwise the Studio shows *"Sorry, unable to open the file at this time"*.
2. Open <https://script.google.com> → **New project**. Click *Untitled project* and rename it **History with Me Studio**.
3. ⚙️ **Project Settings** → tick **Show "appsscript.json" manifest file in editor**.
4. Back in the **Editor** (`<>`), put in the three files from this folder. To copy a file from GitHub, open it and tap **Copy raw file**, the two-squares icon above the code.
   - **Code.gs**: delete what is there, paste [Code.gs](Code.gs).
   - **appsscript.json**: delete what is there, paste [appsscript.json](appsscript.json).
   - **＋ → HTML**: name it `Index` (the editor adds `.html`), delete what is there, paste [Index.html](Index.html).

   Then press **💾 Save**.
5. **Deploy → New deployment** → ⚙️ **Select type → Web app**. Set *Execute as*: **Me** and *Who has access*: **Only myself**, then press **Deploy**.
6. **Authorize access** → pick your account. Google warns *"Google hasn't verified this app"* because this is your own script, not a published app. Tap **Advanced → Go to History with Me Studio (unsafe) → Allow**.
7. Copy the **Web app URL** (it ends in `/exec`). Open it on your phone in Chrome, then **⋮ → Add to Home screen**.
8. In the Studio, go to ⚙️ **Settings** and follow *How to make the token*. That means a GitHub **fine-grained token** with access to **only this repository** and **Contents: Read and write**. Paste it and press **Save token**. It is stored only inside your script and is never shown on the page.

## Updating it later

When these files change, paste the new versions and press Save. Then go to **Deploy → Manage deployments → ✏️ → Version: New version → Deploy**. Your `/exec` link stays the same.

## If something goes wrong

- **"YouTube Data API has not been used in project … or it is disabled":** in the editor, go to **Services ＋ → YouTube Data API v3 → Add**, then deploy a new version as above.
- **The Studio says your channel isn't History with Me:** you are signed in with another Google account (see step 1), or History with Me is a Brand Account. Uploads stay blocked until it matches, so nothing can go to the wrong channel.
- **An upload stopped halfway** (phone locked, network dropped): open the Studio and tap **Resume**. It carries on from the last piece. A finished upload is remembered for 3 days, so the same video can never go up twice.
- **GitHub errors:** make a new token and save it again in Settings.

## How it talks to your agent

- Buttons write small JSON files into `commands/`, the same way as the other Studio versions. Only your own pushes run them (`commands.yml`).
- The agent writes its status to `state/app.json`, and the Studio reads it.
- After an upload, the Studio sends an `uploaded` report with `via: google`. The agent then frees the stored copy and sends the YouTube link on Telegram.

## Tests

- `node --max-old-space-size=4096 test/server.test.mjs` runs `Code.gs` against a fake GitHub and a fake YouTube, including a 330 MB movie, dropped connections, an expired session, the wrong channel and double uploads.
- `python3 test/ui_test.py` opens `Index.html` in Chrome against a fake backend and taps through every tab on a phone-sized screen. It needs Playwright; set `CHROME=/path/to/chrome` if Chrome isn't at `/usr/bin/google-chrome`.
