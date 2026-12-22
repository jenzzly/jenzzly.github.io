# The World Signal

Static GitHub Pages newsroom. The interface is plain JavaScript; a scheduled GitHub Actions job refreshes the data file.

## Live feeds

- Google Search: country-specific Google Trends Trending Now RSS, refreshed every 30 minutes. The feed index is `data/trends.json`; country/day history is stored under `data/feeds/google/` for scrollback. Google RSS provides approximate traffic buckets and related news links, not exact search counts or an Explore API.
- YouTube: YouTube Data API `videos.list` with `chart=mostPopular`, refreshed by country. Add a repository Actions secret named `YOUTUBE_API_KEY` to enable it. Restrict the key to YouTube Data API v3 in Google Cloud.
- Infinite scroll fetches the selected country’s current Google history file first, then requests older daily files as you reach the bottom. YouTube data is also rendered in small batches.

## Enable YouTube data

In the GitHub repository, open **Settings → Secrets and variables → Actions → New repository secret**. Set the name to `YOUTUBE_API_KEY` and the value to a Google Cloud API key with YouTube Data API v3 enabled. Do not put the key in a committed JavaScript file.

The refresh workflow runs on pushes affecting the feed script and every 30 minutes. You can also start it from **Actions → Refresh Google Trends feed → Run workflow**.

Google Trends category labels are inferred from query text because the public RSS feed does not include category metadata. YouTube categories come from the YouTube API response.

Google currently returns no Trending Now RSS results for Rwanda. The site defaults to the United States feed so the homepage has live content; Rwanda remains selectable and its Google Explore link is available from the source controls.
