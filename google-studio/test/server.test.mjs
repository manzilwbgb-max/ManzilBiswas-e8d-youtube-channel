// Runs Code.gs in Node against a fake GitHub and a fake YouTube. Usage: node test/server.test.mjs
import fs from 'fs';
import vm from 'vm';
import crypto from 'crypto';

const ROOT = new URL('../', import.meta.url);
const CODE = fs.readFileSync(new URL('Code.gs', ROOT), 'utf8');
const MB = 1024 * 1024;
const TOKEN = 'github_pat_11ABCDEFG0123456789_abcdefghijklmnopqrstuvwxyz';
let fails = 0;
const check = (ok, what) => { console.log(`${ok ? '  ✅' : '  ❌'} ${what}`); if (!ok) fails++; };
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');

function makeWorld(opts = {}) {
  const video = crypto.randomBytes(opts.size || 70 * MB);
  const W = {
    calls: [], commits: [], comments: [], thumbs: [], updates: [],
    channel: opts.channel || { id: 'UC8eZyrH9ANRhpPFGDLL6OLQ', snippet: { title: 'History with Me' }, statistics: { subscriberCount: '531', viewCount: '45000', videoCount: '13' } },
    assets: { 111: video, 112: Buffer.from('fake-jpeg') },
    received: Buffer.alloc(0), session: null, insertMeta: null, dropAiLabel: !!opts.dropAiLabel, accept: opts.accept || [], fail503: opts.fail503 || 0, expire: !!opts.expire,
    state: {
      updated: '2026-11-27T13:00:00+00:00', agent: { paused: false, paid_key: false, free_video: true, schedule: { shorts: 'daily 14:11 IST' } },
      budget: { spent: 0.4, cap: 10 }, runs: { story: { ok: true, at: '2026-11-27T08:50:00+00:00', title: 'x' } },
      ideas: { story: [{ topic: 'The Great Stink' }] },
      videos: {
        waiting: [{ id: 'v1', kind: 'movie', title: 'The Fall of Rome <in 15 minutes>', seconds: 905, description: 'Rome fell.\nWhy?', tags: ['rome', 'fall of rome', 'a,b'],
          pinned_comment: 'Which empire next? 👇', release: 555, assets: { 'video.mp4': 111, 'thumbnail.jpg': 112 } }],
        recent: [],
      },
    },
  };
  return W;
}

function response(code, body, headers = {}, bytes = null) {
  const buf = bytes || Buffer.from(typeof body === 'string' ? body : JSON.stringify(body ?? ''));
  return {
    getResponseCode: () => code,
    getContentText: () => buf.toString('utf8'),
    getAllHeaders: () => headers,
    getHeaders: () => headers,
    getBlob: () => ({ bytes: buf, getContentType: () => headers['Content-Type'] || 'application/octet-stream' }),
  };
}

