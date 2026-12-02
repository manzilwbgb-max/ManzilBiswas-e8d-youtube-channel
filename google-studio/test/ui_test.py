# Taps through Index.html on a phone-sized screen against a fake Apps Script backend (mock_gas.js).
# Usage: python3 test/ui_test.py   (needs Playwright; CHROME=/path/to/chrome to pick a browser, SHOTS=dir for screenshots)
import json, os, pathlib, sys, tempfile
from playwright.sync_api import sync_playwright

HERE = pathlib.Path(__file__).resolve().parent
PAGE = (HERE.parent / "Index.html").as_uri()
MOCK = (HERE / "mock_gas.js").read_text(encoding="utf-8")
OUT = os.environ.get("SHOTS") or os.path.join(tempfile.gettempdir(), "studio-shots")
os.makedirs(OUT, exist_ok=True)
CHROME = os.environ.get("CHROME") or ("/usr/bin/google-chrome" if os.path.exists("/usr/bin/google-chrome") else None)
errors, results = [], []

def check(name, cond, detail=""):
    results.append((name, bool(cond), detail))

def calls(pg, fn=None):
    c = pg.evaluate("window.__calls")
    return [x for x in c if fn is None or x[0] == fn]

def open_page(b, cfg=None, vp=(390, 844), tag="phone"):
    ctx = b.new_context(viewport={"width": vp[0], "height": vp[1]}, device_scale_factor=2 if tag == "phone" else 1, has_touch=(tag == "phone"))
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: errors.append(f"{tag}: pageerror {e}"))
    pg.on("console", lambda m: errors.append(f"{tag} console: {m.text}") if m.type == "error" else None)
    pg.add_init_script("window.__cfg = " + json.dumps(cfg or {}) + ";\n" + MOCK)
    pg.goto(PAGE)
    pg.wait_for_selector("nav button.on")
    pg.wait_for_function("document.querySelector('#main').innerText.indexOf('Opening your Studio') < 0")
    return ctx, pg

