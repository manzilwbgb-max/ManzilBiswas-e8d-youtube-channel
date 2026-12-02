/**
 * History with Me Studio, free version: a private Google Apps Script web app.
 *
 * Deploy it as a web app with "Execute as: Me" and "Who has access: Only myself".
 * It talks to your agent through the GitHub repo (commands/ in, state/app.json out) and uploads
 * finished videos straight to YouTube with your own Google login. Big videos are sent in 16 MB
 * pieces, so 15-minute movies of several hundred MB work too.
 */
const OWNER = 'manzilwbgb-max';
const REPO = 'ManzilBiswas-e8d-youtube-channel';
const CHANNEL = 'UC8eZyrH9ANRhpPFGDLL6OLQ';
const API = 'https://api.github.com/repos/' + OWNER + '/' + REPO;
const YT = 'https://www.googleapis.com/youtube/v3';
const YT_UPLOAD = 'https://www.googleapis.com/upload/youtube/v3';
const CHUNK = 16 * 1024 * 1024;     // well under Google's 50 MB per request, quick to send, and a multiple of 256 KB as YouTube requires
const TIME_BUDGET_MS = 240 * 1000;  // stop starting new pieces after 4 minutes (Apps Script allows 6 per call)
const DEADLINE = Date.parse('2027-02-01T00:00:00+05:30');
const IST = 5.5 * 3600 * 1000;
const SLOTS = { story: [19, 0], loop: [12, 30], movie: [18, 30] };
const KINDS = ['story', 'loop', 'movie'];
const FORMATS = ['pov', 'trailer', 'timetraveler'];
const TREND_QUERIES = ['history #shorts', 'ancient history #shorts', 'history facts #shorts', 'history mystery #shorts',
  'roman empire #shorts', 'medieval history #shorts', 'ancient egypt #shorts', 'world war history #shorts',
  'prehistoric animals #shorts', 'indian history #shorts', 'archaeology discovery #shorts', 'dark history #shorts'];

function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('History with Me Studio')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover');
}

// ---------- small helpers ----------

function props_() {
  return PropertiesService.getScriptProperties();
}

function token_() {
  const t = props_().getProperty('GITHUB_TOKEN');
  if (!t) throw new Error('NEEDS_GITHUB: Add your GitHub token in ⚙️ Settings first.');
  return t;
}

function clean_(s, n) {
  return String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, n);
}

function qs_(o) {
  return Object.keys(o).map((k) => encodeURIComponent(k) + '=' + encodeURIComponent(o[k])).join('&');
}

function fetch_(url, opts) {
  opts = opts || {};
  const o = { method: opts.method || 'get', headers: opts.headers || {}, muteHttpExceptions: true, followRedirects: opts.follow !== false };
  if (opts.payload !== undefined) o.payload = opts.payload;
  if (opts.contentType) o.contentType = opts.contentType;
  return UrlFetchApp.fetch(url, o);
}

function header_(res, name) {
  const h = res.getAllHeaders ? res.getAllHeaders() : res.getHeaders();
  const want = name.toLowerCase();
  for (const k in h) {
    if (k.toLowerCase() === want) return Array.isArray(h[k]) ? String(h[k][0]) : String(h[k]);
  }
  return '';
}