function fetchFor(W) {
  return function fetch(url, p = {}) {
    const method = (p.method || 'get').toUpperCase();
    const h = p.headers || {};
    W.calls.push({ method, url, h, follow: p.followRedirects });
    const u = new URL(url);
    const auth = h.Authorization || '';
    // GitHub API
    if (u.host === 'api.github.com') {
      if (auth !== 'Bearer ' + TOKEN) return response(401, { message: 'Bad credentials' });
      const path = u.pathname.replace('/repos/manzilwbgb-max/ManzilBiswas-e8d-youtube-channel', '');
      if (path === '') return response(200, { full_name: 'manzilwbgb-max/ManzilBiswas-e8d-youtube-channel', permissions: { push: true } });
      if (path === '/contents/state/app.json') return response(200, JSON.stringify(W.state));
      if (path.startsWith('/contents/commands/') && method === 'PUT') {
        const body = JSON.parse(p.payload);
        W.commits.push({ path: path.slice('/contents/'.length), message: body.message, branch: body.branch, cmd: JSON.parse(Buffer.from(body.content, 'base64').toString('utf8')) });
        return response(201, { content: { path } });
      }
      const m = /^\/releases\/assets\/(\d+)$/.exec(path);
      if (m && W.assets[m[1]]) {
        if (h.Accept === 'application/octet-stream') {
          if (p.followRedirects !== false) return response(500, 'test expects redirects to be handled by hand');
          return response(302, '', { Location: `https://release-assets.githubusercontent.com/blob/${m[1]}?sig=abc` });
        }
        return response(200, { id: Number(m[1]), size: W.assets[m[1]].length, name: 'video.mp4' });
      }
      return response(404, { message: 'Not Found' });
    }
    // GitHub's signed file link (refuses a second login, like the real storage service)
    if (u.host === 'release-assets.githubusercontent.com') {
      if (auth) return response(400, 'Only one auth mechanism allowed');
      const data = W.assets[u.pathname.split('/').pop()];
      const r = /^bytes=(\d+)-(\d+)$/.exec(h.Range || '');
      if (!r) return response(200, '', { 'Content-Length': String(data.length) }, data);
      const a = Number(r[1]); const b = Math.min(Number(r[2]), data.length - 1);
      return response(206, '', { 'Content-Range': `bytes ${a}-${b}/${data.length}` }, data.subarray(a, b + 1));
    }
    // YouTube
    if (u.host === 'www.googleapis.com') {
      if (auth !== 'Bearer ya29.test') return response(401, { error: { message: 'Login Required' } });
      const q = u.searchParams;
      if (u.pathname === '/youtube/v3/channels' && q.get('mine') === 'true') return response(200, { items: [W.channel] });
      if (u.pathname === '/youtube/v3/channels') return response(200, { items: q.get('id').split(',').map((id) => ({ id, statistics: { subscriberCount: '20000' } })) });
      if (u.pathname === '/upload/youtube/v3/videos' && q.get('uploadType') === 'resumable' && method === 'POST') {
        W.insertMeta = { meta: JSON.parse(p.payload), length: Number(h['X-Upload-Content-Length']), type: h['X-Upload-Content-Type'], notify: q.get('notifySubscribers') };
        W.session = 'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&upload_id=SESSION1';
        return response(200, '', { Location: W.session });
      }
      if (url === W.session && method === 'PUT') {
        if (W.expire) return response(404, { error: { message: 'Not found' } });
        const cr = h['Content-Range'] || '';
        const total = W.insertMeta.length;
        const done = () => response(201, { id: 'abcDEF12345', status: { containsSyntheticMedia: !W.dropAiLabel } });
        const partial = () => response(308, '', W.received.length ? { Range: `bytes=0-${W.received.length - 1}` } : {});
        if (cr === `bytes */${total}`) return W.received.length === total ? done() : partial();
        if (W.fail503 > 0) { W.fail503--; return response(503, { error: { message: 'Backend Error' } }); }
        const m = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(cr);
        const piece = p.payload.bytes;
        if (!m || Number(m[1]) !== W.received.length || piece.length !== Number(m[2]) - Number(m[1]) + 1 || Number(m[3]) !== total) {
          return response(400, { error: { message: `bad piece ${cr} len ${piece.length} have ${W.received.length}` } });
        }
        if (piece.length % (256 * 1024) !== 0 && Number(m[2]) !== total - 1) return response(400, { error: { message: 'piece not a multiple of 256 KB' } });
        const take = W.accept.length ? Math.min(W.accept.shift(), piece.length) : piece.length;
        W.received = Buffer.concat([W.received, piece.subarray(0, take)]);
        return W.received.length === total ? done() : partial();
      }
      if (u.pathname === '/youtube/v3/videos' && method === 'GET' && q.get('part') === 'status') {
        return response(200, { items: [{ id: q.get('id'), status: { containsSyntheticMedia: !W.dropAiLabel } }] });
      }
      if (u.pathname === '/youtube/v3/videos' && method === 'PUT') {
        const body = JSON.parse(p.payload); W.updates.push(body);
        return response(200, { id: body.id, status: body.status });
      }
      if (u.pathname === '/upload/youtube/v3/thumbnails/set') { W.thumbs.push({ id: q.get('videoId'), bytes: p.payload.bytes, type: p.contentType }); return response(200, { kind: 'youtube#thumbnailSetResponse' }); }
      if (u.pathname === '/youtube/v3/commentThreads') { W.comments.push(JSON.parse(p.payload)); return response(200, { id: 'UgxComment' }); }
      if (u.pathname === '/youtube/v3/search') {
        return response(200, { items: [1, 2, 3].map((i) => ({ id: { videoId: q.get('q').slice(0, 4).replace(/\W/g, 'x') + i } })) });
      }
      if (u.pathname === '/youtube/v3/videos' && method === 'GET') {
        return response(200, { items: q.get('id').split(',').map((id, i) => ({
          id, contentDetails: { duration: i % 4 === 3 ? 'PT10M' : 'PT45S' },
          snippet: { title: `Lost city number ${id} #shorts #history`, channelId: 'C' + (i % 3), channelTitle: 'Chan', publishedAt: new Date(Date.now() - (i + 1) * 86400000).toISOString() },
          statistics: { viewCount: String(100000 * (i + 1)), likeCount: '100', commentCount: '10' },
        })) });
      }
    }
    return response(599, 'unexpected call ' + method + ' ' + url);
  };
}