def tab(pg, name):
    pg.click(f"nav button[data-tab={name}]")
    pg.wait_for_timeout(150)

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"]) if CHROME else p.chromium.launch()

    # 1. Normal, connected
    ctx, pg = open_page(b)
    check("status line shows agent on", "Agent on" in pg.inner_text("#status"), pg.inner_text("#status"))
    check("days badge", pg.inner_text("#days") == "61")
    check("waiting dot shows 3", pg.inner_text("#wcount") == "3")
    home = pg.inner_text("#main")
    check("home: subscribers", "312" in home and "subscribers of 1,000" in home)
    check("home: per-day need", "12" in home, "need 688 over 61 days -> 12/day")
    check("home: failed run error shown", "allowance used up" in home)
    check("home: waiting card", "3 videos waiting" in home)
    pg.screenshot(path=f"{OUT}/phone-home.png", full_page=True)

    tab(pg, "make")
    pg.screenshot(path=f"{OUT}/phone-make.png", full_page=True)
    pg.click("button[data-kind=loop]")
    pg.click("button.chip[data-style=pov]")
    check("make: pov chip on", "on" in pg.get_attribute("button.chip[data-style=pov]", "class"))
    pg.fill("#topic", "The Great Molasses Flood")
    pg.click("button[data-kind=story]")  # switching kind must keep the typed topic
    check("make: topic kept on kind switch", pg.input_value("#topic") == "The Great Molasses Flood")
    pg.click("button[data-kind=loop]")
    pg.click("#makeBtn")
    pg.wait_for_function("document.querySelector('#toast').style.display==='block'")
    c = calls(pg, "sendCommand")[-1][1][0]
    check("make: sends loop + pov + topic", c == {"action": "make", "kind": "loop", "topic": "The Great Molasses Flood", "format": "pov"}, c)
    check("make: topic cleared after send", pg.input_value("#topic") == "")
    pg.click("button[data-kind=movie]")
    check("make: movie hides style chips", pg.locator("button.chip[data-style]").count() == 0)
    pg.click("button.chip[data-pick]")
    pg.click("#makeBtn"); pg.wait_for_timeout(300)
    c = calls(pg, "sendCommand")[-1][1][0]
    check("make: movie pick sends movie action", c == {"action": "movie", "topic": "The rise and fall of the Mughal Empire"}, c)

    tab(pg, "ideas")
    pg.click("#trendBtn")
    pg.wait_for_selector("a[href='https://youtu.be/aaaaaaaaaaa']")
    pg.screenshot(path=f"{OUT}/phone-ideas.png", full_page=True)
    check("ideas: trend line", "310,000 views a day" in pg.inner_text("#main") or "3,10,000 views a day" in pg.inner_text("#main"), pg.inner_text("#main")[:300])
    pg.click("button[data-trend][data-tkind=story] >> nth=0"); pg.wait_for_timeout(300)
    c = calls(pg, "sendCommand")[-1][1][0]
    check("ideas: make my short", c == {"action": "make", "kind": "story", "topic": "The Roman soldier who refused to die"}, c)
    pg.click("#trendBtn"); pg.wait_for_selector("#trendBtn:has-text('Check again')")
    check("ideas: check again passes fresh=true", calls(pg, "findTrends")[-1][1] == [True])
    # typing must survive the 2-minute background refresh
    pg.click("#idea"); pg.keyboard.type("The dancing plague")
    pg.evaluate("load(true)"); pg.wait_for_timeout(400)
    check("ideas: typed text survives a refresh", pg.input_value("#idea") == "The dancing plague", pg.input_value("#idea"))
    check("ideas: still focused after refresh", pg.evaluate("document.activeElement.id") == "idea")
    pg.keyboard.type(" of 1518")
    tab(pg, "home"); tab(pg, "ideas")
    check("ideas: typed text survives a tab switch", pg.input_value("#idea") == "The dancing plague of 1518", pg.input_value("#idea"))
    pg.select_option("#ideaKind", "movie"); pg.fill("#angle", "Hundreds danced for days")
    pg.click("#ideaBtn"); pg.wait_for_timeout(300)
    c = calls(pg, "sendCommand")[-1][1][0]
    check("ideas: save idea", c == {"action": "idea", "topic": "The dancing plague of 1518", "kind": "movie", "angle": "Hundreds danced for days"}, c)
    check("ideas: idea box cleared", pg.input_value("#idea") == "")

    tab(pg, "upload")
    pg.screenshot(path=f"{OUT}/phone-upload.png", full_page=True)
    up = pg.inner_text("#main")
    check("upload: missing file warning for loop", "video file is missing" in up)
    check("upload: slot label for movie", "6:30 pm IST" in up)
    # copy button
    pg.click("button.copy >> nth=0"); pg.wait_for_timeout(200)
    check("upload: copy toast", pg.inner_text("#toast") == "Copied", pg.inner_text("#toast"))
    # discard needs two taps
    pg.click("button[data-discard='story-20261202-a1']")
    check("upload: first discard tap only arms", not any(x[1][0].get("action") == "discard" for x in calls(pg, "sendCommand")))
    check("upload: armed label", "Tap again" in pg.inner_text("button[data-discard='story-20261202-a1']"))
    pg.click("button[data-discard='story-20261202-a1']"); pg.wait_for_timeout(300)
    c = calls(pg, "sendCommand")[-1][1][0]
    check("upload: discard sent on 2nd tap", c == {"action": "discard", "id": "story-20261202-a1"}, c)
    check("upload: discarded card gone", "Declared War" not in pg.inner_text("#main"))
    # upload the 330 MB movie, scheduled
    pg.click("button[data-up='movie-20261201-b2'][data-when=schedule]")
    pg.wait_for_selector("#sheet .box #yes")
    check("upload: confirm sheet text", "6:30 pm IST" in pg.inner_text("#sheetBox"))
    pg.screenshot(path=f"{OUT}/phone-confirm.png")
    pg.click("#yes")
    pg.wait_for_function("document.querySelector('#main').innerText.indexOf('Sending to YouTube') >= 0", timeout=5000)
    pg.screenshot(path=f"{OUT}/phone-progress.png")
    pg.wait_for_function("document.querySelector('#main').innerText.indexOf('✅ Uploaded') >= 0", timeout=15000)
    pg.screenshot(path=f"{OUT}/phone-done.png", full_page=True)
    done = pg.inner_text("#main")
    check("upload: result card", "Labelled as AI-made" in done and "Thumbnail set" in done and "goes live" in done, done[:400])
    su = calls(pg, "startUpload"); uc = calls(pg, "uploadChunks"); fu = calls(pg, "finishUpload")
    check("upload: start args", su and su[0][1] == ["movie-20261201-b2", "schedule"], su)
    check("upload: 7 chunk calls for 330 MB", len(uc) == 7, len(uc))
    check("upload: finish called once", len(fu) == 1)
    check("upload: open video link", pg.get_attribute("a.btn >> nth=0", "href") == "https://youtu.be/AbCdEfGhIjK")
    check("upload: dot now 1 (loop only)", pg.inner_text("#wcount") == "1", pg.inner_text("#wcount"))

    tab(pg, "settings")
    pg.screenshot(path=f"{OUT}/phone-settings.png", full_page=True)
    pg.click("#pauseBtn"); pg.wait_for_timeout(300)
    check("settings: pause sent", calls(pg, "sendCommand")[-1][1][0] == {"action": "pause"})
    check("settings: button flips to resume", "Resume" in pg.inner_text("#pauseBtn"))
    pg.fill("#token", "hello"); pg.click("#tokenBtn"); pg.wait_for_timeout(300)
    check("settings: bad token error shown", "does not look like" in pg.inner_text("#toast"), pg.inner_text("#toast"))
    check("settings: token button re-enabled", pg.is_enabled("#tokenBtn"))
    ctx.close()

    # 2. First run: no token
    ctx, pg = open_page(b, {"token": False}, tag="setup")
    check("setup: status asks to connect", "Settings" in pg.inner_text("#status"))
    check("setup: setup card", "One-time setup" in pg.inner_text("#main"))
    pg.screenshot(path=f"{OUT}/phone-setup.png", full_page=True)
    tab(pg, "make")
    check("setup: make disabled", not pg.is_enabled("#makeBtn"))
    pg.click("nav button[data-tab=settings]")
    check("setup: how-to open", pg.get_attribute("details", "open") is not None)
    pg.fill("#token", "github_pat_" + "A" * 40); pg.click("#tokenBtn")
    pg.wait_for_function("document.querySelector('#status').textContent.indexOf('Agent on') >= 0", timeout=5000)
    check("setup: connected after token", "Connected" in pg.inner_text("#main"))
    ctx.close()

    # 3. Wrong Google account
    ctx, pg = open_page(b, {"channelOk": False}, tag="wrongacct")
    check("wrong account: warning on home", "Check your YouTube account" in pg.inner_text("#main"))
    tab(pg, "upload")
    pg.click("button[data-up='movie-20261201-b2'][data-when=now]"); pg.click("#yes")
    pg.wait_for_function("document.querySelector('#toast').textContent.indexOf('Manzil Personal') >= 0", timeout=5000)
    pg.wait_for_timeout(400)
    t = pg.inner_text("#main")
    check("wrong account: refused upload shows the error on the card", "Manzil Personal" in t and pg.locator(".errline").count() == 1, t[:400])
    check("wrong account: no fake 'paused at 0%'", "paused at" not in t and pg.locator("button[data-resume]").count() == 0)
    check("wrong account: upload buttons back", pg.locator("button[data-up='movie-20261201-b2'][data-when=now]").count() == 1)
    pg.screenshot(path=f"{OUT}/phone-wrongacct.png", full_page=True)
    ctx.close()

    # 4. Network drop mid-upload, then Resume; and busy reply
    ctx, pg = open_page(b, {"failChunkOnce": True, "busyOnce": True}, tag="resume")
    tab(pg, "upload")
    pg.click("button[data-up='movie-20261201-b2'][data-when=now]"); pg.click("#yes")
    pg.wait_for_selector("button[data-resume]", timeout=12000)
    check("drop: paused with percent", "paused at" in pg.inner_text("#main"), pg.inner_text("#main")[:300])
    pg.screenshot(path=f"{OUT}/phone-paused.png")
    pg.click("button[data-resume]")
    pg.wait_for_function("document.querySelector('#main').innerText.indexOf('✅ Uploaded') >= 0", timeout=15000)
    check("drop: resumed without a 2nd start", len(calls(pg, "startUpload")) == 1)
    check("drop: finished", "is live now" in pg.inner_text("#main"))
    ctx.close()

    # 5. Reopen with an upload left half-way on the server
    ctx, pg = open_page(b, {"pausedJob": True}, tag="reopen")
    tab(pg, "upload")
    t = pg.inner_text("#main")
    check("reopen: shows paused job at 43%", "paused at 44%" in t or "paused at 43%" in t, t[:300])
    pg.click("button[data-resume]")
    pg.wait_for_function("document.querySelector('#main').innerText.indexOf('✅ Uploaded') >= 0", timeout=15000)
    check("reopen: finished from 9th piece", len(calls(pg, "startUpload")) == 0)
    ctx.close()

    # 6. Page reloaded right after an upload, before the agent caught up: no second upload possible
    ctx, pg = open_page(b, {"agentSlow": True}, tag="reload")
    tab(pg, "upload")
    pg.click("button[data-up='story-20261202-a1'][data-when=private]"); pg.click("#yes")
    pg.wait_for_function("document.querySelector('#main').innerText.indexOf('✅ Uploaded') >= 0", timeout=15000)
    pg.reload(); pg.wait_for_function("document.querySelector('#main').innerText.indexOf('Opening your Studio') < 0")
    check("reload: waiting count excludes the uploaded video", pg.inner_text("#wcount") == "2", pg.inner_text("#wcount"))
    tab(pg, "upload")
    t = pg.inner_text("#main")
    check("reload: shows it as uploaded, not uploadable", "✅ Uploaded" in t and pg.locator("button[data-up='story-20261202-a1']").count() == 0, t[:300])
    ctx.close()

    # 7. Wide screen look
    ctx, pg = open_page(b, vp=(1280, 900), tag="desk")
    pg.screenshot(path=f"{OUT}/desk-home.png")
    ctx.close()
    b.close()

bad = [r for r in results if not r[1]]
for n, ok, d in results:
    print(("PASS " if ok else "FAIL ") + n + ("" if ok else "  -> " + str(d)[:300]))
print(f"\n{len(results) - len(bad)}/{len(results)} passed")
print("ERRORS:", errors or "none")
print("Screenshots in", OUT)
sys.exit(1 if bad or errors else 0)
