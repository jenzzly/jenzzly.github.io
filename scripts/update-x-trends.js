import { mkdir, readFile, writeFile } from 'node:fs/promises';

const countries = {
  RW: 'Rwanda', US: 'United States', GB: 'United Kingdom', CA: 'Canada',
  AU: 'Australia', DE: 'Germany', FR: 'France', ES: 'Spain', IT: 'Italy',
  BE: 'Belgium', BR: 'Brazil', MX: 'Mexico', AR: 'Argentina', CO: 'Colombia',
  ZA: 'South Africa', EG: 'Egypt', NG: 'Nigeria', GH: 'Ghana', KE: 'Kenya',
  ET: 'Ethiopia', TZ: 'Tanzania', IN: 'India', PK: 'Pakistan', ID: 'Indonesia',
  JP: 'Japan', KR: 'South Korea', RU: 'Russia', SA: 'Saudi Arabia',
  TR: 'Türkiye', TH: 'Thailand', VN: 'Vietnam', HK: 'Hong Kong'
};

// TwexAPI country slugs. Countries not listed here get a clear xError.
const countrySlugs = {
  US: 'united-states',
  GB: 'united-kingdom',
  CA: 'canada',
  AU: 'australia',
  DE: 'germany',
  FR: 'france',
  ES: 'spain',
  IT: 'italy',
  BE: 'belgium',
  BR: 'brazil',
  MX: 'mexico',
  AR: 'argentina',
  CO: 'colombia',
  ZA: 'south-africa',
  EG: 'egypt',
  NG: 'nigeria',
  GH: 'ghana',
  KE: 'kenya',
  ET: 'ethiopia',
  TZ: 'tanzania',
  IN: 'india',
  PK: 'pakistan',
  ID: 'indonesia',
  JP: 'japan',
  KR: 'korea',
  RU: 'russia',
  SA: 'saudi-arabia',
  TR: 'turkey',
  TH: 'thailand',
  VN: 'vietnam',
  HK: 'hong-kong'
};

const token = (process.env.TWEXAPI_KEY || '').trim();

if (!token) {
  console.log('X trends refresh skipped: add the TWEXAPI_KEY Actions secret first.');
  process.exit(0);
}

// Optional: X_COUNTRY_CODES=US,GB,KE limits which countries are refreshed.
const requestedCodes = (process.env.X_COUNTRY_CODES || '')
  .split(',')
  .map(value => value.trim().toUpperCase())
  .filter(code => code && countries[code]);

const codes = requestedCodes.length ? requestedCodes : Object.keys(countries);

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function errorMessage(body, status) {
  if (body?.msg) return body.msg;
  if (body?.message) return body.message;
  if (body?.errors?.[0]?.detail) return body.errors[0].detail;
  if (Array.isArray(body?.detail)) {
    return body.detail.map(item => item?.msg || JSON.stringify(item)).join('; ');
  }
  return `TwexAPI returned HTTP ${status}`;
}

async function request(url, attempt = 0) {
  const response = await fetch(url, {
    headers: { authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(30000)
  });

  const body = await response.json().catch(() => ({}));

  // Free Starter credits allow one request every 5 seconds.
  if (response.status === 429 && attempt < 1) {
    console.warn('TwexAPI rate limit hit; waiting 10 seconds before retry.');
    await sleep(10000);
    return request(url, attempt + 1);
  }

  if (!response.ok) {
    throw new Error(errorMessage(body, response.status));
  }

  if (body.code !== undefined && Number(body.code) !== 200) {
    throw new Error(errorMessage(body, response.status));
  }

  return body;
}

function normalizeTrends(payload) {
  const raw = Array.isArray(payload?.data)
    ? payload.data
    : Array.isArray(payload?.data?.trends)
      ? payload.data.trends
      : Array.isArray(payload?.trends)
        ? payload.trends
        : [];

  return raw
    .map((trend, index) => {
      const title =
        trend.topic ||
        trend.name ||
        trend.trend_name ||
        trend.query ||
        trend.title ||
        '';

      if (!title) return null;

      const volume = Number(
        trend.tweet_volume ??
        trend.tweetCount ??
        trend.tweet_count ??
        trend.volume ??
        0
      );

      return {
        title: String(title).trim(),
        tweetCount: Number.isFinite(volume) && volume > 0 ? volume : null,
        category: trend.category || 'X / Twitter',
        url: trend.url || `https://x.com/search?q=${encodeURIComponent(title)}`,
        rank: Number(trend.rank ?? index + 1)
      };
    })
    .filter(Boolean);
}

async function loadManifest() {
  try {
    return JSON.parse(await readFile('data/trends.json', 'utf8'));
  } catch {
    return {
      source: 'Google Trends RSS and YouTube Data API',
      generatedAt: new Date().toISOString(),
      countries: {}
    };
  }
}

const capturedAt = new Date().toISOString();
const manifest = await loadManifest();
manifest.countries ||= {};

await mkdir('data/feeds/x', { recursive: true });

for (let index = 0; index < codes.length; index += 1) {
  const code = codes[index];
  const name = countries[code];
  const slug = countrySlugs[code];
  const xPath = `data/feeds/x/${code}.json`;

  if (!slug) {
    manifest.countries[code] = {
      ...manifest.countries[code],
      name,
      xPath: '',
      xUpdatedAt: null,
      xError: `TwexAPI does not publish X trends for ${name}.`
    };
    console.warn(`${code}: X trends unavailable: no TwexAPI country slug.`);
  } else {
    try {
      const payload = await request(
        `https://api.twexapi.io/twitter/${encodeURIComponent(slug)}/trending`
      );

      const items = normalizeTrends(payload);

      if (!items.length) {
        throw new Error('TwexAPI returned no trend topics.');
      }

      await writeFile(
        xPath,
        `${JSON.stringify({
          country: code,
          location: name,
          slug,
          updatedAt: capturedAt,
          items
        }, null, 2)}\n`
      );

      manifest.countries[code] = {
        ...manifest.countries[code],
        name,
        xPath,
        xUpdatedAt: capturedAt,
        xError: ''
      };

      console.log(`${code}: saved ${items.length} X trend topics from ${slug}`);
    } catch (error) {
      manifest.countries[code] = {
        ...manifest.countries[code],
        name,
        xPath: '',
        xUpdatedAt: null,
        xError: error.message
      };
      console.warn(`${code}: X trends unavailable: ${error.message}`);
    }
  }

  // 5 second spacing between countries to respect Starter rate limits.
  if (index < codes.length - 1) await sleep(5500);
}

manifest.source = 'Google Trends RSS, YouTube Data API, and X trends via TwexAPI';
manifest.xUpdatedAt = capturedAt;

await writeFile(
  'data/trends.json',
  `${JSON.stringify(manifest, null, 2)}\n`
);

console.log('X trends manifest updated.');
