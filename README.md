# The Biggest Year of Hip Hop

A South African hip-hop release catalogue for 2026. Browse 22 projects through the record carousel, artist index, or release timeline. Each release has its own tracklist and artist bios. The Biggest FM is the floating Spotify player.

[Live site](https://sa-rap-catalogue.kingbob948291.chatgpt.site)

## Run locally

From the repository root, serve the static site over HTTP.

```sh
python3 -m http.server 8000 --directory dist
```

Open http://localhost:8000. The site uses HTML, CSS and vanilla JavaScript. Spotify playback and externally hosted artwork require internet access.

## Source files

| File | Purpose |
| --- | --- |
| `dist/index.html` | Catalogue, release dialog, and radio markup |
| `dist/style.css` | Responsive layout, carousel, and glass player |
| `dist/app.js` | Navigation, catalogue interaction, and Spotify embeds |
| `dist/releases.js` | Release dates, credits, artwork, and Spotify IDs |
| `dist/artists.js` | Artist profiles and bios |
| `dist/tracks.js` | Ordered release tracklists and durations |
| `.openai/hosting.json` | Hosting configuration for the current live site |

## Spotify playback

The live site uses Spotify embeds. The radio's sign-in link opens Spotify Accounts. Full-track playback inside the site depends on a separate Spotify-approved integration and listener eligibility.

## Deploy

Publish `dist/` as static files. The hosting configuration in this repository identifies the existing ChatGPT Site. A different host can serve `dist/` directly.
