// Fake google.script.run for testing Index.html outside Apps Script.
(() => {
  const cfg = Object.assign({ token: true, channelOk: true, failChunkOnce: false, busyOnce: false, pausedJob: false, agentSlow: false }, window.__cfg || {});
  let saved = {};
  try { saved = JSON.parse(window.name || '{}').mockDone || {}; } catch (e) { saved = {}; }
  const calls = [];
  window.__calls = calls;
  const MBy = 1048576, CH = 16 * MBy;
  const st = {
    token: cfg.token,
    paused: false,
    jobs: {},
    done: saved,
    waiting: [
      { id: 'story-20261202-a1', kind: 'story', title: 'The Emperor Who Declared War on the Sea 🌊 #shorts', seconds: 52, made: new Date(Date.now() - 3 * 3600e3).toISOString(),
        description: 'Caligula ordered his legions to attack the ocean.\n\n#history #shorts #rome', tags: ['history', 'roman empire', 'caligula'], comment: 'Would you have obeyed this order? 👇', hasFile: true },
      { id: 'movie-20261201-b2', kind: 'movie', title: 'The Lost City Under the Sea: Dwarka, 15-Minute History Movie', seconds: 905, made: new Date(Date.now() - 26 * 3600e3).toISOString(),
        description: 'A 15-minute journey into the legend of Dwarka.', tags: ['dwarka', 'indian history'], comment: 'Which lost city should we explore next?', hasFile: true, size: 330 * MBy },
      { id: 'loop-20261130-c3', kind: 'loop', title: 'The Mammoth That Outlived the Pyramids', seconds: 9, made: new Date(Date.now() - 50 * 3600e3).toISOString(),
        description: 'Woolly mammoths on Wrangel Island lived until 4,000 years ago.', tags: [], comment: '', hasFile: false },
    ],
  };
  if (cfg.pausedJob) st.jobs['movie-20261201-b2'] = { id: 'movie-20261201-b2', title: st.waiting[1].title, size: 330 * MBy, offset: 9 * CH, ytId: '', whenText: 'is live now' };
  let failed = false, busied = false;
  const pub = (j) => ({ id: j.id, title: j.title, size: j.size, offset: j.offset, done: !!j.ytId, ytId: j.ytId || '', whenText: j.whenText });
  const server = {
    getStudio() {
      const out = { needsGithub: !st.token, daysLeft: 61, uploads: Object.keys(st.jobs).map((k) => pub(st.jobs[k])), done: st.done,
        channel: cfg.channelOk ? { ok: true, id: 'UC8eZyrH9ANRhpPFGDLL6OLQ', name: 'History with Me', subs: 312, views: 48210, videos: 64 }
          : { ok: false, id: 'UCxxxx', name: 'Manzil Personal', subs: 3, views: 10, videos: 1 } };
      if (!st.token) return out;
      Object.assign(out, {
        updated: new Date(Date.now() - 7 * 60e3).toISOString(),
        agent: { paused: st.paused, free_video: true, paid_key: false, schedule: { shorts: 'daily 2:11 pm IST' } },
        budget: { spent: 2.4, cap: 10 },
        runs: { story: { ok: true, at: new Date(Date.now() - 3 * 3600e3).toISOString(), title: 'The Emperor Who Declared War on the Sea' },
                movie: { ok: false, at: new Date(Date.now() - 30 * 3600e3).toISOString(), error: 'Free daily video allowance used up. It works again after 1:30 pm IST.' } },
        ideas: { story: [{ topic: 'Why Napoleon was not actually short' }, { topic: 'The dancing plague of 1518', series: 'Weird history' }],
                 loop: [{ topic: 'A day in Pompeii, frozen' }], movie: [{ topic: 'The rise and fall of the Mughal Empire' }] },
        waiting: st.waiting.map((w) => Object.assign({}, w)),
        recent: [{ title: 'Cleopatra lived closer to the Moon landing than the pyramids', status: 'published', videoId: 'dQw4w9WgXcQ', kind: 'story' }],
      });
      return out;
    },
    saveGithubToken(t) {
      if (!/^(github_pat_|ghp_)[A-Za-z0-9_]{20,}$/.test(String(t))) throw new Error('That does not look like a GitHub token. It starts with github_pat_');
      st.token = true; return { ok: true };
    },
    forgetGithubToken() { st.token = false; return { ok: true }; },
    sendCommand(cmd) {
      if (!st.token) throw new Error('NEEDS_GITHUB: Add your GitHub token in ⚙️ Settings first.');
      if (cmd.action === 'pause') st.paused = true;
      if (cmd.action === 'resume') st.paused = false;
      if (cmd.action === 'discard') st.waiting = st.waiting.filter((w) => w.id !== cmd.id);
      return { ok: true, file: 'commands/x-' + cmd.action + '.json' };
    },
    findTrends(fresh) {
      return { scannedAt: new Date().toISOString(), items: [
        { title: 'The Roman soldier who refused to die', channel: 'X', views: 2400000, viewsPerDay: 310000, outlier: 48.2, ageDays: 8, url: 'https://youtu.be/aaaaaaaaaaa' },
        { title: 'Why Vikings never wore horned helmets', channel: 'Y', views: 880000, viewsPerDay: 95000, outlier: 12.5, ageDays: 9, url: 'https://youtu.be/bbbbbbbbbbb' },
      ] };
    },
    startUpload(id, when) {
      if (!cfg.channelOk) throw new Error('This Google account’s channel is “Manzil Personal”, not History with Me.');
      if (st.jobs[id]) return pub(st.jobs[id]);
      if (st.done[id]) throw new Error('This video is already on YouTube: ' + st.done[id].url);
      const v = st.waiting.filter((w) => w.id === id)[0];
      if (!v) throw new Error('That video is no longer waiting. Refresh the Studio.');
      const whenText = when === 'schedule' ? 'goes live 2 Dec, 6:30 pm IST' : when === 'now' ? 'is live now' : 'is uploaded as private (publish it in YouTube Studio)';
      st.jobs[id] = { id, title: v.title, size: v.size || 21 * MBy, offset: 0, ytId: '', whenText };
      return pub(st.jobs[id]);
    },
    uploadChunks(id, n) {
      const j = st.jobs[id];
      if (!j) throw new Error('No upload is running for that video. Tap Upload again.');
      if (cfg.busyOnce && !busied) { busied = true; return Object.assign(pub(j), { busy: true }); }
      if (cfg.failChunkOnce && !failed && j.offset > 3 * CH) { failed = true; throw new Error('Exception: Address unavailable: https://www.googleapis.com/upload/youtube/v3/videos'); }
      for (let i = 0; i < n && !j.ytId; i++) { j.offset = Math.min(j.offset + CH, j.size); if (j.offset >= j.size) j.ytId = 'AbCdEfGhIjK'; }
      return pub(j);
    },
    finishUpload(id) {
      const j = st.jobs[id];
      if (!j || !j.ytId) throw new Error('That upload is not finished yet.');
      delete st.jobs[id];
      if (!cfg.agentSlow) st.waiting = st.waiting.filter((w) => w.id !== id);
      const r = { id, ytId: j.ytId, url: 'https://youtu.be/' + j.ytId, studio: 'https://studio.youtube.com/video/' + j.ytId + '/edit', title: j.title, whenText: j.whenText,
        aiLabel: true, thumbnail: true, commentPosted: true, comment: 'x', told: true, notes: [] };
      st.done[id] = r;
      window.name = JSON.stringify({ mockDone: st.done });
      return r;
    },
    cancelUpload(id) { delete st.jobs[id]; return { ok: true }; },
  };
  function runner(ok, fail) {
    const r = { withSuccessHandler: (f) => runner(f, fail), withFailureHandler: (f) => runner(ok, f) };
    Object.keys(server).forEach((name) => {
      r[name] = function () {
        const args = Array.prototype.slice.call(arguments);
        args.forEach((a) => { if (a === undefined || typeof a === 'function' || a instanceof Date) throw new Error('Illegal arg to ' + name); });
        calls.push([name, JSON.parse(JSON.stringify(args))]);
        setTimeout(() => {
          let v;
          try { v = server[name].apply(null, args); } catch (e) { if (fail) fail(new Error(e.message)); return; }
          if (ok) ok(v === undefined ? null : JSON.parse(JSON.stringify(v)));
        }, 80);
      };
    });
    return r;
  }
  window.google = { script: { run: runner(null, null) } };
})();