function gh_(path, opts) {
  opts = opts || {};
  const headers = { Authorization: 'Bearer ' + token_(), Accept: opts.accept || 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
  return fetch_(path.indexOf('https://') === 0 ? path : API + path, {
    method: opts.method, headers: headers, follow: opts.follow,
    payload: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    contentType: opts.body === undefined ? '' : 'application/json',
  });
}

function ghJson_(path, opts) {
  const res = gh_(path, opts);
  const code = res.getResponseCode();
  if (code === 401) throw new Error('GitHub refused your token (it may have expired). Paste a new one in ⚙️ Settings.');
  if (code === 403) throw new Error('GitHub says your token may not do this. It needs “Contents: Read and write” for ' + REPO + '.');
  if (code === 404) throw new Error('GitHub could not find that. Check your token has access to ' + REPO + '.');
  if (code >= 300) throw new Error('GitHub answered ' + code + ': ' + res.getContentText().slice(0, 160));
  const text = res.getContentText();
  return text ? JSON.parse(text) : {};
}

function yt_(url, opts) {
  opts = opts || {};
  const headers = Object.assign({ Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, opts.headers || {});
  return fetch_(url, {
    method: opts.method, headers: headers,
    payload: opts.body === undefined ? opts.payload : JSON.stringify(opts.body),
    contentType: opts.body === undefined ? opts.contentType : 'application/json; charset=UTF-8',
  });
}

function ytError_(res) {
  const text = res.getContentText();
  try {
    const e = JSON.parse(text).error;
    const reason = e.errors && e.errors[0] && e.errors[0].reason;
    return (reason ? reason + ': ' : '') + e.message;
  } catch (x) {
    return text.slice(0, 200);
  }
}

function ytJson_(url, opts) {
  const res = yt_(url, opts);
  const code = res.getResponseCode();
  if (code >= 300) throw new Error('YouTube answered ' + code + ': ' + ytError_(res));
  const text = res.getContentText();
  return text ? JSON.parse(text) : {};
}

function istText_(iso) {
  const d = new Date(Date.parse(iso) + IST);
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  let h = d.getUTCHours();
  const m = ('0' + d.getUTCMinutes()).slice(-2);
  const ap = h >= 12 ? 'pm' : 'am';
  h = h % 12 || 12;
  return days[d.getUTCDay()] + ' ' + d.getUTCDate() + ' ' + months[d.getUTCMonth()] + ', ' + h + ':' + m + ' ' + ap;
}

function nextSlot_(hh, mm) {
  const now = Date.now();
  const ist = new Date(now + IST);
  let t = Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate(), hh, mm) - IST;
  if (t < now + 45 * 60 * 1000) t += 86400000;
  return new Date(t).toISOString();
}

// ---------- what the page shows ----------

function channel_() {
  try {
    const r = ytJson_(YT + '/channels?' + qs_({ part: 'snippet,statistics', mine: 'true' }));
    const c = (r.items || [])[0];
    if (!c) return { ok: false, error: 'This Google account has no YouTube channel.' };
    const s = c.statistics || {};
    return {
      ok: c.id === CHANNEL, id: c.id, name: (c.snippet || {}).title || '',
      subs: s.hiddenSubscriberCount ? null : Number(s.subscriberCount || 0),
      views: Number(s.viewCount || 0), videos: Number(s.videoCount || 0),
    };
  } catch (e) {
    return { ok: false, error: String(e.message || e) };
  }
}

function state_() {
  return ghJson_('/contents/state/app.json?ref=main', { accept: 'application/vnd.github.raw+json' });
}

function getStudio() {
  const out = {
    needsGithub: !props_().getProperty('GITHUB_TOKEN'),
    daysLeft: Math.max(0, Math.ceil((DEADLINE - Date.now()) / 86400000)),
    channel: channel_(),
    uploads: jobs_(),
    done: doneMap_(),
  };
  if (out.needsGithub) return out;
  let st;
  try {
    st = state_();
  } catch (e) {
    out.githubError = String(e.message || e);
    return out;
  }
  const v = st.videos || {};
  out.updated = st.updated || '';
  out.agent = st.agent || {};
  out.budget = st.budget || {};
  out.rules = st.rules || {};
  out.runs = st.runs || {};
  out.ideas = st.ideas || {};
  out.waiting = (v.waiting || []).filter((w) => w && w.id).map((w) => ({
    id: w.id, kind: w.kind || 'story', title: w.title || w.topic || 'Untitled', topic: w.topic || '',
    seconds: w.seconds || 0, made: w.made || '', description: w.description || '', tags: w.tags || [],
    comment: w.pinned_comment || '', hasFile: !!(w.assets && w.assets['video.mp4']),
  }));
  out.recent = (v.recent || []).slice(0, 8).map((r) => ({ title: r.title || '', status: r.status || '', videoId: r.video_id || '', kind: r.kind || '' }));
  return out;
}

// ---------- settings ----------

function saveGithubToken(token) {
  token = String(token || '').trim();
  if (!/^(github_pat_|ghp_)[A-Za-z0-9_]{20,}$/.test(token)) {
    throw new Error('That does not look like a GitHub token. It starts with github_pat_');
  }
  const res = fetch_(API, { headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' } });
  const code = res.getResponseCode();
  if (code === 401) throw new Error('GitHub refused that token. Copy it again, it is shown only once.');
  if (code === 404) throw new Error('That token cannot see ' + REPO + '. Give it access to that repository.');
  if (code !== 200) throw new Error('GitHub answered ' + code + '.');
  props_().setProperty('GITHUB_TOKEN', token);
  return { ok: true };
}

function forgetGithubToken() {
  props_().deleteProperty('GITHUB_TOKEN');
  return { ok: true };
}

// ---------- tell the agent ----------

function writeCommand_(cmd) {
  const stamp = Utilities.formatDate(new Date(), 'UTC', 'yyyyMMdd-HHmmss');
  const file = 'commands/' + stamp + '-' + cmd.action + '-' + Math.random().toString(36).slice(2, 8) + '.json';
  const content = Utilities.base64Encode(JSON.stringify(cmd, null, 2) + '\n', Utilities.Charset.UTF_8);
  const message = 'Studio (Google): ' + cmd.action + (cmd.topic ? ' - ' + cmd.topic.slice(0, 60) : '');
  ghJson_('/contents/' + file, { method: 'put', body: { message: message, content: content, branch: 'main' } });
  return { ok: true, file: file };
}

function sendCommand(cmd) {
  cmd = cmd || {};
  const action = String(cmd.action || '');
  const out = { action: action };
  if (action === 'make' || action === 'movie') {
    out.kind = action === 'movie' ? 'movie' : (cmd.kind === 'loop' ? 'loop' : 'story');
    out.topic = clean_(cmd.topic, 200);
    if (action === 'make' && FORMATS.indexOf(cmd.format) >= 0) out.format = cmd.format;
  } else if (action === 'remake' || action === 'discard') {
    out.id = clean_(cmd.id, 80);
    if (!out.id) throw new Error('Which video?');
  } else if (action === 'idea') {
    out.kind = KINDS.indexOf(cmd.kind) >= 0 ? cmd.kind : 'story';
    out.topic = clean_(cmd.topic, 200);
    if (!out.topic) throw new Error('Type the idea first.');
    const angle = clean_(cmd.angle, 200);
    if (angle) out.angle = angle;
  } else if (action !== 'pause' && action !== 'resume') {
    throw new Error('Unknown action: ' + action);
  }
  return writeCommand_(out);
}

// ---------- viral topics ----------

function findTrends(fresh) {
  const cache = CacheService.getScriptCache();
  const hit = fresh ? null : cache.get('trends');
  if (hit) return JSON.parse(hit);
  const start = Math.floor(Date.now() / 86400000) % TREND_QUERIES.length;
  const after = new Date(Date.now() - 14 * 86400000).toISOString().replace(/\.\d{3}Z$/, 'Z');
  const ids = [];
  const seenId = {};
  for (let i = 0; i < 5; i++) {
    const q = TREND_QUERIES[(start + i) % TREND_QUERIES.length];
    let r;
    try {
      r = ytJson_(YT + '/search?' + qs_({ part: 'snippet', type: 'video', q: q, order: 'viewCount', publishedAfter: after, videoDuration: 'short', relevanceLanguage: 'en', maxResults: 25 }));
    } catch (e) {
      if (!ids.length) throw e;
      break;
    }
    (r.items || []).forEach((it) => {
      const id = it.id && it.id.videoId;
      if (id && !seenId[id]) { seenId[id] = 1; ids.push(id); }
    });
  }
  const videos = [];
  for (let i = 0; i < ids.length; i += 50) {
    const r = ytJson_(YT + '/videos?' + qs_({ part: 'snippet,statistics,contentDetails', id: ids.slice(i, i + 50).join(','), maxResults: 50 }));
    (r.items || []).forEach((v) => videos.push(v));
  }
  const chans = [];
  videos.forEach((v) => { const c = v.snippet && v.snippet.channelId; if (c && chans.indexOf(c) < 0) chans.push(c); });
  const subs = {};
  for (let i = 0; i < chans.length; i += 50) {
    const r = ytJson_(YT + '/channels?' + qs_({ part: 'statistics', id: chans.slice(i, i + 50).join(','), maxResults: 50 }));
    (r.items || []).forEach((c) => { const s = c.statistics || {}; subs[c.id] = s.hiddenSubscriberCount ? null : Number(s.subscriberCount || 0); });
  }
  const secs = (iso) => {
    const m = /P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/.exec(iso || '');
    return m ? (+(m[1] || 0)) * 86400 + (+(m[2] || 0)) * 3600 + (+(m[3] || 0)) * 60 + (+(m[4] || 0)) : 0;
  };
  const now = Date.now();
  const rows = [];
  const seenTitle = {};
  videos.forEach((v) => {
    const st = v.statistics || {};
    const sn = v.snippet || {};
    const views = Number(st.viewCount || 0);
    if (!views || secs(v.contentDetails && v.contentDetails.duration) > 180) return;
    const title = String(sn.title || '').replace(/#[\p{L}\p{N}_]+/gu, '').replace(/[|]+/g, ' ').replace(/\s+/g, ' ').trim();
    const letters = title.replace(/[^\p{L}]/gu, '');
    if (title.length < 8 || (title.match(/[A-Za-z]/g) || []).length / Math.max(letters.length, 1) < 0.7) return;
    const key = title.toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 40);
    if (seenTitle[key]) return;
    seenTitle[key] = 1;
    const ageDays = Math.max((now - Date.parse(sn.publishedAt)) / 86400000, 0.5);
    const perDay = views / ageDays;
    const outlier = views / Math.max(subs[sn.channelId] || 1000, 1000);
    const engagement = (Number(st.likeCount || 0) + 3 * Number(st.commentCount || 0)) / views;
    const score = 0.55 * Math.log10(perDay + 1) + 0.35 * Math.log10(outlier + 1) + Math.min(engagement * 5, 0.4);
    rows.push({
      title: title, channel: sn.channelTitle || '', views: views, viewsPerDay: Math.round(perDay),
      outlier: Math.round(outlier * 10) / 10, ageDays: Math.round(ageDays), url: 'https://youtu.be/' + v.id, score: score,
    });
  });
  rows.sort((a, b) => b.score - a.score);
  const out = { scannedAt: new Date().toISOString(), items: rows.slice(0, 8) };
  cache.put('trends', JSON.stringify(out), 3 * 3600);
  return out;
}

// ---------- upload to YouTube, in pieces ----------

function loadJob_(id) {
  const s = props_().getProperty('UPLOAD_' + id);
  return s ? JSON.parse(s) : null;
}

function saveJob_(job) {
  props_().setProperty('UPLOAD_' + job.id, JSON.stringify(job));
}

function public_(j) {
  return { id: j.id, title: j.title, size: j.size, offset: j.offset, done: !!j.ytId, ytId: j.ytId || '', whenText: j.whenText };
}

function jobs_() {
  const all = props_().getProperties();
  return Object.keys(all).filter((k) => k.indexOf('UPLOAD_') === 0).map((k) => public_(JSON.parse(all[k])));
}

// A finished upload is remembered for 3 days, so a refresh or a lost reply can never upload the same video twice.
function done_(id) {
  const s = props_().getProperty('DONE_' + id);
  if (!s) return null;
  try { return JSON.parse(s).r || null; } catch (e) { return null; }
}

function doneMap_() {
  const all = props_().getProperties();
  const out = {};
  Object.keys(all).filter((k) => k.indexOf('DONE_') === 0).forEach((k) => {
    let d = null;
    try { d = JSON.parse(all[k]); } catch (e) { d = null; }
    if (!d || !d.r || Date.now() - Number(d.at || 0) > 3 * 86400000) { props_().deleteProperty(k); return; }
    out[k.slice(5)] = d.r;
  });
  return out;
}

function plan_(v, when) {
  let privacy = 'public';
  let publishAt = '';
  if (when === 'schedule') {
    const s = SLOTS[v.kind] || SLOTS.story;
    privacy = 'private';
    publishAt = nextSlot_(s[0], s[1]);
  } else if (when === 'private') {
    privacy = 'private';
  }
  const tags = [];
  let total = 0;
  (v.tags || []).forEach((t) => {
    const c = String(t).replace(/[<>,"]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
    if (!c || tags.indexOf(c) >= 0) return;
    const cost = c.length + (c.indexOf(' ') >= 0 ? 2 : 0) + 1;
    if (total + cost > 480) return;
    tags.push(c);
    total += cost;
  });
  const status = { privacyStatus: privacy, embeddable: true, license: 'youtube', publicStatsViewable: true, selfDeclaredMadeForKids: false, containsSyntheticMedia: true };
  if (publishAt) status.publishAt = publishAt;
  return {
    title: String(v.title || 'History with Me').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 100),
    description: String(v.description || '').replace(/[<>]/g, '').slice(0, 4900),
    tags: tags, status: status, notify: privacy === 'public' && !publishAt,
    comment: String(v.pinned_comment || '').trim().slice(0, 1000),
    whenText: publishAt ? 'goes live ' + istText_(publishAt) + ' IST' : privacy === 'public' ? 'is live now' : 'is uploaded as private (publish it in YouTube Studio)',
  };
}

function startUpload(id, when) {
  id = clean_(id, 80);
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const existing = loadJob_(id);
    if (existing) return public_(existing);
    const already = done_(id);
    if (already) throw new Error('This video is already on YouTube: ' + already.url);
    const ch = channel_();
    if (!ch.ok) {
      throw new Error(ch.error ? 'Could not check your YouTube channel: ' + ch.error
        : 'This Google account’s channel is “' + ch.name + '”, not History with Me. Open the Studio with the Google account that owns History with Me.');
    }
    const st = state_();
    const v = ((st.videos || {}).waiting || []).filter((w) => w && w.id === id)[0];
    if (!v) throw new Error('That video is no longer waiting. Refresh the Studio.');
    const assets = v.assets || {};
    if (!assets['video.mp4']) throw new Error('The video file is missing on GitHub. Use Remake to make it again.');
    const asset = ghJson_('/releases/assets/' + assets['video.mp4']);
    const size = Number(asset.size || 0);
    if (!size) throw new Error('The video file on GitHub is empty.');
    const plan = plan_(v, when);
    const meta = {
      snippet: { title: plan.title, description: plan.description, tags: plan.tags, categoryId: '27', defaultLanguage: 'en', defaultAudioLanguage: 'en' },
      status: plan.status,
    };
    const res = yt_(YT_UPLOAD + '/videos?' + qs_({ uploadType: 'resumable', part: 'snippet,status', notifySubscribers: plan.notify ? 'true' : 'false' }), {
      method: 'post', body: meta, headers: { 'X-Upload-Content-Length': String(size), 'X-Upload-Content-Type': 'video/mp4' },
    });
    const session = header_(res, 'Location');
    if (res.getResponseCode() !== 200 || !session) throw new Error('YouTube would not start the upload: ' + ytError_(res));
    const job = {
      id: id, kind: v.kind || 'story', title: plan.title, privacy: plan.status.privacyStatus, publishAt: plan.status.publishAt || '',
      whenText: plan.whenText, comment: plan.comment, session: session, size: size, offset: 0, retries: 0,
      asset: String(assets['video.mp4']), thumb: assets['thumbnail.jpg'] ? String(assets['thumbnail.jpg']) : '', ytId: '', started: Date.now(),
    };
    saveJob_(job);
    return public_(job);
  } finally {
    lock.releaseLock();
  }
}

function fileUrl_(assetId) {
  const res = gh_('/releases/assets/' + assetId, { accept: 'application/octet-stream', follow: false });
  const url = header_(res, 'Location');
  if (url) return { url: url };
  if (res.getResponseCode() === 200) return { response: res };
  throw new Error('GitHub did not hand over the file (' + res.getResponseCode() + ').');
}

function piece_(job, from, to) {
  const f = fileUrl_(job.asset);
  if (f.response) {
    if (from === 0 && to === job.size - 1) return f.response.getBlob();
    throw new Error('GitHub sent the whole file instead of a piece.');
  }
  const res = fetch_(f.url, { headers: { Range: 'bytes=' + from + '-' + to } });
  const code = res.getResponseCode();
  const range = header_(res, 'Content-Range');
  if (code === 206 && range.indexOf('bytes ' + from + '-' + to + '/') === 0) return res.getBlob();
  if (code === 200 && from === 0 && to === job.size - 1) return res.getBlob();
  throw new Error('Could not read the video from GitHub (' + code + (range ? ', ' + range : '') + ').');
}

function afterPut_(job, res) {
  const code = res.getResponseCode();
  if (code === 200 || code === 201) {
    job.ytId = JSON.parse(res.getContentText()).id;
    job.offset = job.size;
    job.retries = 0;
    return job;
  }
  if (code === 308) {
    const m = /bytes=0-(\d+)/.exec(header_(res, 'Range'));
    job.offset = m ? Number(m[1]) + 1 : 0;
    job.retries = 0;
    return job;
  }
  if (code === 404 || code === 410) {
    props_().deleteProperty('UPLOAD_' + job.id);
    throw new Error('YouTube’s upload session expired. Tap Upload again to start over.');
  }
  if (code >= 500 || code === 429) {
    job.retries = (job.retries || 0) + 1;
    if (job.retries > 5) throw new Error('YouTube keeps failing (' + code + '). Try again in a few minutes: the upload resumes where it stopped.');
    Utilities.sleep(2000 * job.retries);
    return afterPut_(job, yt_(job.session, { method: 'put', payload: '', headers: { 'Content-Range': 'bytes */' + job.size } }));
  }
  throw new Error('YouTube refused the upload (' + code + '): ' + ytError_(res));
}

function uploadChunks(id, maxPieces) {
  const limit = Math.max(1, Math.min(Number(maxPieces) || 3, 40));
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) {
    const busy = loadJob_(id);
    return Object.assign(busy ? public_(busy) : { id: id }, { busy: true });
  }
  try {
    const t0 = Date.now();
    let job = loadJob_(id);
    if (!job) {
      const d = done_(id);
      if (d) return { id: id, title: d.title, size: 1, offset: 1, done: true, ytId: d.ytId, whenText: d.whenText };
      throw new Error('No upload is running for that video. Tap Upload again.');
    }
    let sent = 0;
    while (!job.ytId && sent < limit && Date.now() - t0 < TIME_BUDGET_MS) {
      sent++;
      const to = Math.min(job.offset + CHUNK, job.size) - 1;
      const blob = piece_(job, job.offset, to);
      const res = yt_(job.session, { method: 'put', payload: blob, contentType: 'video/mp4', headers: { 'Content-Range': 'bytes ' + job.offset + '-' + to + '/' + job.size } });
      job = afterPut_(job, res);
      saveJob_(job);
    }
    return public_(job);
  } finally {
    lock.releaseLock();
  }
}

function finishUpload(id) {
  const job = loadJob_(id);
  if (!job) {
    const d = done_(id);
    if (d) return d;
  }
  if (!job || !job.ytId) throw new Error('That upload is not finished yet.');
  const vid = job.ytId;
  const notes = [];
  let ai = false;
  let thumb = false;
  let posted = false;
  try {
    const r = ytJson_(YT + '/videos?' + qs_({ part: 'status', id: vid }));
    ai = (((r.items || [])[0] || {}).status || {}).containsSyntheticMedia === true;
    if (!ai) {
      const status = { privacyStatus: job.privacy, embeddable: true, license: 'youtube', publicStatsViewable: true, selfDeclaredMadeForKids: false, containsSyntheticMedia: true };
      if (job.publishAt) status.publishAt = job.publishAt;
      const u = ytJson_(YT + '/videos?part=status', { method: 'put', body: { id: vid, status: status } });
      ai = !!(u.status && u.status.containsSyntheticMedia);
    }
  } catch (e) {
    notes.push('AI label: ' + e.message);
  }
  if (job.thumb) {
    try {
      const f = fileUrl_(job.thumb);
      const img = f.response ? f.response.getBlob() : fetch_(f.url).getBlob();
      const r = yt_(YT_UPLOAD + '/thumbnails/set?' + qs_({ videoId: vid, uploadType: 'media' }), { method: 'post', payload: img, contentType: 'image/jpeg' });
      thumb = r.getResponseCode() < 300;
      if (!thumb) notes.push('Thumbnail: ' + ytError_(r));
    } catch (e) {
      notes.push('Thumbnail: ' + e.message);
    }
  }
  if (job.comment) {
    try {
      const c = ytJson_(YT + '/commentThreads?part=snippet', { method: 'post', body: { snippet: { videoId: vid, topLevelComment: { snippet: { textOriginal: job.comment } } } } });
      posted = !!c.id;
    } catch (e) {
      notes.push('Comment: ' + e.message);
    }
  }
  let told = true;
  try {
    writeCommand_({ action: 'uploaded', id: job.id, via: 'google', video_id: vid, privacy: job.privacy, publish_at: job.publishAt, ai_label: ai, comment_posted: posted, thumbnail: thumb });
  } catch (e) {
    told = false;
    notes.push('Your agent was not told (' + e.message + '). The video IS on YouTube: tap ✅ I uploaded it on its Telegram message.');
  }
  const result = {
    id: job.id, ytId: vid, url: 'https://youtu.be/' + vid, studio: 'https://studio.youtube.com/video/' + vid + '/edit',
    title: job.title, whenText: job.whenText, aiLabel: ai, thumbnail: thumb, commentPosted: posted, comment: String(job.comment || '').slice(0, 500), told: told,
    notes: notes.slice(0, 4).map((n) => String(n).slice(0, 300)),
  };
  try {
    props_().setProperty('DONE_' + job.id, JSON.stringify({ at: Date.now(), r: result }));
  } catch (e) {
    result.notes.push('Could not remember this upload: ' + e.message);
  }
  props_().deleteProperty('UPLOAD_' + job.id);
  return result;
}

function cancelUpload(id) {
  props_().deleteProperty('UPLOAD_' + clean_(id, 80));
  return { ok: true };
}
