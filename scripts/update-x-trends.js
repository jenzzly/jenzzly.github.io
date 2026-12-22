import { mkdir, readFile, writeFile } from 'node:fs/promises';

const countries = {
  RW: 'Rwanda', US: 'United States', GB: 'United Kingdom', CA: 'Canada', AU: 'Australia',
  DE: 'Germany', FR: 'France', ES: 'Spain', IT: 'Italy', BE: 'Belgium', BR: 'Brazil',
  MX: 'Mexico', AR: 'Argentina', CO: 'Colombia', ZA: 'South Africa', EG: 'Egypt',
  NG: 'Nigeria', GH: 'Ghana', KE: 'Kenya', ET: 'Ethiopia', TZ: 'Tanzania', IN: 'India',
  PK: 'Pakistan', ID: 'Indonesia', JP: 'Japan', KR: 'South Korea', RU: 'Russia',
  SA: 'Saudi Arabia', TR: 'Türkiye', TH: 'Thailand', VN: 'Vietnam', HK: 'Hong Kong'
};
const token = process.env.X_BEARER_TOKEN;
await mkdir('data/feeds/x',{recursive:true});
if (!token) {
  console.log('X trends refresh skipped: add the X_BEARER_TOKEN Actions secret first.');
  process.exit(0);
}

const request = async url => {
  const response = await fetch(url, {headers:{authorization:`Bearer ${token}`},signal:AbortSignal.timeout(30000)});
  const body = await response.json();
  if (!response.ok) throw new Error(body.errors?.[0]?.detail||body.errors?.[0]?.title||body.message||`X API returned HTTP ${response.status}`);
  return body;
};
const locationsUrl = new URL('https://api.x.com/2/trends/locations');
locationsUrl.searchParams.set('trend_location.fields','country,country_code,name,place_type,woeid');
const locations = (await request(locationsUrl)).data||[];
const countryLocation = code => {
  const matches=locations.filter(location=>location.country_code===code);
  return matches.find(location=>String(location.place_type||'').toLowerCase()==='country')||matches[0];
};
const capturedAt=new Date().toISOString();
let manifest;
try { manifest=JSON.parse(await readFile('data/trends.json','utf8')); }
catch { throw new Error('Could not read the published trends manifest.'); }
manifest.countries ||= {};
const entries=Object.entries(countries);
for(let offset=0;offset<entries.length;offset+=5){
  await Promise.all(entries.slice(offset,offset+5).map(async([code,name])=>{
    const location=countryLocation(code);
    const xPath=`data/feeds/x/${code}.json`;
    if(!location){
      manifest.countries[code]={...manifest.countries[code],name,xPath,xError:`X has no country trend location for ${name}.`};
      return;
    }
    try{
      const url=new URL(`https://api.x.com/2/trends/by/woeid/${location.woeid}`);
      url.searchParams.set('max_trends','20');
      url.searchParams.set('trend.fields','trend_name,tweet_count');
      const response=await request(url);
      const items=(response.data||[]).map(trend=>({title:trend.trend_name,tweetCount:trend.tweet_count??null,category:'X / Twitter',url:`https://x.com/search?q=${encodeURIComponent(trend.trend_name)}`}));
      await mkdir('data/feeds/x',{recursive:true});
      await writeFile(xPath,`${JSON.stringify({country:code,location:location.name,updatedAt:capturedAt,items},null,2)}\n`);
      manifest.countries[code]={...manifest.countries[code],name,xPath,xUpdatedAt:capturedAt,xError:items.length?'':'X returned no trend topics.'};
      console.log(`${code}: saved ${items.length} X trend topics from ${location.name}`);
    }catch(error){
      manifest.countries[code]={...manifest.countries[code],name,xPath,xError:error.message};
      console.warn(`${code}: X trends unavailable: ${error.message}`);
    }
  }));
}
manifest.source='Google Trends RSS, YouTube Data API, and X API';
manifest.xUpdatedAt=capturedAt;
await writeFile('data/trends.json',`${JSON.stringify(manifest,null,2)}\n`);
