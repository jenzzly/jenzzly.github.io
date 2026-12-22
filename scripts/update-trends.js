import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';

const regions = {
  RW: 'Rwanda', US: 'United States', GB: 'United Kingdom', CA: 'Canada',
  AU: 'Australia', DE: 'Germany', FR: 'France', ES: 'Spain', IT: 'Italy',
  BE: 'Belgium', BR: 'Brazil', MX: 'Mexico', AR: 'Argentina', CO: 'Colombia',
  ZA: 'South Africa', EG: 'Egypt', NG: 'Nigeria', GH: 'Ghana', KE: 'Kenya',
  ET: 'Ethiopia', TZ: 'Tanzania', IN: 'India', PK: 'Pakistan', ID: 'Indonesia',
  JP: 'Japan', KR: 'South Korea', RU: 'Russia', SA: 'Saudi Arabia',
  TR: 'Türkiye', TH: 'Thailand', VN: 'Vietnam', HK: 'Hong Kong'
};

const categoryNames = {
  '1':'Movies','2':'Autos & Vehicles','10':'Music','15':'Pets & Animals',
  '17':'Sports','19':'Travel','20':'Gaming','22':'People & Blogs','23':'Comedy',
  '24':'Entertainment','25':'News','26':'Howto & Style','27':'Education',
  '28':'Technology','29':'Nonprofits'
};