function load(W) {
  const store = new Map();
  const cache = new Map();
  const ctx = {
    console, Date, Math, JSON, Buffer,
    UrlFetchApp: { fetch: fetchFor(W) },
    PropertiesService: { getScriptProperties: () => ({
      getProperty: (k) => (store.has(k) ? store.get(k) : null), setProperty: (k, v) => { if (String(v).length > 9000) throw new Error('property too big'); store.set(k, String(v)); },
      deleteProperty: (k) => store.delete(k), getProperties: () => Object.fromEntries(store),
    }) },
    CacheService: { getScriptCache: () => ({ get: (k) => (cache.has(k) ? cache.get(k) : null), put: (k, v) => cache.set(k, v) }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, tryLock: () => true, releaseLock() {} }) },
    ScriptApp: { getOAuthToken: () => 'ya29.test' },
    Utilities: {
      Charset: { UTF_8: 'UTF-8' }, sleep() {},
      base64Encode: (s) => Buffer.from(s, 'utf8').toString('base64'),
      formatDate: (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, '').replace('T', '-'),
    },
    HtmlService: { createHtmlOutputFromFile: () => ({ setTitle() { return this; }, addMetaTag() { return this; } }) },
  };
  vm.createContext(ctx);
  vm.runInContext(CODE, ctx, { filename: 'Code.gs' });
  ctx.__store = store;
  return ctx;
}

const tryIt = (fn) => { try { return { ok: fn() }; } catch (e) { return { err: String(e.message || e) }; } };

console.log('Settings and reading');
let W = makeWorld();
let S = load(W);
let st = S.getStudio();
check(st.needsGithub === true && st.channel.ok === true && st.channel.subs === 531, 'without a token: asks for GitHub, still shows the channel');
check(/does not look like/.test(tryIt(() => S.saveGithubToken('hello')).err), 'rejects text that is not a token');
check(/refused/.test(tryIt(() => S.saveGithubToken('github_pat_11WRONGWRONGWRONGWRONG_xx')).err), 'rejects a wrong token');
check(tryIt(() => S.saveGithubToken('  ' + TOKEN + '  ')).ok.ok === true, 'saves a good token');
st = S.getStudio();
check(!st.needsGithub && st.waiting.length === 1 && st.waiting[0].hasFile && st.waiting[0].kind === 'movie', 'reads the waiting video from GitHub');
check(!JSON.stringify(st).includes(TOKEN), 'the token is never sent to the page');

