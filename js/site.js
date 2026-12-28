(() => {
  'use strict';

  const countries = [
    ['RW','Rwanda'],['US','United States'],['GB','United Kingdom'],['CA','Canada'],
    ['AU','Australia'],['DE','Germany'],['FR','France'],['ES','Spain'],['IT','Italy'],
    ['BE','Belgium'],['BR','Brazil'],['MX','Mexico'],['AR','Argentina'],['CO','Colombia'],
    ['ZA','South Africa'],['EG','Egypt'],['NG','Nigeria'],['GH','Ghana'],['KE','Kenya'],
    ['ET','Ethiopia'],['TZ','Tanzania'],['IN','India'],['PK','Pakistan'],['ID','Indonesia'],
    ['JP','Japan'],['KR','South Korea'],['RU','Russia'],['SA','Saudi Arabia'],
    ['TR','Türkiye'],['TH','Thailand'],['VN','Vietnam'],['HK','Hong Kong']
  ];

  const platforms = ['Google Search','YouTube','X / Twitter','Facebook'];
  const categories = ['All sections','News','Sports','Music','Movies','Technology'];

  const ITEMS_PER_PAGE = 12;

  const pageParams = new URLSearchParams(location.search);
  const editionParam = pageParams.get('edition');
  const hasEditionParam = countries.some(([code]) => code === editionParam);

  const initialCountry = hasEditionParam ? editionParam : 'US';

  const initialCategory = categories.includes(pageParams.get('category'))
    ? pageParams.get('category')
    : 'All sections';

  const navHome = 'index.html#top';
  const navCategory = category =>
    `index.html?edition=${encodeURIComponent(initialCountry)}&category=${encodeURIComponent(category)}#${category === 'All sections' ? 'top' : 'live-stream'}`;

  const state = {
    country: initialCountry,
    platform: initialCategory === 'Technology' ? 'YouTube' : 'Google Search',
    category: initialCategory,
    activeVideoId: null,
    featuredVideoId: null,
    tvMode: pageParams.get('tv') === '1' || pageParams.get('tv') === 'true',
    tvUsedFullscreen: false,
    preTvPlatform: null,
    preTvCategory: null,
    mobileLoadingMore: false
  };

  let trendData = null;
  let feedQueue = [];
  let feedPage = 0;
  let searchQuery = '';
  let lastUpdate = '';
  let googleDays = [];
  let googleDayIndex = 0;
  let selectionVersion = 0;
  let toastTimer = null;
  let tvClockTimer = null;

  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({
    '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
  }[c]));

  const byId = id => document.getElementById(id);
  const setText = (id, text) => {
    const el = byId(id);
    if (el) el.textContent = text;
  };

  const isValidVideoId = id => /^[\w-]{11}$/.test(String(id || ''));
  const isMobileViewport = () => window.matchMedia('(max-width: 760px)').matches;

  /* ------------------------------------------------------------------
     Helpers: compact numbers + source labels
     ------------------------------------------------------------------ */
  function formatCompactCount(value) {
    if (value === null || value === undefined || value === '') return '—';
    if (typeof value === 'string') {
      const trimmed = value.trim();
      if (!trimmed) return '—';
      if (/[a-zA-Z+]/.test(trimmed)) return trimmed;
      const numeric = Number(trimmed.replace(/,/g, ''));
      if (!Number.isFinite(numeric)) return trimmed;
      value = numeric;
    }
    const num = Number(value);
    if (!Number.isFinite(num)) return '—';
    if (num >= 1e6) return `${(num / 1e6).toFixed(1).replace(/\.0$/, '')}M`;
    if (num >= 1e3) return `${(num / 1e3).toFixed(1).replace(/\.0$/, '')}K`;
    return String(num);
  }

  function sourceLabelFor(item) {
    if (item.kind === 'video') return item.channel || 'YouTube';
    if (item.kind === 'x') return 'X Trends';
    return item.news?.[0]?.source || 'Google Trends';
  }

  function sourceHandleFor(item) {
    const label = sourceLabelFor(item);
    return '@' + String(label).toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 22);
  }

  function sourceInitials(label) {
    const clean = String(label || '').replace(/[^A-Za-z0-9 ]/g, ' ').trim();
    if (!clean) return 'WS';
    const parts = clean.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return clean.slice(0, 2).toUpperCase();
  }

  function statLabelFor(item) {
    if (item.kind === 'video') {
      const views = Number(item.views || 0);
      return views > 0 ? formatCompactCount(views) : 'Video';
    }
    if (item.kind === 'x') {
      return item.tweetCount ? formatCompactCount(item.tweetCount) : 'Trend';
    }
    return formatCompactCount(item.traffic || '');
  }

  /* ------------------------------------------------------------------
     Earth "O" SVG
     ------------------------------------------------------------------ */
  function earthSvg(prefix = 'e') {
    const tile = `
      <g fill="url(#${prefix}-l)" opacity=".95">
        <path d="M8 22c5-5 13-5 18-1s7 6 5 11-6 8-12 8-10-2-12-6-2-7 1-12z"/>
        <path d="M38 30c6-4 13-3 17 2s4 9 1 14-8 7-13 5-8-4-9-9-1-9 4-12z"/>
        <path d="M46 12c3-2 7-1 8 2s0 6-3 7-6 0-7-3 0-5 2-6z"/>
        <path d="M12 47c4-3 10-2 14 1s6 6 3 9-8 3-12 1-7-4-7-7 1-3 2-4z"/>
      </g>
    `;

    return `
      <svg class="earth-svg" viewBox="0 0 64 64" aria-hidden="true" focusable="false">
        <defs>
          <radialGradient id="${prefix}-o" cx="35%" cy="30%" r="78%">
            <stop offset="0%" stop-color="#7fe3ff"/>
            <stop offset="42%" stop-color="#29a3f2"/>
            <stop offset="100%" stop-color="#0a3a8a"/>
          </radialGradient>
          <linearGradient id="${prefix}-l" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#9cf07a"/>
            <stop offset="100%" stop-color="#1f8a55"/>
          </linearGradient>
          <radialGradient id="${prefix}-s" cx="50%" cy="45%" r="55%">
            <stop offset="65%" stop-color="rgba(0,0,0,0)"/>
            <stop offset="100%" stop-color="rgba(0,10,30,.55)"/>
          </radialGradient>
          <clipPath id="${prefix}-c"><circle cx="32" cy="32" r="30"/></clipPath>
        </defs>

        <circle cx="32" cy="32" r="30" fill="url(#${prefix}-o)"/>

        <g clip-path="url(#${prefix}-c)">
          <g class="earth-map">
            ${tile}
            <g transform="translate(64 0)">${tile}</g>
          </g>
          <path d="M18 15c8-4 18-4 26 1" fill="none" stroke="rgba(255,255,255,.35)" stroke-width="2" stroke-linecap="round"/>
          <circle cx="32" cy="32" r="30" fill="url(#${prefix}-s)"/>
        </g>

        <circle cx="32" cy="32" r="30" fill="none" stroke="rgba(255,255,255,.4)" stroke-width="1.2"/>
        <ellipse cx="21" cy="19" rx="10" ry="6" fill="rgba(255,255,255,.35)" transform="rotate(-28 21 19)"/>
      </svg>
    `;
  }

  /* ------------------------------------------------------------------
     Toast / copy
     ------------------------------------------------------------------ */
  function showToast(message) {
    let toast = document.querySelector('.ws-toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.className = 'ws-toast';
      document.body.appendChild(toast);
    }
    toast.textContent = message;
    toast.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('is-visible'), 2200);
  }

  async function copyText(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {}

    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }

  const select = (id, options, selected) => `
    <label class="sr-only" for="${id}">${id.replaceAll('-', ' ')}</label>
    <select id="${id}" class="filter-control" title="Choose country">
      ${options.map(option => {
        const value = Array.isArray(option) ? option[0] : option;
        const text = Array.isArray(option) ? option[1] : option;
        return `<option value="${value}" ${value === selected ? 'selected' : ''}>${text}</option>`;
      }).join('')}
    </select>
  `;

  document.getElementById('app').innerHTML = `
    <div class="page">
      <div class="topline">
        <span id="today"></span>
        <span class="topline-right">
          <span class="tv-clock-wrap" aria-live="off">
            <span class="tv-live-tag"><i class="live-dot"></i> TV · ON AIR</span>
            <span id="tv-clock">00:00:00</span>
          </span>
          <span class="topline-live"><i class="live-dot"></i> Live trend desk</span>
        </span>
      </div>

      <button id="tv-exit-floating" class="tv-exit-floating" type="button">
        Exit TV
      </button>

      <header class="masthead">
        <a class="brand" href="index.html" aria-label="World Signal home">
          W<span class="brand-earth" aria-hidden="true">${earthSvg('b')}</span>RLD <em>SIGNAL</em>
        </a>

        <div class="masthead-actions">
          <div class="top-country">
            ${select('country-filter', countries, state.country)}
          </div>

          <form class="search-form masthead-search" id="search-form" role="search">
            <input class="search-input" id="search-input" type="search"
                   placeholder="Search trends, videos and headlines…"
                   autocomplete="off" aria-label="Search loaded trends">
            <button class="search-submit" type="submit">Search</button>
            <button class="search-clear" id="search-clear" type="button" hidden>Clear</button>
          </form>

          <button id="tv-toggle" class="tv-toggle" type="button" aria-pressed="false" title="Toggle TV Mode (T)">
            <span class="tv-toggle-icon" aria-hidden="true">📺</span>
            <span class="tv-toggle-label">TV Mode</span>
          </button>
        </div>
      </header>

      <div class="control-bar">
        <nav class="nav" aria-label="Sections">
          <a class="${initialCategory === 'All sections' ? 'active' : ''}" href="${navHome}" data-category="All sections">HOME</a>
          <a class="${initialCategory === 'News' ? 'active' : ''}" href="${navCategory('News')}" data-category="News">WORLD</a>
          <a class="${initialCategory === 'Sports' ? 'active' : ''}" href="${navCategory('Sports')}" data-category="Sports">SPORT</a>
          <a class="${initialCategory === 'Music' ? 'active' : ''}" href="${navCategory('Music')}" data-category="Music">CULTURE</a>
          <a class="${initialCategory === 'Technology' ? 'active' : ''}" href="${navCategory('Technology')}" data-category="Technology">TECHNOLOGY</a>
        </nav>

        <div class="controls">
          <div class="platforms" role="group" aria-label="Choose platform">
            <button class="platform" type="button" data-platform="Google Search">Google</button>
            <button class="platform" type="button" data-platform="YouTube">YouTube</button>
            <button class="platform" type="button" data-platform="X / Twitter" aria-label="X / Twitter">X</button>
            <button class="platform" type="button" data-platform="Facebook">Facebook</button>
          </div>
        </div>
      </div>

      <main class="layout" id="top">
        <section class="lead-column" aria-label="Top video">
          <article class="lead">
            <div class="lead-video" id="lead-video" hidden></div>
            <svg class="lead-art" viewBox="0 0 500 330" role="img"
                 aria-label="Illustrated globe with rising trend signals">
              <defs>
                <radialGradient id="glow">
                  <stop stop-color="#88e7bd" stop-opacity=".7"/>
                  <stop offset="1" stop-color="#88e7bd" stop-opacity="0"/>
                </radialGradient>
              </defs>
              <ellipse cx="260" cy="166" rx="217" ry="132" fill="#102c37" stroke="#9ac5b0" stroke-opacity=".65"/>
              <ellipse cx="260" cy="166" rx="157" ry="132" fill="none" stroke="#9ac5b0" stroke-opacity=".36"/>
              <ellipse cx="260" cy="166" rx="75" ry="132" fill="none" stroke="#9ac5b0" stroke-opacity=".36"/>
              <path d="M45 166h430M66 110h387M66 221h387" stroke="#9ac5b0" stroke-opacity=".3"/>
              <path d="M88 120l28-29 45-7 22 16 31-4 16 24-10 22-22 4-18 24-25 7-18 28-17-17-9-27-26-13zm143 59 28 2 17 17-2 30-15 25-12 29-16 15-8-26-11-34-11-29zM261 101l28-21 43 10 29 20 41-2 24 24-10 16-23 3-13 18-26-4-22-17-27-2-15 12-15-17-24 1zM300 180l31-8 28 17 12 28-13 29-12 36-15 13-16-37-20-22-14-30z"
                    fill="#397566" stroke="#91c9a8"/>
              <circle cx="327" cy="201" r="80" fill="url(#glow)"/>
              <circle cx="327" cy="201" r="6" fill="#b6f3d3"/>
              <circle cx="327" cy="201" r="20" fill="none" stroke="#b6f3d3"/>
            </svg>
          </article>
        </section>

        <aside class="trend-panel" aria-label="Live trends">
          <div class="panel-title">
            <i class="live-dot"></i>
            <span class="eyebrow">LIVE TRENDS</span>
            <a class="subtle" id="source-link" href="https://trends.google.com/trending?geo=US" target="_blank" rel="noreferrer">OPEN SOURCE ↗</a>
          </div>
          <h2 class="panel-heading">Top <span id="panel-kind">searches</span> in <span id="country-heading">United States</span></h2>
          <p class="panel-desc" id="panel-desc">Google Trends · Trending Now</p>

          <div class="list-head">
            <span id="table-label">TRENDING QUERY</span>
            <span id="volume-label">SEARCHES</span>
            <span>TYPE</span>
            <span>UPDATED</span>
          </div>
          <div id="trend-list" aria-live="polite"></div>

          <div class="trend-bottom">
            <span id="result-count">Loading live trends…</span>
            <button type="button" id="refresh-trends" aria-label="Fetch the latest published trend feed">FETCH LATEST ↻</button>
          </div>

          <section class="region">
            <div class="region-head">
              <strong>REGION PULSE</strong>
              <a id="country-source-link" href="https://trends.google.com/trending?geo=US" target="_blank" rel="noreferrer">EXPLORE MAP →</a>
            </div>
            <div class="region-body">
              <div class="globe" aria-hidden="true">🌍</div>
              <div class="region-copy">
                <strong id="region-label">Google Trends</strong>
                <span id="region-detail">Fetching the latest country trends</span>
              </div>
              <span class="region-rise" id="feed-state">LIVE</span>
            </div>
          </section>

          <p class="source-note" id="source-note">
            Google Trends Trending Now feed. Approximate traffic is supplied by Google.
            Social platforms may require official embeds or API credentials.
          </p>
        </aside>
      </main>

      <section class="more-feed" id="live-stream" aria-label="More live trends">
        <div class="more-feed-head">
          <div>
            <span class="eyebrow">THE LIVE STREAM</span>
            <h2 id="stream-heading">More from <span id="stream-country">United States</span></h2>
            <p id="stream-description">Magazine-style stories · search and browse twelve items at a time.</p>
          </div>
          <span class="feed-live-mark"><i class="live-dot"></i> PAGED FEED · 12 ITEMS</span>
        </div>

        <div id="feed-stream" class="feed-stream"></div>

        <nav class="feed-pagination" aria-label="Feed pages">
          <button id="feed-prev" type="button" disabled>← Previous</button>
          <span id="feed-page" aria-live="polite">Loading latest feed…</span>
          <button id="feed-next" type="button" disabled>Next →</button>
        </nav>
      </section>

      <footer class="footer">
        <span>WORLD SIGNAL · A WORLD IN MOTION</span>
        <span>ABOUT · METHODOLOGY · CONTACT</span>
      </footer>
    </div>
  `;

  const countryName = code =>
    countries.find(([c]) => c === code)?.[1] || 'United States';

  const countryFeed = () => trendData?.countries?.[state.country];
  const countText = value => new Intl.NumberFormat().format(Number(value) || 0);
  const youtubeThumbnail = id =>
    `https://i.ytimg.com/vi/${encodeURIComponent(id)}/maxresdefault.jpg`;

  /* ------------------------------------------------------------------
     Image resolution
     ------------------------------------------------------------------ */
  const BLANK_IMG = 'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%221%22 height=%221%22/%3E';
  const IMAGE_CACHE_KEY = 'ws-wiki-images-v3';
  const imageMem = new Map();
  const imageMisses = new Map();
  let storedImages = {};

  try {
    storedImages = JSON.parse(localStorage.getItem(IMAGE_CACHE_KEY) || '{}') || {};
  } catch {}

  let persistTimer = null;
  function persistImages() {
    clearTimeout(persistTimer);
    persistTimer = setTimeout(() => {
      try { localStorage.setItem(IMAGE_CACHE_KEY, JSON.stringify(storedImages)); } catch {}
    }, 400);
  }

  function normalizeKey(value) {
    return String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  }

  function hueFor(text) {
    let h = 0;
    const s = String(text || '');
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 360;
    return h;
  }

  function isProbablyLowRes(url) {
    if (!url) return true;
    if (/gstatic|googleusercontent|encrypted-tbn/i.test(url)) return true;
    if (/[?&](?:w|width)=(\d{2,3})(?:&|$)/i.test(url)) return true;
    return false;
  }

  function wikiQueryFromTitle(title) {
    return String(title || '')
      .replace(/[_\-–—]+/g, ' ')
      .replace(/[#"'“”‘’]+/g, ' ')
      .replace(/\b(weather|today|live|news|update|updates|trending|trend|stream|streaming|score|scores|vs|match|game|full|movie|trailer|official|video|lyrics|highlights|result|results)\b/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  async function wikiImage(title) {
    const key = normalizeKey(title);
    if (!key) return '';

    if (imageMem.has(key)) return imageMem.get(key);

    const cached = storedImages[key];
    if (cached?.url && Date.now() - cached.at < 1000 * 60 * 60 * 24 * 7) {
      imageMem.set(key, cached.url);
      return cached.url;
    }

    if (imageMisses.has(key) && Date.now() - imageMisses.get(key) < 1000 * 60 * 60) {
      return '';
    }

    const query = wikiQueryFromTitle(title) || title;
    const endpoint = `https://en.wikipedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrsearch=${encodeURIComponent(query)}&gsrlimit=1&prop=pageimages&piprop=thumbnail&pithumbsize=800&pilicense=any`;

    try {
      const response = await fetch(endpoint);
      if (!response.ok) throw new Error('Wikipedia request failed');
      const data = await response.json();
      const pages = data?.query?.pages ? Object.values(data.query.pages) : [];
      const page = pages.find(item => item.thumbnail?.source);
      const url = page?.thumbnail?.source || '';

      if (url) {
        imageMem.set(key, url);
        storedImages[key] = { url, at: Date.now() };
        persistImages();
        return url;
      }
    } catch {}

    imageMisses.set(key, Date.now());
    return '';
  }

  function hydrateImages(root = document) {
    root.querySelectorAll('[data-wiki]').forEach(async el => {
      if (el.dataset.wikiBusy) return;
      el.dataset.wikiBusy = '1';

      const title = el.dataset.wiki;
      const alt = el.dataset.wikiAlt || '';

      let url = await wikiImage(title);

      if (!url && alt) url = await wikiImage(alt);
      if (!url && alt) url = await wikiImage(alt.split(/\s+/).slice(0, 5).join(' '));

      if (url) {
        if (el.tagName === 'IMG') {
          el.src = url;
          el.closest('.card-media')?.classList.remove('is-fallback');
        } else {
          el.style.backgroundImage = `url("${url}")`;
          el.classList.add('has-photo');
        }
      } else if (el.tagName === 'IMG') {
        el.closest('.card-media')?.classList.add('is-fallback');
        el.remove();
      } else {
        el.classList.add('no-photo');
      }
    });
  }

  /* ------------------------------------------------------------------
     Helpers
     ------------------------------------------------------------------ */
  function itemTime(item) {
    const value = item.kind === 'video'
      ? item.publishedAt
      : item.started || item.capturedAt;
    const date = value ? new Date(value) : null;
    return date && !Number.isNaN(date.valueOf())
      ? date.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
      : 'Recent';
  }

  function filtered(items) {
    return items.filter(item => {
      if (state.category === 'All sections') return true;
      const category = String(item.category || '').toLowerCase();
      if (state.category === 'Technology' && item.kind === 'video') {
        return /tech|science|education/i.test(category);
      }
      return category === state.category.toLowerCase();
    });
  }

  function searchableText(item) {
    return normalizeKey([
      item.title,
      item.channel,
      item.category,
      item.body,
      item.traffic,
      item.kind,
      ...(item.news || []).map(story => `${story.title || ''} ${story.source || ''}`)
    ].join(' '));
  }

  function visibleFeed() {
    if (!searchQuery) return feedQueue;
    const query = normalizeKey(searchQuery);
    return feedQueue.filter(item => searchableText(item).includes(query));
  }

  function applySearch(value) {
    searchQuery = String(value || '').trim();
    feedPage = 0;

    const clear = byId('search-clear');
    if (clear) clear.hidden = !searchQuery;

    renderCompact(visibleFeed());
    renderFeedPage();
    updateResultCount();
  }

  /* ------------------------------------------------------------------
     TV Mode
     ------------------------------------------------------------------ */
  function updateClock() {
    const el = byId('tv-clock');
    if (!el) return;
    el.textContent = new Date().toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false
    });
  }

  function startTvClock() {
    updateClock();
    clearInterval(tvClockTimer);
    tvClockTimer = setInterval(updateClock, 1000);
  }

  function stopTvClock() {
    clearInterval(tvClockTimer);
    tvClockTimer = null;
  }

  function syncTvToggleButton() {
    const btn = byId('tv-toggle');
    if (!btn) return;
    btn.setAttribute('aria-pressed', state.tvMode ? 'true' : 'false');
    btn.classList.toggle('is-active', state.tvMode);
    const label = btn.querySelector('.tv-toggle-label');
    if (label) label.textContent = state.tvMode ? 'Exit TV' : 'TV Mode';
  }

  function setTvMode(enabled, options = {}) {
    const next = !!enabled;
    if (next === state.tvMode && !options.force) {
      document.body.classList.toggle('tv-mode', state.tvMode);
      syncTvToggleButton();
      return;
    }

    if (next && !state.tvMode) {
      state.preTvPlatform = state.platform;
      state.preTvCategory = state.category;
      state.platform = 'YouTube';
      state.category = 'All sections';
      searchQuery = '';
      const searchInput = byId('search-input');
      if (searchInput) searchInput.value = '';
      const clearBtn = byId('search-clear');
      if (clearBtn) clearBtn.hidden = true;
    } else if (!next && state.tvMode) {
      state.platform = state.preTvPlatform || 'Google Search';
      state.category = state.preTvCategory || 'All sections';
    }

    state.tvMode = next;
    document.body.classList.toggle('tv-mode', state.tvMode);
    syncTvToggleButton();

    if (state.tvMode) {
      startTvClock();

      if (!options.skipFullscreen) {
        try {
          if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
            document.documentElement.requestFullscreen()
              .then(() => { state.tvUsedFullscreen = true; })
              .catch(() => {});
          }
        } catch {}
      }
    } else {
      stopTvClock();

      if (state.tvUsedFullscreen && document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
      state.tvUsedFullscreen = false;
    }

    if (trendData) {
      render();
    }
  }

  function toggleTvMode() {
    setTvMode(!state.tvMode);
  }

  /* ------------------------------------------------------------------
     Lead player control
     ------------------------------------------------------------------ */
  function syncActiveVideoRow() {
    document.querySelectorAll('#trend-list .trend-row').forEach(row => {
      row.classList.toggle(
        'is-active-video',
        !!state.activeVideoId && row.dataset.compactVideo === state.activeVideoId
      );
    });
  }

  function playLeadVideo(id, options = {}) {
    if (!isValidVideoId(id)) return;

    const hero = byId('lead-video');
    const lead = document.querySelector('.lead');
    if (!hero || !lead) return;

    const alreadyPlayingSame =
      state.activeVideoId === id &&
      lead.classList.contains('is-playing') &&
      hero.querySelector('iframe') &&
      !options.muted &&
      !options.restart;

    state.activeVideoId = id;
    syncActiveVideoRow();

    if (alreadyPlayingSame) return;

    const params = new URLSearchParams({
      autoplay: '1',
      controls: '1',
      rel: '0',
      playsinline: '1'
    });

    if (options.muted) params.set('mute', '1');

    hero.hidden = false;
    hero.innerHTML = `
      <div class="featured-player">
        <iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?${params.toString()}"
                title="Playing trending YouTube video"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                referrerpolicy="strict-origin-when-cross-origin"
                allowfullscreen></iframe>
      </div>
    `;
    lead.classList.add('has-feature-video', 'is-playing');

    if (options.scroll) {
      const rect = lead.getBoundingClientRect();
      if (rect.top < 0 || rect.bottom > window.innerHeight) {
        lead.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    }
  }

  /* ------------------------------------------------------------------
     Related headlines + share links
     ------------------------------------------------------------------ */
  function buildContext(item) {
    const stories = (item.news || []).filter(
      story => story && story.title && /^https?:\/\//i.test(story.url || '')
    );

    const explore = `https://trends.google.com/explore?geo=${encodeURIComponent(state.country)}&q=${encodeURIComponent(item.title)}`;

    const news = stories.slice(0, 2).map(story => `
      <a class="news-link" href="${esc(story.url)}" target="_blank" rel="noreferrer">
        ${esc(story.title)}
        ${story.source ? `<span>${esc(story.source)}</span>` : ''}
      </a>
    `).join('');

    return `
      ${news ? `<div class="news-links">${news}</div>` : ''}
      <a class="trend-explore-link" href="${esc(explore)}" target="_blank" rel="noreferrer">Google Trends ↗</a>
    `;
  }

  function buildShare(item, destination) {
    const country = countryName(state.country);
    const shareText = `${item.title} is trending in ${country} — via World Signal`;
    const url = destination ||
      `https://trends.google.com/explore?geo=${encodeURIComponent(state.country)}&q=${encodeURIComponent(item.title)}`;

    const encodedUrl = encodeURIComponent(url);
    const encodedText = encodeURIComponent(shareText);

    return `
      <div class="card-share" aria-label="Share this trend">
        <button class="share-btn" type="button" data-share-copy="${esc(url)}">Copy link</button>
        <a class="share-btn" href="https://twitter.com/intent/tweet?text=${encodedText}&url=${encodedUrl}" target="_blank" rel="noreferrer">X</a>
        <a class="share-btn" href="https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}" target="_blank" rel="noreferrer">Facebook</a>
        <a class="share-btn" href="https://wa.me/?text=${encodeURIComponent(`${shareText} ${url}`)}" target="_blank" rel="noreferrer">WhatsApp</a>
        <a class="share-btn" href="https://www.linkedin.com/sharing/share-offsite/?url=${encodedUrl}" target="_blank" rel="noreferrer">LinkedIn</a>
        <a class="share-btn" href="https://t.me/share/url?url=${encodedUrl}&text=${encodedText}" target="_blank" rel="noreferrer">Telegram</a>
        <button class="share-btn share-native" type="button"
                data-share-native
                data-share-url="${esc(url)}"
                data-share-text="${esc(shareText)}">More</button>
      </div>
    `;
  }

  /* ------------------------------------------------------------------
     Feeds
     ------------------------------------------------------------------ */
  async function fetchGoogleDay(day, version) {
    const response = await fetch(`data/feeds/google/${state.country}/${day}.json`, { cache: 'no-store' });
    if (!response.ok) throw new Error(`Google history file ${day} returned ${response.status}`);
    const data = await response.json();
    if (version !== selectionVersion) return [];
    return filtered(
      (data.snapshots || [])
        .slice()
        .reverse()
        .flatMap(snapshot =>
          (snapshot.items || []).map(item => ({
            kind: 'search',
            ...item,
            capturedAt: snapshot.capturedAt
          }))
        )
    );
  }

  async function fetchYouTubeFeed(version) {
    const path = countryFeed()?.youtubePath;
    if (!path) throw new Error(countryFeed()?.youtubeError || 'YouTube feed is not configured.');

    const response = await fetch(`${path}?t=${Date.now()}`, { cache: 'no-store' });
    if (!response.ok) throw new Error(`YouTube feed returned ${response.status}`);

    const data = await response.json();
    if (version !== selectionVersion) return [];
    if (data.error) throw new Error(data.error);

    return filtered(
      (data.items || []).map(item => ({
        kind: 'video',
        ...item,
        capturedAt: data.updatedAt
      }))
    );
  }

  async function fetchXFeed(version) {
    const path = countryFeed()?.xPath || `data/feeds/x/${state.country}.json`;

    const response = await fetch(`${path}?t=${Date.now()}`, { cache: 'no-store' });

    if (!response.ok) {
      throw new Error(
        countryFeed()?.xError ||
        `X trends feed not found at ${path} (HTTP ${response.status}). Add TWEXAPI_KEY secret and run Refresh X trends.`
      );
    }

    const data = await response.json();
    if (version !== selectionVersion) return [];
    if (data.error) throw new Error(data.error);

    return (data.items || []).map(item => ({
      kind: 'x',
      ...item,
      capturedAt: data.updatedAt
    }));
  }

  /* ------------------------------------------------------------------
     Lead video
     ------------------------------------------------------------------ */
  async function loadFeaturedVideo(version) {
    const path = countryFeed()?.youtubePath;
    const hero = byId('lead-video');
    const lead = document.querySelector('.lead');
    if (!hero || !lead) return;

    hero.hidden = true;
    hero.innerHTML = '';
    lead.classList.remove('has-feature-video', 'is-playing');
    state.featuredVideoId = null;

    if (!path) return;

    try {
      const response = await fetch(`${path}?featured=${Date.now()}`, { cache: 'no-store' });
      if (!response.ok) throw new Error(`YouTube feed returned ${response.status}`);

      const data = await response.json();
      if (version !== selectionVersion) return;

      const video = (data.items || [])[0];
      if (data.error || !video || !isValidVideoId(video.id)) {
        throw new Error(data.error || 'No popular video is available.');
      }

      state.activeVideoId = video.id;
      state.featuredVideoId = video.id;

      hero.hidden = false;
      hero.innerHTML = `
        <button class="featured-video" type="button"
                data-feature-video="${esc(video.id)}"
                aria-label="Play top trending video: ${esc(video.title)}">
          <img data-video-thumb="${esc(video.id)}" data-quality="0"
               src="${esc(video.thumbnail || youtubeThumbnail(video.id))}" alt="">
          <span class="featured-play" aria-hidden="true">▶</span>
        </button>
      `;
      lead.classList.add('has-feature-video');
      syncActiveVideoRow();

      if (state.tvMode) {
        playLeadVideo(video.id, { muted: true, scroll: false });
      }
    } catch (error) {
      if (version !== selectionVersion) return;
      console.warn('Could not load featured YouTube video:', error);
    }
  }

  /* ------------------------------------------------------------------
     Compact list (right side)
     ------------------------------------------------------------------ */
  function renderCompact(items) {
    const list = byId('trend-list');
    if (!list) return;

    const limit = state.tvMode ? items.length : 5;

    list.innerHTML = items.slice(0, limit).map((item, index) => {
      const secondary = item.kind === 'video'
        ? `${esc(item.category || 'YouTube')} · ${esc(item.channel || '')}`
        : item.kind === 'x'
          ? 'X / Twitter · Trending topic'
          : `${esc(item.category || 'Search trend')} · Google Search`;

      const volume = item.kind === 'video'
        ? `${countText(item.views)} views`
        : item.kind === 'x' && item.tweetCount
          ? `${countText(item.tweetCount)} posts`
          : esc(item.traffic || '—');

      const destination = item.kind === 'video'
        ? item.url
        : item.kind === 'x'
          ? item.url
          : item.news?.[0]?.url ||
            `https://trends.google.com/explore?geo=${encodeURIComponent(state.country)}&q=${encodeURIComponent(item.title)}`;

      const playable = item.kind === 'video' && isValidVideoId(item.id);

      let photo = '';

      if (item.kind === 'video' && item.id) {
        photo = playable
          ? `<button class="trend-photo-link trend-photo-button" type="button"
                     data-compact-video="${esc(item.id)}"
                     title="Play in the main player"
                     aria-label="Play ${esc(item.title)} in the main player">
               <img loading="lazy" src="${esc(item.thumbnail || youtubeThumbnail(item.id))}"
                    data-video-thumb="${esc(item.id)}" data-quality="0" alt="">
               <span class="trend-play-mini" aria-hidden="true">▶</span>
             </button>`
          : `<a class="trend-photo-link" href="${esc(destination)}" target="_blank" rel="noreferrer"
                aria-label="Watch ${esc(item.title)}">
               <img loading="lazy" src="${esc(item.thumbnail || youtubeThumbnail(item.id))}"
                    data-video-thumb="${esc(item.id)}" data-quality="0" alt="">
             </a>`;
      } else if (item.image && !isProbablyLowRes(item.image)) {
        photo = `<a class="trend-photo-link" href="${esc(destination)}" target="_blank" rel="noreferrer"
                    aria-label="Related article for ${esc(item.title)}">
                   <img loading="lazy" src="${esc(item.image)}" data-trend-image alt="">
                 </a>`;
      } else if (item.kind === 'search' || item.kind === 'x') {
        photo = `<span class="trend-photo-link"
                       data-wiki="${esc(item.title)}"
                       data-wiki-alt="${esc(item.news?.[0]?.title || '')}"
                       style="--fh:${hueFor(item.title)}"
                       aria-hidden="true"></span>`;
      }

      const titleLink = playable
        ? `<a class="trend-term-link" href="${esc(destination)}"
              data-compact-video="${esc(item.id)}"
              title="Play in the main player">${esc(item.title)}</a>`
        : `<a class="trend-term-link" href="${esc(destination)}" target="_blank" rel="noreferrer">${esc(item.title)}</a>`;

      const status = item.kind === 'video' ? 'VIDEO'
        : item.kind === 'x' ? 'X'
        : 'TREND';

      const isActive = playable && state.activeVideoId === item.id;

      return `
        <article class="trend-row ${playable ? 'trend-row-video' : ''} ${isActive ? 'is-active-video' : ''}"
                 ${playable ? `data-compact-video="${esc(item.id)}"` : ''}>
          <div class="term">
            <span class="rank">${String(index + 1).padStart(2, '0')}</span>
            <span class="term-copy">
              <strong>${titleLink}</strong>
              <small>${secondary}</small>
            </span>
            ${photo}
          </div>
          <span class="volume">${volume}</span>
          <span class="growth live-status">${status}</span>
          <span class="updated">${esc(itemTime(item))}</span>
        </article>
      `;
    }).join('') || `<div class="empty">${searchQuery ? 'No loaded trends match your search.' : 'No items match this section.'}</div>`;

    hydrateImages(list);
  }

  /* ------------------------------------------------------------------
     Magazine cards (with TikTok rail markup for mobile)
     ------------------------------------------------------------------ */
  function cardMarkup(item, index) {
    const number = String(index + 1).padStart(2, '0');
    const hue = hueFor(item.title);

    const kindClass = item.kind === 'video'
      ? 'video-card'
      : item.kind === 'x'
        ? 'x-card'
        : 'search-card';

    const explore = `https://trends.google.com/explore?geo=${encodeURIComponent(state.country)}&q=${encodeURIComponent(item.title)}`;
    const destination = item.kind === 'video'
      ? item.url
      : item.kind === 'x'
        ? item.url
        : item.news?.[0]?.url || explore;

    const sourceLabel = sourceLabelFor(item);
    const handle = sourceHandleFor(item);
    const initials = sourceInitials(sourceLabel);
    const statLabel = statLabelFor(item);
    const countryLabel = countryName(state.country);

    let media = '';

    if (item.kind === 'video' && item.id) {
      media = `
        <button class="card-media video-thumb" type="button"
                data-play-video="${esc(item.id)}" style="--fh:${hue}"
                aria-label="Play ${esc(item.title)}">
          <img loading="lazy" data-video-thumb="${esc(item.id)}" data-quality="0"
               src="${esc(item.thumbnail || youtubeThumbnail(item.id))}" alt="">
          <span class="play-mark" aria-hidden="true">▶</span>
          <span class="card-index">${number}</span>
        </button>
      `;
    } else {
      const known = item.image && !isProbablyLowRes(item.image) ? item.image : '';
      const inner = known
        ? `<img loading="lazy" src="${esc(known)}" data-media-img alt="">`
        : `<img data-wiki="${esc(item.title)}"
                data-wiki-alt="${esc(item.news?.[0]?.title || '')}"
                alt="" src="${BLANK_IMG}">`;

      const open = `<a class="card-media" href="${esc(destination)}" target="_blank" rel="noreferrer" style="--fh:${hue}">`;

      media = `${open}${inner}<span class="card-index">${number}</span></a>`;
    }

    let body = '';

    if (item.kind === 'video') {
      body = `
        <div class="tt-head">
          <span class="tt-handle">${esc(handle)}</span>
          <span class="tt-loc">· ${esc(countryLabel)}</span>
        </div>
        <span class="tag">YOUTUBE · ${esc(item.category || 'POPULAR')}</span>
        <h3><button class="title-play" type="button" data-play-video="${esc(item.id)}">${esc(item.title)}</button></h3>
        <p class="card-dek">${esc(item.channel || '')} · ${countText(item.views)} views</p>
        ${buildShare(item, destination)}
        <div class="card-meta">
          <span>${esc(itemTime(item))}</span>
          <span>Video</span>
        </div>
      `;
    } else if (item.kind === 'x') {
      body = `
        <div class="tt-head">
          <span class="tt-handle">${esc(handle)}</span>
          <span class="tt-loc">· ${esc(countryLabel)}</span>
        </div>
        <span class="tag">X · ${esc(countryLabel)} TREND</span>
        <h3><a href="${esc(item.url)}" target="_blank" rel="noreferrer">${esc(item.title)}</a></h3>
        <p class="card-dek">${item.tweetCount ? `${countText(item.tweetCount)} posts` : 'Trending on X'} · trending in ${esc(countryLabel)}</p>
        ${buildShare(item, destination)}
        <div class="card-meta">
          <span>X / Twitter</span>
          <span>${esc(itemTime(item))}</span>
        </div>
      `;
    } else {
      body = `
        <div class="tt-head">
          <span class="tt-handle">${esc(handle)}</span>
          <span class="tt-loc">· ${esc(countryLabel)}</span>
        </div>
        <span class="tag">GOOGLE SEARCH · ${esc(item.category || 'TRENDING')}</span>
        <h3><a href="${esc(destination)}" target="_blank" rel="noreferrer">${esc(item.title)}</a></h3>
        <p class="card-dek">
          ${esc(item.traffic || 'Approximate traffic unavailable')} estimated searches ·
          trending in ${esc(countryLabel)}
        </p>
        ${buildContext(item)}
        ${buildShare(item, destination)}
        <div class="card-meta">
          <span>${esc(itemTime(item))}</span>
          <span>Search</span>
        </div>
      `;
    }

    /* TikTok mobile right rail:
       - Avatar = where the link is from (source)
       - Heart = amount of searches/views as likes
       - Comment bubble = sharing for us
       - Spinning Earth disc
    */
    const rail = `
      <aside class="tt-rail" aria-label="Trend actions">
        <a class="tt-avatar" href="${esc(destination)}" target="_blank" rel="noreferrer"
           title="Source: ${esc(sourceLabel)}"
           aria-label="Open source: ${esc(sourceLabel)}">
          <span>${esc(initials)}</span>
          <i class="tt-link-badge" aria-hidden="true">↗</i>
        </a>

        <button class="tt-action tt-likes" type="button"
                data-share-copy="${esc(destination)}"
                title="${esc(statLabel)} searches — copy trend link"
                aria-label="${esc(statLabel)} searches">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/>
          </svg>
          <span>${esc(statLabel)}</span>
        </button>

        <button class="tt-action tt-share" type="button"
                data-share-native
                data-share-url="${esc(destination)}"
                data-share-text="${esc(`${item.title} is trending in ${countryLabel} — via World Signal`)}"
                title="Share this trend"
                aria-label="Share this trend">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M20 2H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4l4 4 4-4h4a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2zm-6 10H7v-2h7v2zm3-4H7V6h10v2z"/>
          </svg>
          <span>Share</span>
        </button>

        <div class="tt-disc" aria-hidden="true">
          ${earthSvg('disc' + index)}
        </div>
      </aside>
    `;

    return `<article class="stream-card magazine-card ${kindClass}">${media}<div class="stream-copy card-body">${body}</div>${rail}</article>`;
  }

  /* ------------------------------------------------------------------
     Pagination
     ------------------------------------------------------------------ */
  function updateResultCount() {
    const result = byId('result-count');
    if (!result) return;

    const visible = visibleFeed();

    if (searchQuery) {
      result.textContent = `${visible.length} match${visible.length === 1 ? '' : 'es'} for “${searchQuery}”`;
      return;
    }

    const date = lastUpdate ? new Date(lastUpdate) : null;
    const stamp = date && !Number.isNaN(date.valueOf())
      ? date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      : '';

    result.textContent = `${feedQueue.length} loaded items · ${stamp ? `updated ${stamp}` : 'source refresh pending'}`;
  }

  function updatePagination() {
    const visible = visibleFeed();
    const total = Math.ceil(visible.length / ITEMS_PER_PAGE);
    const pageEl = byId('feed-page');

    if (pageEl) {
      if (!visible.length) {
        pageEl.textContent = searchQuery ? 'No matching items' : 'No items loaded';
      } else {
        pageEl.textContent = `Page ${feedPage + 1} of ${total} · ${visible.length} item${visible.length === 1 ? '' : 's'}`;
      }
    }

    const prevBtn = byId('feed-prev');
    if (prevBtn) prevBtn.disabled = feedPage <= 0;

    const canLoadOlder = state.platform === 'Google Search' && googleDayIndex < googleDays.length - 1;
    const nextBtn = byId('feed-next');
    if (nextBtn) nextBtn.disabled = feedPage + 1 >= total && !canLoadOlder;

    updateResultCount();
  }

  function renderFeedPage() {
    const stream = byId('feed-stream');
    if (!stream) return;

    const visible = visibleFeed();
    const start = feedPage * ITEMS_PER_PAGE;
    const pageItems = visible.slice(start, start + ITEMS_PER_PAGE);

    stream.innerHTML = pageItems.length
      ? pageItems.map((item, index) => cardMarkup(item, start + index)).join('')
      : `<div class="magazine-empty">
           <strong>${searchQuery ? 'No matching stories' : 'No stories loaded'}</strong>
           <p>${searchQuery ? 'Try a shorter keyword or clear the search.' : 'Choose another country or platform.'}</p>
         </div>`;

    if (isMobileViewport() && !state.tvMode) {
      stream.scrollTop = 0;
    }

    hydrateImages(stream);
    updatePagination();
  }

  function appendFeedPageMobile() {
    const stream = byId('feed-stream');
    if (!stream) return;

    const visible = visibleFeed();
    const start = feedPage * ITEMS_PER_PAGE;
    const pageItems = visible.slice(start, start + ITEMS_PER_PAGE);
    if (!pageItems.length) return;

    stream.insertAdjacentHTML(
      'beforeend',
      pageItems.map((item, index) => cardMarkup(item, start + index)).join('')
    );
    hydrateImages(stream);
    updatePagination();
  }

  async function goNextPage() {
    if (state.mobileLoadingMore) return;
    state.mobileLoadingMore = true;

    try {
      const version = selectionVersion;
      let visible = visibleFeed();
      const nextStart = (feedPage + 1) * ITEMS_PER_PAGE;

      if (nextStart >= visible.length &&
          state.platform === 'Google Search' &&
          googleDayIndex < googleDays.length - 1) {
        while (googleDayIndex < googleDays.length - 1) {
          googleDayIndex++;

          try {
            const older = await fetchGoogleDay(googleDays[googleDayIndex], version);
            if (version !== selectionVersion) return;

            if (older.length) {
              feedQueue.push(...older);
              visible = visibleFeed();
              break;
            }
          } catch (error) {
            const pageEl = byId('feed-page');
            if (pageEl) pageEl.textContent = `Could not load another page: ${error.message}`;
            return;
          }
        }
      }

      if (nextStart < visible.length) {
        feedPage++;
        if (isMobileViewport() && !state.tvMode) {
          appendFeedPageMobile();
        } else {
          renderFeedPage();
        }
      }
    } finally {
      state.mobileLoadingMore = false;
    }
  }

  function platformUrl(platform) {
    if (platform === 'Google Search') {
      return `https://trends.google.com/explore?geo=${encodeURIComponent(state.country)}`;
    }
    if (platform === 'YouTube') {
      return `https://www.youtube.com/feed/trending?gl=${encodeURIComponent(state.country)}`;
    }
    if (platform === 'X / Twitter') return 'https://x.com/explore/tabs/trending';
    return 'https://www.facebook.com/watch/trending/';
  }

  /* ------------------------------------------------------------------
     Load selected country/platform
     ------------------------------------------------------------------ */
  async function loadSelected() {
    const version = ++selectionVersion;

    state.activeVideoId = null;
    loadFeaturedVideo(version);

    feedQueue = [];
    feedPage = 0;
    googleDayIndex = 0;
    googleDays = countryFeed()?.googleDays || [];
    lastUpdate = '';

    const feedStream = byId('feed-stream');
    if (feedStream) feedStream.innerHTML = '';

    setText('feed-page', 'Fetching current source data…');
    renderCompact([]);

    const feed = countryFeed();

    try {
      if (state.platform === 'Google Search') {
        if (!googleDays.length) {
          throw new Error(feed?.googleError || 'No Google Trends history has been published yet.');
        }
        feedQueue = await fetchGoogleDay(googleDays[0], version);
      } else if (state.platform === 'YouTube') {
        feedQueue = await fetchYouTubeFeed(version);
      } else if (state.platform === 'X / Twitter') {
        feedQueue = await fetchXFeed(version);
      } else {
        throw new Error(`${state.platform} does not have an approved data feed connected.`);
      }

      if (version !== selectionVersion) return;

      const update = state.platform === 'YouTube'
        ? feed?.youtubeUpdatedAt
        : state.platform === 'X / Twitter'
          ? feed?.xUpdatedAt
          : feed?.googleUpdatedAt;

      lastUpdate = update || '';

      renderCompact(visibleFeed());
      renderFeedPage();
    } catch (error) {
      if (version !== selectionVersion) return;

      const trendList = byId('trend-list');
      if (trendList) {
        trendList.innerHTML = `
          <div class="source-empty">
            <strong>${esc(state.platform)} data unavailable.</strong>
            <p>${esc(error.message)}</p>
            <a href="${platformUrl(state.platform)}" target="_blank" rel="noreferrer">Open source ↗</a>
          </div>
        `;
      }

      const feedStreamEl = byId('feed-stream');
      if (feedStreamEl) {
        feedStreamEl.innerHTML = `
          <div class="magazine-empty">
            <strong>${esc(state.platform)} data unavailable</strong>
            <p>${esc(error.message)}</p>
          </div>
        `;
      }

      setText('result-count', 'No sample content displayed');
      setText('feed-page', 'Source connection needed.');

      const prev = byId('feed-prev');
      const next = byId('feed-next');
      if (prev) prev.disabled = true;
      if (next) next.disabled = true;
    }
  }

  /* ------------------------------------------------------------------
     Header / panel labels
     ------------------------------------------------------------------ */
  function render() {
    const name = countryName(state.country);

    setText('country-heading', name);
    setText('panel-kind',
      state.platform === 'YouTube' ? 'videos' :
      state.platform === 'X / Twitter' ? 'topics' : 'searches');

    setText('volume-label',
      state.platform === 'YouTube' ? 'VIEWS' :
      state.platform === 'X / Twitter' ? 'POSTS' : 'SEARCHES');

    setText('table-label',
      state.platform === 'YouTube' ? 'POPULAR VIDEO' :
      state.platform === 'X / Twitter' ? 'X TREND' : 'TRENDING QUERY');

    setText('region-label', name);

    const countrySource = byId('country-source-link');
    if (countrySource) countrySource.href = platformUrl(state.platform);

    document.querySelectorAll('.platform').forEach(button => {
      button.classList.toggle('active', button.dataset.platform === state.platform);
    });

    const countrySelect = byId('country-filter');
    if (countrySelect) countrySelect.value = state.country;

    const feed = countryFeed();
    const sourceLink = byId('source-link');
    if (sourceLink) sourceLink.href = platformUrl(state.platform);

    setText('panel-desc',
      state.platform === 'YouTube'
        ? 'YouTube · Most popular chart by country'
        : state.platform === 'X / Twitter'
          ? 'X API · country trends · updated on manual refresh'
          : 'Google Trends · Explore and Trending Now');

    setText('stream-description',
      state.platform === 'X / Twitter'
        ? `X trend topics for ${name} · select a topic to view it on X.`
        : state.category === 'Technology'
          ? 'Live technology stories and videos, filtered from connected country feeds.'
          : state.platform === 'YouTube'
            ? 'YouTube country chart · select a video to play it here.'
            : 'Latest Google Trends snapshot · magazine cards, twelve stories at a time.');

    const streamHeading = byId('stream-heading');
    if (streamHeading) {
      if (state.platform === 'X / Twitter') {
        streamHeading.textContent = `X trends · ${name}`;
      } else if (state.category === 'Technology') {
        streamHeading.textContent = 'The Technology Desk';
      } else {
        streamHeading.innerHTML = `More from <span id="stream-country">${esc(name)}</span>`;
      }
    }

    setText('stream-country', name);

    setText('source-note',
      state.platform === 'YouTube'
        ? 'Source: YouTube Data API · country-specific mostPopular chart. Video details are returned by YouTube.'
        : state.platform === 'X / Twitter'
          ? 'Source: X Trends API · country-level trending topics, refreshed manually.'
          : 'Source: Google Trends RSS. Each query opens its Google Explore country view; traffic is approximate.');

    setText('feed-state',
      state.platform === 'X / Twitter'
        ? (feed?.xUpdatedAt ? 'LIVE' : 'WAIT')
        : (feed ? 'LIVE' : 'WAIT'));

    loadSelected();
  }

  async function loadTrends() {
    const button = byId('refresh-trends');
    if (button) {
      button.disabled = true;
      button.textContent = 'FETCHING…';
    }
    setText('feed-state', '…');

    try {
      const response = await fetch(`data/trends.json?t=${Date.now()}`, { cache: 'no-store' });
      if (!response.ok) throw new Error(`Feed index returned ${response.status}`);

      trendData = await response.json();
      setText('region-detail', `Index updated ${new Date(trendData.generatedAt).toLocaleString()}`);
    } catch (error) {
      setText('region-detail', 'Feed refresh pending on GitHub Pages');
      console.warn('Could not load live trend index:', error);
    } finally {
      if (button) {
        button.disabled = false;
        button.textContent = 'FETCH LATEST ↻';
      }
      render();
    }
  }

  /* ------------------------------------------------------------------
     Intro splash
     ------------------------------------------------------------------ */
  function initIntro() {
    const intro = byId('intro');
    if (!intro) {
      document.body.classList.remove('intro-active');
      return;
    }

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const skip = reduceMotion || pageParams.get('skipintro') === '1';

    if (skip) {
      intro.remove();
      document.body.classList.remove('intro-active');
      return;
    }

    document.body.classList.add('intro-active');
    let finished = false;

    const finish = () => {
      if (finished) return;
      finished = true;
      intro.classList.add('is-done');
      document.body.classList.remove('intro-active');
      setTimeout(() => intro.remove(), 650);
    };

    intro.addEventListener('click', finish);
    intro.addEventListener('touchstart', finish, { passive: true });

    document.addEventListener('keydown', (event) => {
      if (finished) return;
      if (event.key === 'Escape' || event.key === 'Enter' || event.key === ' ') {
        finish();
      }
    });

    setTimeout(finish, 2300);
  }

  /* ------------------------------------------------------------------
     Events
     ------------------------------------------------------------------ */
  setText('today',
    new Intl.DateTimeFormat('en', { weekday: 'long', month: 'long', day: 'numeric' })
      .format(new Date())
      .toUpperCase());

  const countryFilter = byId('country-filter');
  if (countryFilter) {
    countryFilter.addEventListener('change', event => {
      state.country = event.target.value;
      const url = new URL(location.href);
      url.searchParams.set('edition', state.country);
      history.replaceState(null, '', url);
      render();
    });
  }

  const platformsEl = document.querySelector('.platforms');
  if (platformsEl) {
    platformsEl.addEventListener('click', event => {
      const button = event.target.closest('[data-platform]');
      if (!button) return;
      if (state.tvMode) {
        showToast('TV Mode is locked to YouTube');
        return;
      }
      state.platform = button.dataset.platform;
      render();
    });
  }

  const searchForm = byId('search-form');
  const searchInput = byId('search-input');
  const searchClear = byId('search-clear');
  let searchTimer;

  if (searchForm && searchInput) {
    searchForm.addEventListener('submit', event => {
      event.preventDefault();
      clearTimeout(searchTimer);
      applySearch(searchInput.value);
    });

    searchInput.addEventListener('input', () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => applySearch(searchInput.value), 160);
    });
  }

  if (searchClear && searchInput) {
    searchClear.addEventListener('click', () => {
      searchInput.value = '';
      applySearch('');
      searchInput.focus();
    });
  }

  document.querySelectorAll('[data-category]').forEach(link => {
    link.addEventListener('click', event => {
      const inNav = !!link.closest('.nav');

      if (inNav) {
        event.preventDefault();

        const category = link.dataset.category;
        const url = new URL(location.href);
        url.searchParams.set('edition', state.country);

        if (category === 'All sections') {
          url.searchParams.delete('category');
          url.hash = 'top';
        } else {
          url.searchParams.set('category', category);
          url.hash = 'live-stream';
        }

        history.pushState(null, '', url);
        state.category = category;

        if (category === 'Technology') state.platform = 'YouTube';

        document.querySelectorAll('.nav a').forEach(item => {
          item.classList.toggle('active', item === link);
        });

        render();

        const target = byId(category === 'All sections' ? 'top' : 'live-stream');
        if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }

      state.category = link.dataset.category;
      render();
    });
  });

  const refreshBtn = byId('refresh-trends');
  if (refreshBtn) refreshBtn.addEventListener('click', loadTrends);

  const tvToggleBtn = byId('tv-toggle');
  if (tvToggleBtn) {
    tvToggleBtn.addEventListener('click', () => {
      toggleTvMode();
    });
  }

  const tvExitFloating = byId('tv-exit-floating');
  if (tvExitFloating) {
    tvExitFloating.addEventListener('click', () => {
      setTvMode(false);
    });
  }

  document.addEventListener('keydown', event => {
    if (document.body.classList.contains('intro-active')) return;

    const target = event.target;
    const typing = target && (
      target.tagName === 'INPUT' ||
      target.tagName === 'TEXTAREA' ||
      target.tagName === 'SELECT' ||
      target.isContentEditable
    );

    if (!typing && (event.key === 't' || event.key === 'T')) {
      event.preventDefault();
      toggleTvMode();
      return;
    }

    if (event.key === 'Escape' && state.tvMode) {
      setTvMode(false);
    }
  });

  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement && state.tvMode && state.tvUsedFullscreen) {
      setTvMode(false, { skipFullscreen: true });
    }
  });

  const trendListEl = byId('trend-list');
  if (trendListEl) {
    trendListEl.addEventListener('click', event => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

      const trigger = event.target.closest('[data-compact-video]');
      if (!trigger) return;

      const id = trigger.dataset.compactVideo;
      if (!isValidVideoId(id)) return;

      event.preventDefault();
      playLeadVideo(id, { scroll: !state.tvMode });
    });
  }

  const leadEl = document.querySelector('.lead');
  if (leadEl) {
    leadEl.addEventListener('click', event => {
      const button = event.target.closest('[data-feature-video]');
      if (!button) return;

      const id = button.dataset.featureVideo;
      if (!isValidVideoId(id)) return;

      playLeadVideo(id);
    });
  }

  document.addEventListener('error', event => {
    const image = event.target;
    if (!(image instanceof HTMLImageElement)) return;

    if (image.matches('[data-trend-image],[data-media-img]')) {
      const media = image.closest('.card-media');
      if (media) media.classList.add('is-fallback');
      image.remove();
      return;
    }

    if (!image.matches('[data-video-thumb]')) return;

    const qualities = ['maxresdefault', 'sddefault', 'hqdefault', 'mqdefault'];
    const next = Number(image.dataset.quality || 0) + 1;
    image.dataset.quality = String(next);

    if (next >= qualities.length) {
      const media = image.closest('.card-media');
      if (media) media.classList.add('is-fallback');
      image.remove();
      return;
    }

    image.src = `https://i.ytimg.com/vi/${image.dataset.videoThumb}/${qualities[next]}.jpg`;
  }, true);

  const feedStreamEl = byId('feed-stream');
  if (feedStreamEl) {
    feedStreamEl.addEventListener('click', event => {
      const copyBtn = event.target.closest('[data-share-copy]');
      if (copyBtn) {
        event.preventDefault();
        copyText(copyBtn.dataset.shareCopy).then(ok => {
          showToast(ok ? 'Link copied' : 'Could not copy link');
        });
        return;
      }

      const nativeBtn = event.target.closest('[data-share-native]');
      if (nativeBtn) {
        event.preventDefault();
        const url = nativeBtn.dataset.shareUrl;
        const text = nativeBtn.dataset.shareText;

        if (navigator.share) {
          navigator.share({ title: 'World Signal', text, url }).catch(() => {});
        } else {
          copyText(url).then(ok => {
            showToast(ok ? 'Link copied' : 'Could not copy link');
          });
        }
        return;
      }

      const button = event.target.closest('[data-play-video]');
      if (!button) return;

      const id = button.dataset.playVideo;
      if (!isValidVideoId(id)) return;

      const card = button.closest('.video-card');
      if (!card) return;

      const media = card.querySelector('.card-media');
      if (!media) return;

      media.outerHTML = `
        <div class="card-media video-player">
          <iframe src="https://www.youtube-nocookie.com/embed/${id}?autoplay=1"
                  title="YouTube video player"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                  referrerpolicy="strict-origin-when-cross-origin"
                  allowfullscreen></iframe>
        </div>
      `;
    });

    feedStreamEl.addEventListener('scroll', () => {
      if (!isMobileViewport() || state.tvMode) return;
      const nearBottom =
        feedStreamEl.scrollTop + feedStreamEl.clientHeight >=
        feedStreamEl.scrollHeight - 260;

      if (nearBottom && !state.mobileLoadingMore) {
        goNextPage();
      }
    }, { passive: true });
  }

  const prevBtn = byId('feed-prev');
  if (prevBtn) {
    prevBtn.addEventListener('click', () => {
      if (feedPage > 0) {
        feedPage--;
        renderFeedPage();
        feedStreamEl?.scrollTo({ top: 0, behavior: 'auto' });
      }
    });
  }

  const nextBtn = byId('feed-next');
  if (nextBtn) nextBtn.addEventListener('click', goNextPage);

  if (state.tvMode) {
    state.preTvPlatform = state.platform;
    state.preTvCategory = state.category;
    state.platform = 'YouTube';
    state.category = 'All sections';
    document.body.classList.add('tv-mode');
    startTvClock();
  }
  syncTvToggleButton();

  loadTrends();
  initIntro();
})();