const decodeXml = value => String(value)
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/&amp;/g, '&')
  .replace(/&lt;/g, '<')
  .replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"')
  .replace(/&#39;|&apos;/g, "'")
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&#x([\da-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .trim();

function tag(xml, name) {
  const safe = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = xml.match(new RegExp(`<(?:[\\w.-]+:)?${safe}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/(?:[\\w.-]+:)?${safe}\\s*>`, 'i'));
  return match ? decodeXml(match[1].replace(/<[^>]+>/g, '')) : '';
}

function classify(query) {
  const value = query.toLowerCase();
  if (/football|soccer|basketball|cricket|match|league|fc\b|score|cup|olympic|nba|nfl|tennis/.test(value)) return 'Sports';
  if (/song|music|singer|album|concert|lyrics|artist|band/.test(value)) return 'Music';
  if (/movie|film|cinema|trailer|series|actor|actress|netflix|anime/.test(value)) return 'Movies';
  if (/ai\b|technology|tech|iphone|android|software|app\b|computer|robot/.test(value)) return 'Technology';
  return 'News';
}

function newsStories(item) {
  return [...item.matchAll(/<(?:[\w.-]+:)?news_item(?:\s[^>]*)?>([\s\S]*?)<\/(?:[\w.-]+:)?news_item\s*>/gi)]
    .map(([, news]) => ({
      title: tag(news, 'news_item_title'),
      url: tag(news, 'news_item_url'),
      source: tag(news, 'news_item_source'),
      picture: tag(news, 'news_item_picture') || ''
    }))
    .filter(story => story.title && /^https?:\/\//i.test(story.url));
}

function parseGoogle(xml) {
  return [...xml.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi)]
    .map(([, item]) => {
      const title = tag(item, 'title');
      if (!title) return null;

      const date = new Date(tag(item, 'pubDate'));
      const news = newsStories(item);
      const rssPicture = news.find(story => story.picture)?.picture || tag(item, 'picture') || '';
      const pictureSource = news.find(story => story.picture)?.source || 'Google Trends';
      const cleanNews = news.map(({ picture, ...rest }) => rest);

      return {
        title,
        traffic: tag(item, 'approx_traffic') || '—',
        category: classify(title),
        started: Number.isNaN(date.valueOf()) ? '' : date.toISOString(),
        news: cleanNews,
        ...(rssPicture ? { image: rssPicture, imageSource: pictureSource } : {})
      };
    })
    .filter(Boolean);
}

async function articlePreviewImage(url) {
  try {
    const response = await fetch(url, {
      headers: { 'user-agent': 'WorldSignal/1.0 (article preview)' },
      signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) return '';

    const html = (await response.text()).slice(0, 250000);
    const metas = [...html.matchAll(/<meta\b[^>]*>/gi)].map(match => match[0]);
    const meta = metas.find(tagText =>
      /\b(?:property|name)\s*=\s*["'](?:og:image(?::secure_url)?|twitter:image(?::src)?)["']/i.test(tagText)
    );
    if (!meta) return '';

    const match = meta.match(/\bcontent\s*=\s*["']([^"']+)/i);
    if (!match) return '';

    let image = match[1].replace(/&amp;/g, '&').trim();
    if (image.startsWith('//')) image = `https:${image}`;
    return /^https?:\/\//i.test(image) ? image : '';
  } catch {
    return '';
  }
}

/* Global image-fetch limiter */
const imageQueue = [];
let activeFetches = 0;
const MAX_FETCHES = 8;

function pumpImageQueue() {
  while (activeFetches < MAX_FETCHES && imageQueue.length) {
    const task = imageQueue.shift();
    task();
  }
}

function limitedFetchImage(url) {
  return new Promise(resolve => {
    imageQueue.push(async () => {
      activeFetches++;
      let result = '';
      try {
        result = await articlePreviewImage(url);
      } finally {
        activeFetches--;
        resolve(result);
        pumpImageQueue();
      }
    });
    pumpImageQueue();
  });
}

async function fetchGoogle(code) {
  const response = await fetch(`https://trends.google.com/trending/rss?geo=${code}`, {
    headers: { 'user-agent': 'TheWorldSignal/1.0 (GitHub Pages trend monitor)' },
    signal: AbortSignal.timeout(25000)
  });
  if (!response.ok) throw new Error(`Google Trends returned HTTP ${response.status}`);

  const items = parseGoogle(await response.text());
  if (!items.length) throw new Error('Google Trends returned no search items');
  return items;
}

async function fetchYouTube(code, key) {
  if (!key) return { items: [], error: 'Add a YOUTUBE_API_KEY GitHub Actions secret to enable live YouTube charts.' };

  const items = [];
  let pageToken = '';

  for (let page = 0; page < 4; page++) {
    const url = new URL('https://youtube.googleapis.com/youtube/v3/videos');
    url.search = new URLSearchParams({
      part: 'snippet,statistics,contentDetails',
      chart: 'mostPopular',
      regionCode: code,
      maxResults: '50',
      key,
      ...(pageToken ? { pageToken } : {})
    }).toString();

    const response = await fetch(url, { signal: AbortSignal.timeout(25000) });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error?.message || `YouTube returned HTTP ${response.status}`);

    items.push(...(body.items || []).map(video => {
      const thumbs = video.snippet?.thumbnails || {};
      return {
        id: video.id,
        title: video.snippet?.title || '',
        channel: video.snippet?.channelTitle || '',
        category: categoryNames[video.snippet?.categoryId] || 'Video',
        publishedAt: video.snippet?.publishedAt || '',
        thumbnail: thumbs.maxres?.url || thumbs.standard?.url || thumbs.high?.url || thumbs.medium?.url || thumbs.default?.url || '',
        views: Number(video.statistics?.viewCount || 0),
        url: `https://www.youtube.com/watch?v=${encodeURIComponent(video.id)}`
      };
    }));

    pageToken = body.nextPageToken || '';
    if (!pageToken) break;
  }

  return { items, error: items.length ? '' : 'YouTube returned no popular videos for this region.' };
}

const readJson = async path => {
  try { return JSON.parse(await readFile(path, 'utf8')); } catch { return null; }
};

const capturedAt = new Date().toISOString();
const dayKey = capturedAt.slice(0, 10);
const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
const previous = await readJson('data/trends.json') || { countries: {} };
const manifestCountries = {};

await Promise.all(Object.entries(regions).map(async ([code, name]) => {
  const old = previous.countries?.[code] || {};

  const [googleResult, youtubeResult] = await Promise.allSettled([
    fetchGoogle(code),
    fetchYouTube(code, process.env.YOUTUBE_API_KEY)
  ]);

  const googlePath = `data/feeds/google/${code}`;
  await mkdir(googlePath, { recursive: true });

  let googleDays = (old.googleDays || []).filter(day => Date.parse(`${day}T00:00:00Z`) >= cutoff);
  let googleError = googleResult.status === 'rejected' ? googleResult.reason.message : '';
  let googleUpdatedAt = old.googleUpdatedAt || null;

  if (googleResult.status === 'fulfilled') {
    const priorDay = await readJson(`${googlePath}/${dayKey}.json`);
    const snapshots = priorDay?.snapshots || [];

    const oldImages = new Map(
      snapshots
        .flatMap(snapshot => snapshot.items || [])
        .filter(item => item.image)
        .map(item => [
          item.title.toLowerCase(),
          {
            image: item.image,
            imageSource: item.imageSource || item.news?.[0]?.source || 'Related coverage'
          }
        ])
    );

    const items = googleResult.value.map(item => ({
      ...item,
      ...(oldImages.has(item.title.toLowerCase()) ? oldImages.get(item.title.toLowerCase()) : {})
    }));

    if (!snapshots.length) {
      const targets = items.slice(0, 10).filter(item => !item.image);
      await Promise.all(targets.map(async item => {
        for (const story of (item.news || []).slice(0, 2)) {
          const image = await limitedFetchImage(story.url);
          if (image) {
            item.image = image;
            item.imageSource = story.source || 'Related coverage';
            break;
          }
        }
      }));
    }

    snapshots.push({ capturedAt, items });

    await writeFile(
      `${googlePath}/${dayKey}.json`,
      `${JSON.stringify({ country: code, date: dayKey, snapshots }, null, 2)}\n`
    );

    googleDays = [dayKey, ...googleDays.filter(day => day !== dayKey)];
    googleUpdatedAt = capturedAt;
    googleError = '';
  }

  googleDays = [...new Set(googleDays)].sort().reverse();

  const existingFiles = await readdir(googlePath).catch(() => []);
  await Promise.all(
    existingFiles
      .filter(file =>
        /^\d{4}-\d{2}-\d{2}\.json$/.test(file) &&
        Date.parse(`${file.slice(0, 10)}T00:00:00Z`) < cutoff
      )
      .map(file => rm(`${googlePath}/${file}`, { force: true }))
  );

  const youtubePath = `data/feeds/youtube/${code}.json`;
  await mkdir('data/feeds/youtube', { recursive: true });

  const youtube = youtubeResult.status === 'fulfilled'
    ? youtubeResult.value
    : { items: [], error: youtubeResult.reason.message };

  if (youtubeResult.status === 'fulfilled') {
    await writeFile(
      youtubePath,
      `${JSON.stringify({ country: code, updatedAt: capturedAt, ...youtube }, null, 2)}\n`
    );
  }

  manifestCountries[code] = {
    ...old,
    name,
    googleDays,
    googleUpdatedAt,
    googleError,
    youtubePath,
    youtubeUpdatedAt: youtubeResult.status === 'fulfilled' ? capturedAt : old.youtubeUpdatedAt || null,
    youtubeError: youtubeResult.status === 'rejected' ? youtubeResult.reason.message : youtube.error || '',
    xPath: old.xPath || '',
    xUpdatedAt: old.xUpdatedAt || null,
    xError: old.xError || ''
  };

  console.log(
    `${code}: Google ${googleResult.status === 'fulfilled' ? googleResult.value.length : 'unavailable'}; YouTube ${youtube.items.length || 'unavailable'}`
  );
}));

await writeFile(
  'data/trends.json',
  `${JSON.stringify({
    source: 'Google Trends RSS and YouTube Data API',
    generatedAt: capturedAt,
    countries: manifestCountries
  }, null, 2)}\n`
);