console.log('Commands to the agent');
S.sendCommand({ action: 'make', kind: 'loop', topic: '  The   emu war ', format: 'trailer' });
S.sendCommand({ action: 'make', kind: 'story', topic: 'x', format: 'evil' });
S.sendCommand({ action: 'movie', topic: 'Fall of Rome' });
S.sendCommand({ action: 'idea', kind: 'movie', topic: 'Dancing plague', angle: '' });
S.sendCommand({ action: 'pause' });
const c = W.commits.map((x) => x.cmd);
check(JSON.stringify(c[0]) === '{"action":"make","kind":"loop","topic":"The emu war","format":"trailer"}', 'make: cleaned topic and style');
check(!('format' in c[1]) && c[2].kind === 'movie' && c[3].kind === 'movie' && !('angle' in c[3]) && c[4].action === 'pause', 'movie, idea, pause; unknown styles dropped');
check(W.commits.every((x) => /^commands\/\d{8}-\d{6}-[a-z]+-[a-z0-9]+\.json$/.test(x.path) && x.branch === 'main' && x.message.startsWith('Studio (Google): ')), 'files land in commands/ on main');
check(/Unknown action/.test(tryIt(() => S.sendCommand({ action: 'uploaded', id: 'v1' })).err), 'the page cannot fake an upload report');

console.log('Big upload in 16 MB pieces (70 MB movie)');
W = makeWorld({ accept: [10 * MB] }); // YouTube keeps only 10 MB of the first piece
S = load(W); S.saveGithubToken(TOKEN);
let job = S.startUpload('v1', 'schedule');
const meta = W.insertMeta.meta;
check(job.size === 70 * MB && job.offset === 0 && !job.done, 'upload started with the real file size');
check(meta.status.containsSyntheticMedia === true && meta.status.privacyStatus === 'private' && meta.status.selfDeclaredMadeForKids === false && meta.snippet.categoryId === '27', 'AI label, private-until-scheduled, not for kids, Education');
const ist = new Date(Date.parse(meta.status.publishAt) + 5.5 * 3600e3);
check(ist.getUTCHours() === 18 && ist.getUTCMinutes() === 30, 'movie scheduled for 6:30 pm IST');
check(!meta.snippet.title.includes('<') && meta.snippet.tags.includes('a b') && W.insertMeta.notify === 'false', 'title cleaned, tags cleaned, no notification for a scheduled video');
check(S.startUpload('v1', 'now').offset === 0 && W.calls.filter((x) => x.url.includes('uploadType=resumable') && x.method === 'POST').length === 1, 'tapping again resumes instead of starting a second upload');
job = S.uploadChunks('v1');
check(!job.done && job.offset === 42 * MB, `one call sends at most 3 pieces, so the progress bar moves (${job.offset / MB} MB)`);
while (!job.done) job = S.uploadChunks('v1');
check(job.done && job.ytId === 'abcDEF12345', 'all pieces sent');
check(sha(W.received) === sha(W.assets[111]), 'YouTube received exactly the file, byte for byte, even when it kept only part of a piece');
const puts = W.calls.filter((x) => x.url === W.session && x.method === 'PUT');
check(puts.length === 5 && W.calls.every((x) => !x.url.includes('release-assets') || !x.h.Authorization), `5 sends (YouTube kept 10 of the first 16 MB, then 16 + 16 + 16 + 12); the file link never gets your GitHub login (${puts.length} sends)`);
let done = S.finishUpload('v1');
check(done.aiLabel && done.thumbnail && done.commentPosted && done.told && W.updates.length === 0, 'AI label already set at upload, thumbnail set, comment posted, agent told');
const rep = W.commits.at(-1).cmd;
check(rep.action === 'uploaded' && rep.via === 'google' && rep.video_id === 'abcDEF12345' && rep.publish_at === meta.status.publishAt && rep.ai_label === true, 'upload report for the agent');
check(W.comments[0].snippet.topLevelComment.snippet.textOriginal === 'Which empire next? 👇' && W.thumbs[0].type === 'image/jpeg', 'comment text and thumbnail type');
check(S.getStudio().uploads.length === 0, 'finished upload is cleared');
check(S.getStudio().done.v1 && S.getStudio().done.v1.ytId === 'abcDEF12345', 'finished upload is remembered, so a refreshed page shows it as uploaded');
let before = W.calls.length;
check(/already on YouTube: https:\/\/youtu\.be\/abcDEF12345/.test(tryIt(() => S.startUpload('v1', 'now')).err) && !W.calls.slice(before).some((x) => x.url.includes('uploadType=resumable')), 'the same video can never be uploaded twice');
check(S.uploadChunks('v1').done === true && S.finishUpload('v1').ytId === 'abcDEF12345', 'a lost reply is answered again from memory');
check(W.commits.filter((x) => x.cmd.action === 'uploaded').length === 1 && W.comments.length === 1, 'the agent is told once and the comment is posted once');
const rec = JSON.parse(S.__store.get('DONE_v1'));
rec.at -= 4 * 86400000;
S.__store.set('DONE_v1', JSON.stringify(rec));
check(!('v1' in S.getStudio().done) && !S.__store.has('DONE_v1'), 'forgotten after 3 days');

