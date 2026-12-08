// The floating button and the panel: story list, analysis view, viewers and history tabs.
(function (SI) {
  'use strict';

  const { h, clear, icon, fmt } = SI.dom;
  const t = SI.t;
  const { GROUPS } = SI.analysis;
  const AVAILABLE_SEC = SI.config.viewersAvailableSec;
  const STORIES_TTL_MS = 5 * 60 * 1000;

  const nowSec = () => Date.now() / 1000;

  function errMsg(e) {
    if (e && e.name === 'IgError') return e.message;
    return t('unexpectedError', { msg: e && e.message ? e.message : e });
  }

  function pageIsDark() {
    for (const el of [document.body, document.documentElement]) {
      if (!el) continue;
      const m = getComputedStyle(el).backgroundColor.match(/[\d.]+/g);
      if (!m || m.length < 3) continue;
      const [r, g, b, a = 1] = m.map(Number);
      if (a === 0) continue;
      return 0.2126 * r + 0.7152 * g + 0.0722 * b < 128;
    }
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  }

  class Panel {
    constructor(host) {
      this.host = host;
      this.root = host.attachShadow({ mode: 'closed' });
      try {
        const sheet = new CSSStyleSheet();
        sheet.replaceSync(SI.styles);
        this.root.adoptedStyleSheets = [sheet];
      } catch {
        this.root.append(h('style', { text: SI.styles })); // no constructable stylesheets
      }

      this.owner = null;
      this.account = null;
      this.active = null;          // active stories as last read from Instagram
      this.activeLoadedAt = 0;
      this.storiesLoading = false;
      this.storiesError = null;
      this.storiesNotice = null;
      this.view = 'stories';       // 'stories' | 'analysis' | 'viewers' | 'history'
      this.job = null;             // viewer download, running or just finished
      this.analysis = { pk: null, tab: GROUPS[0].id, query: '' };
      this.analysisRes = null;
      this.listEl = null;
      this.progressRefs = null;
      this.historyQuery = '';
      this.viewersQuery = '';
      this.viewersOpen = new Set(); // stories expanded in the viewers tab
      this.build();
    }

    build() {
      this.tabBtns = {
        stories: h('button', { class: 'tab', onclick: () => this.go('stories') }, t('tabStories')),
        viewers: h('button', { class: 'tab', onclick: () => this.go('viewers') }, t('tabViewers')),
        history: h('button', { class: 'tab', onclick: () => this.go('history') }, t('tabHistory')),
      };
      this.body = h('div', { class: 'body' });
      this.panel = h('section', { class: 'panel', hidden: true, role: 'dialog', 'aria-label': 'Story Viewers', tabindex: '-1' },
        h('header', { class: 'head' },
          h('div', { class: 'brand', text: 'Story Viewers' }),
          h('button', { class: 'icon-btn', title: t('close'), 'aria-label': t('closeLabel'), onclick: () => this.close() }, icon('close'))),
        h('nav', { class: 'tabs' }, this.tabBtns.stories, this.tabBtns.viewers, this.tabBtns.history),
        this.body);
      this.fab = h('button', { class: 'fab', title: 'Story Viewers', 'aria-label': t('openPanel'), onclick: () => this.toggle() }, icon('eye', 20));
      this.wrap = h('div', { class: 'si-root', 'data-theme': pageIsDark() ? 'dark' : 'light' }, this.fab, this.panel);
      this.root.append(this.wrap);

      // keys typed in the panel must not trigger Instagram's shortcuts
      for (const type of ['keydown', 'keyup', 'keypress']) this.host.addEventListener(type, (e) => e.stopPropagation());
      this.panel.addEventListener('keydown', (e) => { if (e.key === 'Escape') this.close(); });
    }

    toggle() {
      if (this.panel.hidden) this.open(); else this.close();
    }

    close() {
      this.panel.hidden = true;
      this.fab.classList.remove('on');
    }

    async open() {
      this.wrap.dataset.theme = pageIsDark() ? 'dark' : 'light';
      this.panel.hidden = false;
      this.fab.classList.add('on');
      this.panel.focus({ preventScroll: true });

      let owner = null;
      try { owner = SI.api.getMyUserId(); } catch { owner = null; }
      if (!owner) {
        this.owner = null;
        this.showOnly(SI.ui.notice('info', t('notLoggedIn')));
        return;
      }
      if (owner !== this.owner) {
        if (this.job && !this.job.finished) this.job.controller.abort();
        this.owner = owner;
        this.active = null;
        this.job = null;
        this.view = 'stories';
        this.historyQuery = '';
        this.viewersQuery = '';
        this.viewersOpen = new Set();
      }
      if (!(this.job && !this.job.finished)) {
        try {
          this.account = await SI.storage.load(owner); // re-read on every open to pick up other tabs' changes
        } catch (e) {
          this.showOnly(SI.ui.notice('error', t('storageReadError', { msg: errMsg(e) })));
          return;
        }
      }
      this.render();
      if (!this.active || Date.now() - this.activeLoadedAt > STORIES_TTL_MS) this.loadStories();
    }

    go(view) {
      if (!this.owner) return;
      this.view = view;
      this.storiesNotice = null;
      this.render();
    }

    showOnly(node) {
      clear(this.body).append(node);
    }

    render() {
      if (!this.owner || !this.account) return;
      this.tabBtns.stories.classList.toggle('on', this.view === 'stories' || this.view === 'analysis');
      this.tabBtns.viewers.classList.toggle('on', this.view === 'viewers');
      this.tabBtns.history.classList.toggle('on', this.view === 'history');
      clear(this.body);
      this.progressRefs = null;
      try {
        if (this.view === 'history') SI.ui.renderHistory(this, this.body);
        else if (this.view === 'viewers') SI.ui.renderViewers(this, this.body);
        else if (this.view === 'analysis') this.renderAnalysis();
        else this.renderStories();
      } catch (e) {
        console.error('[Story Viewers]', e);
        this.body.append(SI.ui.notice('error', errMsg(e)));
      }
    }

    // ---------------------------------------------------------------- stories
    async loadStories() {
      if (this.storiesLoading || !this.owner) return;
      const owner = this.owner;
      this.storiesLoading = true;
      this.storiesError = null;
      if (this.view === 'stories') this.render();
      try {
        const stories = await SI.api.getMyStories();
        if (owner !== this.owner) return;
        this.active = stories;
        this.activeLoadedAt = Date.now();
        this.account = await SI.storage.upsertStories(owner, stories);
      } catch (e) {
        this.storiesError = errMsg(e);
      } finally {
        this.storiesLoading = false;
        if (this.view === 'stories') this.render();
      }
    }

    // 'active' (online), 'expired' (offline but viewers still available) or 'archived'
    storyStatus(s, now) {
      const listed = Array.isArray(this.active);
      const isActive = listed && this.active.some((a) => a.pk === s.pk);
      if (s.expiringAt > now && (!listed || isActive)) return 'active';
      if (now < s.takenAt + AVAILABLE_SEC) return 'expired';
      return 'archived';
    }

    // active stories plus saved ones, newest first
    storyItems() {
      const now = nowSec();
      const map = new Map();
      for (const s of Object.values(this.account.stories)) map.set(s.pk, { ...s });
      for (const s of this.active || []) map.set(s.pk, { ...(map.get(s.pk) || {}), ...s });
      return [...map.values()]
        .map((s) => ({ ...s, status: this.storyStatus(s, now) }))
        .sort((a, b) => b.takenAt - a.takenAt);
    }

    findStory(pk) {
      return this.storyItems().find((s) => s.pk === pk) || null;
    }

    renderStories() {
      const items = this.storyItems();
      const activeCount = items.filter((s) => s.status === 'active').length;
      const label = this.storiesLoading ? t('loading') : t('storiesCount', { n: activeCount, total: items.length });

      this.body.append(h('div', { class: 'toolbar' },
        h('div', { class: 'muted small', text: label }),
        h('button', { class: 'btn ghost', disabled: this.storiesLoading, onclick: () => this.loadStories() }, icon('refresh', 16), t('refresh'))));
      if (this.storiesNotice) this.body.append(SI.ui.notice('warn', this.storiesNotice));
      if (this.storiesError) this.body.append(SI.ui.notice('error', this.storiesError));

      if (!items.length) {
        if (!this.storiesLoading) this.body.append(SI.ui.emptyState(t('noStories')));
        return;
      }
      const cards = h('div', { class: 'cards' });
      for (const s of items) cards.append(this.storyCard(s));
      this.body.append(cards);
    }

    thumb(s) {
      const placeholder = () => h('div', { class: 'thumb', 'aria-hidden': 'true' }, icon('image', 18));
      if (!s.thumbnail) return placeholder();
      const img = h('img', { class: 'thumb', src: s.thumbnail, alt: '', loading: 'lazy' });
      img.addEventListener('error', () => img.replaceWith(placeholder()), { once: true });
      return img;
    }

    storyCard(s) {
      const now = nowSec();
      const saved = (s.viewerPks || []).length;
      const canFetch = s.status !== 'archived';
      const running = !!(this.job && !this.job.finished && this.job.pk === s.pk);

      let statusText;
      if (s.status === 'active') statusText = t('statusActive', { when: fmt.relative(s.expiringAt) });
      else if (s.status === 'expired') statusText = t('statusExpired', { left: fmt.duration(s.takenAt + AVAILABLE_SEC - now) });
      else statusText = t('statusArchived');

      const meta = [t('views', { n: s.viewerCount ?? '?' })];
      if (saved) meta.push(t('saved', { n: saved }));
      if (s.lastFetchedAt) meta.push(t('analyzedAt', { when: fmt.relative(s.lastFetchedAt) }));

      let action = null;
      if (running) action = t('running');
      else if (canFetch) action = saved ? t('update') : t('analyze');
      else if (saved) action = t('open');

      const clickable = running || saved > 0 || canFetch;
      const openCard = () => this.openAnalysis(s.pk, canFetch && !saved);
      return h('div', {
        class: `card${clickable ? '' : ' static'}`,
        tabindex: clickable ? '0' : null,
        role: clickable ? 'button' : null,
        onclick: clickable ? openCard : null,
        onkeydown: clickable ? (e) => { if (e.key === 'Enter') openCard(); } : null,
      },
      this.thumb(s),
      h('div', { class: 'card-main' },
        h('div', { class: 'card-title', text: t('storyOf', { date: fmt.dateTime(s.takenAt) }) }),
        h('div', { class: `status ${s.status}`, text: statusText }),
        h('div', { class: 'muted small', text: meta.join(' · ') })),
      action
        ? h('button', {
          class: `btn${canFetch && !running ? ' primary' : ''}`,
          disabled: running,
          onclick: (e) => { e.stopPropagation(); this.openAnalysis(s.pk, canFetch); },
        }, action)
        : h('span', { class: 'muted small', text: t('notAnalyzed') }));
    }

    // ---------------------------------------------------------------- analysis
    openAnalysis(pk, fetch) {
      const running = this.job && !this.job.finished;
      if (fetch && running && this.job.pk !== pk) {
        this.view = 'stories';
        this.storiesNotice = t('busy');
        this.render();
        return;
      }
      this.storiesNotice = null;
      if (this.analysis.pk !== pk) this.analysis = { pk, tab: GROUPS[0].id, query: '' };
      this.view = 'analysis';
      if (fetch && !(running && this.job.pk === pk)) this.startJob(pk);
      this.render();
    }

    async startJob(pk) {
      const story = this.findStory(pk);
      const owner = this.owner;
      const job = {
        pk,
        controller: new AbortController(),
        n: 0,
        total: story && story.viewerCount != null ? story.viewerCount : null,
        wait: null,
        error: null,
        finished: false,
      };
      this.job = job;
      try {
        const res = await SI.api.getStoryViewers(pk, {
          signal: job.controller.signal,
          onProgress: (n, total) => {
            job.n = n;
            if (total != null) job.total = total;
            job.wait = null;
            this.updateProgress();
          },
          onWait: (sec, attempt, max) => {
            job.wait = t('waitNotice', { sec, attempt, max });
            this.updateProgress();
          },
        });
        if (owner === this.owner) this.account = await SI.storage.saveViewers(owner, story || { pk }, res.viewers, res.total);
      } catch (e) {
        job.error = e && e.name === 'AbortError' ? t('cancelled') : errMsg(e);
      } finally {
        job.finished = true;
        if (this.view === 'stories' || (this.view === 'analysis' && this.analysis.pk === pk)) this.render();
      }
    }

    updateProgress() {
      const r = this.progressRefs;
      const job = this.job;
      if (!r || !job || r.pk !== job.pk) return;
      r.text.textContent = job.total ? t('progress', { n: job.n, total: job.total }) : String(job.n);
      r.bar.style.width = job.total ? `${Math.min(100, Math.round((job.n / job.total) * 100))}%` : (job.n ? '50%' : '5%');
      r.wait.textContent = job.wait || '';
      r.wait.hidden = !job.wait;
    }

    renderAnalysis() {
      const pk = this.analysis.pk;
      const story = this.findStory(pk);
      const job = this.job && this.job.pk === pk ? this.job : null;
      const canFetch = !!story && story.status !== 'archived';

      this.body.append(h('div', { class: 'toolbar' },
        h('button', { class: 'btn ghost', onclick: () => this.go('stories') }, icon('back', 16), t('tabStories')),
        story ? h('div', { class: 'muted small', text: t('storyOf', { date: fmt.dateTime(story.takenAt) }) }) : null));

      if (job && !job.finished) {
        const text = h('div');
        const bar = h('span');
        const wait = h('div', { class: 'notice warn', hidden: true });
        this.body.append(h('div', { class: 'progress-box' },
          text,
          h('div', { class: 'progress', role: 'progressbar' }, bar),
          wait,
          h('div', {}, h('button', { class: 'btn', onclick: () => job.controller.abort() }, t('cancel')))));
        this.progressRefs = { pk, text, bar, wait };
        this.updateProgress();
        return;
      }

      if (job && job.error) {
        this.body.append(SI.ui.notice('error', job.error,
          canFetch ? h('button', { class: 'btn small', onclick: () => this.openAnalysis(pk, true) }, t('retry')) : null));
      }

      const viewers = SI.storage.viewersOf(this.account, pk);
      if (!viewers.length) {
        this.body.append(SI.ui.emptyState(canFetch ? t('noViewersYet') : t('tooLate')));
        if (canFetch && !(job && job.error)) {
          this.body.append(h('div', { style: { textAlign: 'center' } },
            h('button', { class: 'btn primary', onclick: () => this.openAnalysis(pk, true) }, t('analyze'))));
        }
        return;
      }

      const saved = this.account.stories[pk] || {};
      const res = SI.analysis.groups(viewers);
      this.analysisRes = res;

      const info = [h('strong', { text: String(viewers.length) }), ` ${t('viewers', { n: viewers.length })}`];
      if (saved.totalReported && saved.totalReported > viewers.length) info.push(t('outOf', { total: saved.totalReported }));
      this.body.append(h('div', { class: 'summary' },
        h('span', {}, info),
        canFetch ? h('button', { class: 'btn ghost small', onclick: () => this.openAnalysis(pk, true) }, icon('refresh', 14), t('update')) : null));

      const seg = h('div', { class: 'seg', role: 'tablist' });
      for (const g of GROUPS) {
        const on = g.id === this.analysis.tab;
        seg.append(h('button', {
          class: on ? 'on' : '',
          role: 'tab',
          'aria-selected': String(on),
          onclick: () => { this.analysis.tab = g.id; this.render(); },
        }, t(g.id), h('span', { class: 'seg-count', text: String(res[g.id].length) })));
      }
      const group = GROUPS.find((g) => g.id === this.analysis.tab) || GROUPS[0];

      this.listEl = h('div', { class: 'list' });
      this.body.append(
        seg,
        h('div', { class: 'group-desc', text: t(`${group.id}Desc`) }),
        h('div', { class: 'tools' },
          SI.ui.searchBox(this.analysis.query, (v) => { this.analysis.query = v; this.renderAnalysisList(); }),
          SI.ui.csvButton(() => this.exportAnalysis(story, group))),
        this.listEl);
      if (res.unknown.length) this.body.append(SI.ui.notice('info', t('unknown', { n: res.unknown.length })));
      this.renderAnalysisList();
    }

    visibleAnalysisUsers() {
      const all = (this.analysisRes && this.analysisRes[this.analysis.tab]) || [];
      const q = SI.ui.norm(this.analysis.query);
      return q ? all.filter((u) => SI.ui.matches(u, q)) : all;
    }

    renderAnalysisList() {
      if (!this.listEl) return;
      const users = this.visibleAnalysisUsers();
      clear(this.listEl);
      if (!users.length) {
        this.listEl.append(SI.ui.emptyState(this.analysis.query ? t('noResults') : t('nobody')));
        return;
      }
      SI.ui.appendRows(this.listEl, users, (u) => SI.ui.userRow(u));
    }

    exportAnalysis(story, group) {
      const when = story ? fmt.fileDate(story.takenAt) : 'story';
      SI.csv.download(`story-viewers_${when}_${group.id}.csv`, SI.csv.toCsv(SI.ui.USER_COLUMNS, this.visibleAnalysisUsers()));
    }
  }

  SI.ui.Panel = Panel;
})(globalThis.StoryInsights = globalThis.StoryInsights || {});
