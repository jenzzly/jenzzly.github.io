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

  const pageParams = new URLSearchParams(location.search);
  const initialCountry = location.pathname.endsWith('/rwanda.html')
    ? 'RW'
    : countries.some(([code]) => code === pageParams.get('edition'))
      ? pageParams.get('edition')
      : 'US';

  const initialCategory = categories.includes(pageParams.get('category'))
    ? pageParams.get('category')
    : 'All sections';

  const isRwandaPage = location.pathname.endsWith('/rwanda.html');
  const navHome = 'index.html#top';
  const navCategory = category =>
    `index.html?edition=${encodeURIComponent(initialCountry)}&category=${encodeURIComponent(category)}#${category === 'All sections' ? 'top' : 'live-stream'}`;

  const state = {
    country: initialCountry,
    platform: initialCategory === 'Technology' ? 'YouTube' : 'Google Search',
    category: initialCategory
  };

  let trendData = null;
  let feedQueue = [];
  let feedPage = 0;
  let searchQuery = '';
  let lastUpdate = '';
  let googleDays = [];
  let googleDayIndex = 0;
  let selectionVersion = 0;

  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({
    '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
  }[c]));

  const select = (id, options, selected) => `
    <label class="sr-only" for="${id}">${id.replaceAll('-', ' ')}</label>
    <select id="${id}" class="filter-control">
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
        <span>Edition: <b id="edition-name">Rwanda</b> · English</span>
      </div>

      <header class="masthead">
        <a class="brand" href="index.html" aria-label="World Signal home">
          <span class="brand-orbit" aria-hidden="true">
            <svg viewBox="0 0 44 44">
              <circle cx="22" cy="22" r="18"/>
              <ellipse cx="22" cy="22" rx="8" ry="18"/>
              <path d="M5 22h34M9 13h26M9 31h26"/>
              <circle class="brand-beacon" cx="31" cy="12" r="3"/>
            </svg>
          </span>
          WORLD <em>SIGNAL</em>
          <small class="brand-sub">A WORLD IN MOTION</small>
        </a>
        <div class="live-badge"><i class="live-dot"></i> LIVE TREND DESK <span>ON AIR</span></div>
      </header>

      <nav class="nav" aria-label="Sections">
        <a class="${initialCategory === 'All sections' ? 'active' : ''}" href="${navHome}" data-category="All sections">HOME</a>
        <a class="${initialCategory === 'News' ? 'active' : ''}" href="${navCategory('News')}" data-category="News">WORLD</a>
        <a class="${initialCategory === 'Sports' ? 'active' : ''}" href="${navCategory('Sports')}" data-category="Sports">SPORT</a>
        <a class="${initialCategory === 'Music' ? 'active' : ''}" href="${navCategory('Music')}" data-category="Music">CULTURE</a>
        <a class="${initialCategory === 'Technology' ? 'active' : ''}" href="${navCategory('Technology')}" data-category="Technology">TECHNOLOGY</a>
        <a href="rwanda.html">RWANDA</a>
        <span class="nav-right">FOLLOW THE CONVERSATION</span>
      </nav>

      <section class="search-band" aria-label="Search World Signal">
        <form class="search-form" id="search-form" role="search">
          <span class="search-label">SEARCH THE SIGNAL</span>
          <input class="search-input" id="search-input" type="search"
                 placeholder="Search trends, videos and headlines…"
                 autocomplete="off" aria-label="Search loaded trends">
          <button class="search-submit" type="submit">Search</button>
          <button class="search-clear" id="search-clear" type="button" hidden>Clear</button>
        </form>
      </section>

      <section class="filters" aria-label="Trend filters">
        <span class="filters-label">DISCOVER BY</span>
        ${select('country-filter', countries, state.country)}
        ${select('category-filter', categories, state.category)}
        <span class="feed-window"><i class="live-dot"></i> LIVE · TRENDING NOW</span>
        <div class="platforms" role="group" aria-label="Choose platform">
          ${platforms.map(p => `<button class="platform" type="button" data-platform="${p}">${p}</button>`).join('')}
        </div>
      </section>

      <div class="section-kicker">
        <span class="eyebrow">THE GLOBAL BRIEFING</span>
        <span class="subtle">TODAY’S MOST IMPORTANT MOMENTS</span>
      </div>

      <section id="rwanda-scraps" class="rwanda-scraps" hidden>
        <div class="scraps-head">
          <div>
            <span class="eyebrow">THE RWANDA EDITION</span>
            <h2>Notes from Rwanda</h2>
            <p>Manually curated newsroom scraps · reviewed by the editor</p>
          </div>
          <span class="manual-stamp">EDITOR’S NOTEBOOK</span>
        </div>
        <div id="rwanda-notes" class="rwanda-notes"></div>
      </section>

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
            <a class="subtle" id="source-link" href="https://trends.google.com/trending?geo=RW" target="_blank" rel="noreferrer">OPEN SOURCE ↗</a>
          </div>
          <h2 class="panel-heading">Top <span id="panel-kind">searches</span> in <span id="country-heading">Rwanda</span></h2>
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
              <a id="country-source-link" href="https://trends.google.com/trending?geo=RW" target="_blank" rel="noreferrer">EXPLORE MAP →</a>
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
            <h2>More from <span id="stream-country">United States</span></h2>
            <p id="stream-description">Magazine-style stories · search and browse ten items at a time.</p>
          </div>
          <span class="feed-live-mark"><i class="live-dot"></i> PAGED FEED · 10 ITEMS</span>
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
    countries.find(([c]) => c === code)?.[1] || 'Rwanda';

  function renderWorldConsole() {
    const grid = document.getElementById('region-grid');
    if (!grid) return;
  }

  const countryFeed = () => trendData?.countries?.[state.country];
  const countText = value => new Intl.NumberFormat().format(Number(value) || 0);
  const youtubeThumbnail = id =>
    `https://i.ytimg.com/vi/${encodeURIComponent(id)}/maxresdefault.jpg`;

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

  /* ---------- Search ---------- */

  function normalizeText(value) {
    return String(value ?? '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
  }

  function searchableText(item) {
    return normalizeText([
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
    const query = normalizeText(searchQuery);
    return feedQueue.filter(item => searchableText(item).includes(query));
  }

  function applySearch(value) {
    searchQuery = String(value || '').trim();
    feedPage = 0;

    const clear = document.getElementById('search-clear');
    if (clear) clear.hidden = !searchQuery;

    renderCompact(visibleFeed());
    renderFeedPage();
    updateResultCount();
  }

  /* ---------- Feeds ---------- */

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
    const path = countryFeed()?.xPath;
    if (!path) throw new Error(countryFeed()?.xError || 'X trends are not connected yet.');

    const response = await fetch(`${path}?t=${Date.now()}`, { cache: 'no-store' });
    if (!response.ok) throw new Error(`X trends feed returned ${response.status}`);

    const data = await response.json();
    if (version !== selectionVersion) return [];
    if (data.error) throw new Error(data.error);

    return (data.items || []).map(item => ({
      kind: 'x',
      ...item,
      capturedAt: data.updatedAt
    }));
  }

  /* ---------- Lead video: video only, no title ---------- */

  async function loadFeaturedVideo(version) {
    const path = countryFeed()?.youtubePath;
    const hero = document.getElementById('lead-video');
    const lead = document.querySelector('.lead');
    if (!hero || !lead) return;

    hero.hidden = true;
    hero.innerHTML = '';
    lead.classList.remove('has-feature-video', 'is-playing');

    try {
      if (!path) throw new Error('No country video feed is configured.');

      const response = await fetch(`${path}?featured=${Date.now()}`, { cache: 'no-store' });
      if (!response.ok) throw new Error(`YouTube feed returned ${response.status}`);

      const data = await response.json();
      if (version !== selectionVersion) return;

      const video = (data.items || [])[0];
      if (data.error || !video || !/^[-\w]{11}$/.test(video.id)) {
        throw new Error(data.error || 'No popular video is available.');
      }

      hero.hidden = false;
      hero.innerHTML = `
        <button class="featured-video" type="button"
                data-feature-video="${esc(video.id)}"
                aria-label="Play top trending video: ${esc(video.title)}">
          <img data-video-thumb="${esc(video.id)}" data-quality="0"
               src="${youtubeThumbnail(video.id)}" alt="">
          <span class="featured-play" aria-hidden="true">▶</span>
        </button>
      `;
      lead.classList.add('has-feature-video');
    } catch (error) {
      if (version !== selectionVersion) return;
      console.warn('Could not load featured YouTube video:', error);
    }
  }

  /* ---------- Compact list on the right ---------- */

  function renderCompact(items) {
    const list = document.getElementById('trend-list');

    list.innerHTML = items.slice(0, 5).map((item, index) => {
      const secondary = item.kind === 'video'
        ? `${esc(item.category || 'YouTube')} · ${esc(item.channel)}`
        : item.kind === 'manual'
          ? `${esc(item.category)} · Google Trends`
          : item.kind === 'x'
            ? 'X / Twitter · Trending topic'
            : `${esc(item.category || 'Search trend')} · Google Search`;

      const volume = item.kind === 'video'
        ? `${countText(item.views)} views`
        : item.kind === 'manual'
          ? `${item.searchInterest ?? '—'} / 100`
          : item.kind === 'x' && item.tweetCount
            ? `${countText(item.tweetCount)} posts`
            : esc(item.traffic || '—');

      const destination = item.kind === 'video'
        ? item.url
        : item.kind === 'x'
          ? item.url
          : item.news?.[0]?.url ||
            `https://trends.google.com/explore?geo=${encodeURIComponent(state.country)}&q=${encodeURIComponent(item.title)}`;

      const photo = item.kind === 'search' && item.image
        ? `<a class="trend-photo-link" href="${esc(destination)}" target="_blank" rel="noreferrer"
              aria-label="Related article for ${esc(item.title)}">
             <img data-trend-image loading="lazy" src="${esc(item.image)}"
                  alt="${esc(item.news?.[0]?.title || item.title)}">
           </a>`
        : '';

      return `
        <article class="trend-row">
          <div class="term">
            <span class="rank">${String(index + 1).padStart(2, '0')}</span>
            <span class="term-copy">
              <strong><a class="trend-term-link" href="${esc(destination)}" target="_blank" rel="noreferrer">${esc(item.title)}</a></strong>
              <small>${secondary}</small>
            </span>
            ${photo}
          </div>
          <span class="volume">${volume}</span>
          <span class="growth live-status">${item.kind === 'video' ? 'VIDEO' : item.kind === 'x' ? 'X' : item.kind === 'manual' ? esc(item.change || 'SIGNAL') : 'TREND'}</span>
          <span class="updated">${esc(itemTime(item))}</span>
        </article>
      `;
    }).join('') || `<div class="empty">${searchQuery ? 'No loaded trends match your search.' : 'No items match this section.'}</div>`;
  }

  /* ---------- Magazine feed cards ---------- */

  function cardMarkup(item, index, featured = false) {
    const number = String(index + 1).padStart(2, '0');
    const kindClass = item.kind === 'video'
      ? 'video-card'
      : item.kind === 'x'
        ? 'x-card'
        : item.kind === 'manual'
          ? 'manual-card'
          : 'search-card';

    const cardClass = `stream-card magazine-card ${featured ? 'is-feature' : ''} ${kindClass}`;

    if (item.kind === 'video') {
      return `
        <article class="${cardClass}">
          <button class="video-thumb card-media" type="button"
                  data-play-video="${esc(item.id)}"
                  aria-label="Play ${esc(item.title)}">
            <img loading="lazy" data-video-thumb="${esc(item.id)}" data-quality="0"
                 src="${youtubeThumbnail(item.id)}" alt="">
            <span class="play-mark" aria-hidden="true">▶</span>
            <span class="card-index">${number}</span>
          </button>
          <div class="stream-copy card-body">
            <span class="tag">YOUTUBE · ${esc(item.category || 'POPULAR')}</span>
            <h3><button class="title-play" type="button" data-play-video="${esc(item.id)}">${esc(item.title)}</button></h3>
            <p class="card-dek">${esc(item.channel)} · ${countText(item.views)} views</p>
            <div class="card-meta">
              <span>Published ${esc(itemTime(item))}</span>
              <span>Video</span>
            </div>
          </div>
        </article>
      `;
    }

    if (item.kind === 'x') {
      return `
        <article class="${cardClass}">
          <div class="card-media card-placeholder" aria-hidden="true">
            <span class="card-index">${number}</span>
            <strong>𝕏</strong>
          </div>
          <div class="stream-copy card-body">
            <span class="tag">X · ${esc(countryName(state.country))} TREND</span>
            <h3><a href="${esc(item.url)}" target="_blank" rel="noreferrer">${esc(item.title)}</a></h3>
            <p class="card-dek">${item.tweetCount ? `${countText(item.tweetCount)} posts` : 'Trending on X'} · trending in ${esc(countryName(state.country))}</p>
            <div class="card-meta">
              <span>Source: X API</span>
              <span>${esc(itemTime(item))}</span>
            </div>
          </div>
        </article>
      `;
    }

    if (item.kind === 'manual') {
      return `
        <article class="${cardClass}">
          <div class="card-media card-placeholder" aria-hidden="true">
            <span class="card-index">${number}</span>
            <strong>GT</strong>
          </div>
          <div class="stream-copy card-body">
            <span class="tag">GOOGLE TRENDS RWANDA · ${esc(item.category)}</span>
            <h3>${esc(item.title)}</h3>
            <p class="card-dek">${esc(item.body)}</p>
            <div class="card-meta">
              <span>Google Trends</span>
              <a class="manual-source" href="${esc(item.sourceUrl)}" target="_blank" rel="noreferrer">Open Explore ↗</a>
            </div>
          </div>
        </article>
      `;
    }

    const explore = `https://trends.google.com/explore?geo=${encodeURIComponent(state.country)}&q=${encodeURIComponent(item.title)}`;
    const destination = item.news?.[0]?.url || explore;
    const news = (item.news || []).slice(0, 2).map(story => `
      <a class="news-link" href="${esc(story.url)}" target="_blank" rel="noreferrer">
        ${esc(story.title)} <span>↗ ${esc(story.source)}</span>
      </a>
    `).join('');

    const media = item.image
      ? `<a class="search-thumb card-media" href="${esc(destination)}" target="_blank" rel="noreferrer">
           <img data-trend-image loading="lazy" src="${esc(item.image)}"
                alt="${esc(item.news?.[0]?.title || item.title)}">
           <span class="card-index">${number}</span>
         </a>`
      : `<a class="card-media card-placeholder" href="${esc(destination)}" target="_blank" rel="noreferrer"
            aria-label="Open ${esc(item.title)}">
           <span class="card-index">${number}</span>
           <strong>TREND</strong>
         </a>`;

    return `
      <article class="${cardClass}">
        ${media}
        <div class="stream-copy card-body">
          <span class="tag">GOOGLE SEARCH · ${esc(item.category || 'TRENDING')}</span>
          <h3><a href="${esc(destination)}" target="_blank" rel="noreferrer">${esc(item.title)}</a></h3>
          <p class="card-dek">${esc(item.traffic || 'Approximate traffic unavailable')} estimated searches · trending in ${esc(countryName(state.country))}</p>
          ${news ? `<div class="news-links">${news}</div>` : ''}
          <div class="card-meta">
            <span>Snapshot ${esc(itemTime(item))}</span>
            <span>Search</span>
          </div>
        </div>
      </article>
    `;
  }

  /* ---------- Pagination ---------- */

  function updateResultCount() {
    const result = document.getElementById('result-count');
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
    const total = Math.ceil(visible.length / 10);
    const pageEl = document.getElementById('feed-page');

    if (!visible.length) {
      pageEl.textContent = searchQuery ? 'No matching items' : 'No items loaded';
    } else {
      pageEl.textContent = `Page ${feedPage + 1} of ${total} · ${visible.length} item${visible.length === 1 ? '' : 's'}`;
    }

    document.getElementById('feed-prev').disabled = feedPage <= 0;

    const canLoadOlder = state.platform === 'Google Search' && googleDayIndex < googleDays.length - 1;
    document.getElementById('feed-next').disabled = feedPage + 1 >= total && !canLoadOlder;

    updateResultCount();
  }

  function renderFeedPage() {
    const stream = document.getElementById('feed-stream');
    const visible = visibleFeed();
    const start = feedPage * 10;
    const pageItems = visible.slice(start, start + 10);

    stream.innerHTML = pageItems.length
      ? pageItems.map((item, index) => cardMarkup(item, start + index, index === 0)).join('')
      : `<div class="magazine-empty">
           <strong>${searchQuery ? 'No matching stories' : 'No stories loaded'}</strong>
           <p>${searchQuery ? 'Try a shorter keyword or clear the search.' : 'Choose another country or platform.'}</p>
         </div>`;

    updatePagination();
  }

  async function goNextPage() {
    const version = selectionVersion;
    let visible = visibleFeed();
    const nextStart = (feedPage + 1) * 10;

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
          document.getElementById('feed-page').textContent = `Could not load another page: ${error.message}`;
          return;
        }
      }
    }

    if (nextStart < visible.length) {
      feedPage++;
      renderFeedPage();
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

  /* ---------- Load selected country/platform ---------- */

  async function loadSelected() {
    const version = ++selectionVersion;

    loadFeaturedVideo(version);

    feedQueue = [];
    feedPage = 0;
    googleDayIndex = 0;
    googleDays = countryFeed()?.googleDays || [];
    lastUpdate = '';

    document.getElementById('feed-stream').innerHTML = '';
    document.getElementById('feed-page').textContent = 'Fetching current source data…';
    renderCompact([]);

    const feed = countryFeed();

    try {
      if (state.country === 'RW' && state.platform === 'Google Search') {
        const response = await fetch('data/rwanda-notes.json', { cache: 'no-store' });
        if (!response.ok) throw new Error('Rwanda editor notes are unavailable.');

        const notes = await response.json();
        feedQueue = filtered((notes.items || []).map(item => ({
          kind: 'manual',
          ...item,
          capturedAt: notes.capturedAt
        })));

        document.getElementById('rwanda-scraps').hidden = false;
        document.querySelector('#rwanda-scraps .eyebrow').textContent = 'GOOGLE TRENDS · RWANDA';
        document.querySelector('#rwanda-scraps .scraps-head h2').textContent = 'Top and rising searches';
        document.querySelector('#rwanda-scraps .manual-stamp').textContent = notes.timeframe.toUpperCase();
        document.querySelector('#rwanda-scraps .scraps-head p').textContent =
          `${notes.editorialNote} · captured ${new Date(notes.capturedAt).toLocaleString()}`;

        document.getElementById('rwanda-notes').innerHTML = (notes.editorNotes || []).map(item => `
          <article class="scrap">
            <span>EDITOR’S READ · ${esc(item.category)}</span>
            <h3>${esc(item.title)}</h3>
            <p>${esc(item.body)}</p>
          </article>
        `).join('');
      } else if (state.platform === 'Google Search') {
        document.getElementById('rwanda-scraps').hidden = true;
        if (!googleDays.length) throw new Error(feed?.googleError || 'No Google Trends history has been published yet.');
        feedQueue = await fetchGoogleDay(googleDays[0], version);
      } else if (state.platform === 'YouTube') {
        document.getElementById('rwanda-scraps').hidden = true;
        feedQueue = await fetchYouTubeFeed(version);
      } else if (state.platform === 'X / Twitter') {
        document.getElementById('rwanda-scraps').hidden = true;
        feedQueue = await fetchXFeed(version);
      } else {
        document.getElementById('rwanda-scraps').hidden = state.country !== 'RW';
        throw new Error(`${state.platform} does not have an approved data feed connected.`);
      }

      if (version !== selectionVersion) return;

      const update = state.country === 'RW' && state.platform === 'Google Search'
        ? feedQueue[0]?.capturedAt
        : state.platform === 'YouTube'
          ? feed?.youtubeUpdatedAt
          : state.platform === 'X / Twitter'
            ? feed?.xUpdatedAt
            : feed?.googleUpdatedAt;

      lastUpdate = update || '';

      renderCompact(visibleFeed());
      renderFeedPage();
    } catch (error) {
      if (version !== selectionVersion) return;

      document.getElementById('trend-list').innerHTML = `
        <div class="source-empty">
          <strong>${esc(state.platform)} data unavailable.</strong>
          <p>${esc(error.message)}</p>
          <a href="${platformUrl(state.platform)}" target="_blank" rel="noreferrer">Open source ↗</a>
        </div>
      `;

      document.getElementById('feed-stream').innerHTML = `
        <div class="magazine-empty">
          <strong>${esc(state.platform)} data unavailable</strong>
          <p>${esc(error.message)}</p>
        </div>
      `;

      document.getElementById('result-count').textContent = 'No sample content displayed';
      document.getElementById('feed-page').textContent = 'Source connection needed.';
      document.getElementById('feed-prev').disabled = true;
      document.getElementById('feed-next').disabled = true;
    }
  }

  /* ---------- Header / panel labels ---------- */

  function render() {
    const name = countryName(state.country);

    renderWorldConsole();

    document.getElementById('country-heading').textContent = name;
    document.getElementById('panel-kind').textContent =
      state.platform === 'YouTube' ? 'videos' :
      state.platform === 'X / Twitter' ? 'topics' : 'searches';

    document.getElementById('volume-label').textContent =
      state.country === 'RW' && state.platform === 'Google Search' ? 'INDEX' :
      state.platform === 'YouTube' ? 'VIEWS' :
      state.platform === 'X / Twitter' ? 'POSTS' : 'SEARCHES';

    document.getElementById('table-label').textContent =
      state.country === 'RW' && state.platform === 'Google Search' ? 'GOOGLE QUERY' :
      state.platform === 'YouTube' ? 'POPULAR VIDEO' :
      state.platform === 'X / Twitter' ? 'X TREND' : 'TRENDING QUERY';

    document.getElementById('edition-name').textContent = name;
    document.getElementById('stream-country').textContent = name;
    document.getElementById('region-label').textContent = name;
    document.getElementById('country-source-link').href = platformUrl(state.platform);

    document.querySelectorAll('.platform').forEach(button => {
      button.classList.toggle('active', button.dataset.platform === state.platform);
    });

    const feed = countryFeed();
    document.getElementById('source-link').href = platformUrl(state.platform);

    document.getElementById('rwanda-scraps').hidden =
      state.country !== 'RW' || state.platform !== 'Google Search';

    document.getElementById('panel-desc').textContent =
      state.country === 'RW' && state.platform === 'Google Search'
        ? 'Google Trends Explore · Past year · manually captured snapshot'
        : state.platform === 'YouTube'
          ? 'YouTube · Most popular chart by country'
          : state.platform === 'X / Twitter'
            ? 'X API · country trends · updated on manual refresh'
            : 'Google Trends · Explore and Trending Now';

    document.querySelector('.section-kicker .eyebrow').textContent =
      state.country === 'RW' ? 'THE RWANDA EDITION' : 'THE GLOBAL BRIEFING';

    document.getElementById('stream-description').textContent =
      state.platform === 'X / Twitter'
        ? `X trend topics for ${name} · select a topic to view it on X.`
        : state.category === 'Technology'
          ? 'Live technology stories and videos, filtered from connected country feeds.'
          : state.country === 'RW' && state.platform === 'Google Search'
            ? 'Google Trends Explore past-year snapshot · top and rising searches, ten entries per page.'
            : state.platform === 'YouTube'
              ? 'YouTube country chart · select a video to play it here.'
              : 'Latest Google Trends snapshot · magazine cards, ten stories at a time.';

    document.querySelector('.more-feed-head h2').innerHTML =
      state.platform === 'X / Twitter'
        ? `X trends · ${esc(name)}`
        : state.category === 'Technology'
          ? 'The Technology Desk'
          : state.country === 'RW' && state.platform === 'Google Search'
            ? 'Rwanda · Google Trends signals'
            : `More from <span id="stream-country">${esc(name)}</span>`;

    document.getElementById('source-note').textContent =
      state.country === 'RW' && state.platform === 'Google Search'
        ? 'Source: Google Trends Explore · Rwanda · Past year. Search-interest indices are relative to the selected timeframe and are not search counts.'
        : state.platform === 'YouTube'
          ? 'Source: YouTube Data API · country-specific mostPopular chart. Video details are returned by YouTube.'
          : state.platform === 'X / Twitter'
            ? 'Source: X Trends API · country-level trending topics, refreshed manually.'
            : 'Source: Google Trends RSS. Each query opens its Google Explore country view; traffic is approximate.';

    document.getElementById('feed-state').textContent =
      state.platform === 'X / Twitter'
        ? (feed?.xUpdatedAt ? 'LIVE' : 'WAIT')
        : (feed ? 'LIVE' : 'WAIT');

    loadSelected();
  }

  async function loadTrends() {
    const button = document.getElementById('refresh-trends');
    button.disabled = true;
    button.textContent = 'FETCHING…';
    document.getElementById('feed-state').textContent = '…';

    try {
      const response = await fetch(`data/trends.json?t=${Date.now()}`, { cache: 'no-store' });
      if (!response.ok) throw new Error(`Feed index returned ${response.status}`);

      trendData = await response.json();
      document.getElementById('region-detail').textContent =
        `Index updated ${new Date(trendData.generatedAt).toLocaleString()}`;
    } catch (error) {
      document.getElementById('region-detail').textContent = 'Feed refresh pending on GitHub Pages';
      console.warn('Could not load live trend index:', error);
    } finally {
      button.disabled = false;
      button.textContent = 'FETCH LATEST ↻';
      render();
    }
  }

  /* ---------- Events ---------- */

  document.getElementById('today').textContent =
    new Intl.DateTimeFormat('en', { weekday: 'long', month: 'long', day: 'numeric' })
      .format(new Date())
      .toUpperCase();

  document.getElementById('country-filter').addEventListener('change', event => {
    state.country = event.target.value;
    const url = new URL(location.href);
    url.searchParams.set('edition', state.country);
    history.replaceState(null, '', url);
    render();
  });

  document.getElementById('category-filter').addEventListener('change', event => {
    state.category = event.target.value;
    render();
  });

  document.querySelector('.platforms').addEventListener('click', event => {
    const button = event.target.closest('[data-platform]');
    if (!button) return;
    state.platform = button.dataset.platform;
    render();
  });

  const searchForm = document.getElementById('search-form');
  const searchInput = document.getElementById('search-input');
  const searchClear = document.getElementById('search-clear');
  let searchTimer;

  searchForm.addEventListener('submit', event => {
    event.preventDefault();
    clearTimeout(searchTimer);
    applySearch(searchInput.value);
  });

  searchInput.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => applySearch(searchInput.value), 160);
  });

  searchClear.addEventListener('click', () => {
    searchInput.value = '';
    applySearch('');
    searchInput.focus();
  });

  document.querySelectorAll('[data-category]').forEach(link => {
    link.addEventListener('click', event => {
      const inNav = !!link.closest('.nav');
      if (inNav && isRwandaPage) return;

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

        document.getElementById('category-filter').value = category;
        document.querySelectorAll('.nav a').forEach(item => {
          item.classList.toggle('active', item === link);
        });

        render();

        document.getElementById(category === 'All sections' ? 'top' : 'live-stream')
          .scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }

      state.category = link.dataset.category;
      document.getElementById('category-filter').value = state.category;
      render();
    });
  });

  document.getElementById('refresh-trends').addEventListener('click', loadTrends);

  document.querySelector('.lead').addEventListener('click', event => {
    const button = event.target.closest('[data-feature-video]');
    if (!button) return;

    const id = button.dataset.featureVideo;
    if (!/^[\w-]{11}$/.test(id)) return;

    document.getElementById('lead-video').innerHTML = `
      <div class="featured-player">
        <iframe src="https://www.youtube-nocookie.com/embed/${id}?autoplay=1"
                title="Top trending YouTube video"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                referrerpolicy="strict-origin-when-cross-origin"
                allowfullscreen></iframe>
      </div>
    `;
    document.querySelector('.lead').classList.add('is-playing');
  });

  document.addEventListener('error', event => {
    const image = event.target;
    if (!(image instanceof HTMLImageElement)) return;

    if (image.matches('[data-trend-image]')) {
      const media = image.closest('.card-media');
      if (media) {
        const index = media.querySelector('.card-index')?.outerHTML || '';
        media.outerHTML = `
          <div class="card-media card-placeholder" aria-hidden="true">
            ${index}
            <strong>TREND</strong>
          </div>
        `;
      }
      return;
    }

    if (!image.matches('[data-video-thumb]')) return;

    const qualities = ['maxresdefault', 'sddefault', 'hqdefault', 'mqdefault'];
    const next = Number(image.dataset.quality || 0) + 1;
    image.dataset.quality = String(next);

    if (next >= qualities.length) {
      image.style.display = 'none';
      return;
    }

    image.src = `https://i.ytimg.com/vi/${image.dataset.videoThumb}/${qualities[next]}.jpg`;
  }, true);

  document.getElementById('feed-stream').addEventListener('click', event => {
    const button = event.target.closest('[data-play-video]');
    if (!button) return;

    const id = button.dataset.playVideo;
    if (!/^[\w-]{11}$/.test(id)) return;

    const card = button.closest('.video-card');
    if (!card) return;

    const media = card.querySelector('.video-thumb');
    if (!media) return;

    media.outerHTML = `
      <div class="video-player card-media">
        <iframe src="https://www.youtube-nocookie.com/embed/${id}?autoplay=1"
                title="YouTube video player"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                referrerpolicy="strict-origin-when-cross-origin"
                allowfullscreen></iframe>
      </div>
    `;
  });

  document.getElementById('feed-prev').addEventListener('click', () => {
    if (feedPage > 0) {
      feedPage--;
      renderFeedPage();
    }
  });

  document.getElementById('feed-next').addEventListener('click', goNextPage);

  loadTrends();
})();