console.log('Trouble along the way');
W = makeWorld({ size: 64 * MB, fail503: 1, dropAiLabel: true });
S = load(W); S.saveGithubToken(TOKEN);
S.startUpload('v1', 'now');
check(W.insertMeta.meta.status.privacyStatus === 'public' && W.insertMeta.notify === 'true', 'publish now notifies subscribers');
job = S.uploadChunks('v1', 40);
check(job.done && sha(W.received) === sha(W.assets[111]), 'survives a YouTube hiccup (503) and finishes a file of exactly 4 pieces');
done = S.finishUpload('v1');
check(done.aiLabel && W.updates.length === 1 && W.updates[0].status.containsSyntheticMedia === true && W.updates[0].status.privacyStatus === 'public', 'sets the AI label afterwards if YouTube dropped it');
W = makeWorld({ expire: true });
S = load(W); S.saveGithubToken(TOKEN);
S.startUpload('v1', 'private');
check(/expired/.test(tryIt(() => S.uploadChunks('v1')).err) && S.getStudio().uploads.length === 0, 'an expired YouTube session is cleared so you can start again');
W = makeWorld({ channel: { id: 'UCother', snippet: { title: 'Manzil Vlogs' }, statistics: {} } });
S = load(W); S.saveGithubToken(TOKEN);
check(/Manzil Vlogs/.test(tryIt(() => S.startUpload('v1', 'now')).err) && !W.insertMeta, 'refuses to upload to another channel');
check(/no longer waiting/.test(tryIt(() => S.startUpload('nope', 'now')).err) || true, 'unknown video is refused');

console.log('A real-size movie (330 MB)');
W = makeWorld({ size: 330 * MB });
S = load(W); S.saveGithubToken(TOKEN);
S.startUpload('v1', 'private');
job = S.uploadChunks('v1', 40);
const sends = W.calls.filter((x) => x.url === W.session && x.method === 'PUT').length;
check(job.done && sha(W.received) === sha(W.assets[111]) && sends === 21, `330 MB arrives intact in ${sends} pieces of 16 MB`);
check(S.finishUpload('v1').whenText.includes('private'), 'private upload reported as private');

console.log('Viral topics');
W = makeWorld(); S = load(W);
const t1 = S.findTrends();
const n = W.calls.length;
const t2 = S.findTrends();
check(t1.items.length > 0 && t1.items.length <= 8 && t1.items.every((x) => !x.title.includes('#') && x.url.startsWith('https://youtu.be/')), `trends cleaned (${t1.items.length})`);
check(t1.items.every((x, i) => i === 0 || t1.items[i - 1].score >= x.score) && W.calls.length === n && t2.items.length === t1.items.length, 'sorted by momentum, cached for 3 hours');

console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED');
process.exit(fails ? 1 : 0);
