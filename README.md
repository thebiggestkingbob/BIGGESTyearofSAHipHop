# The Biggest Year of Hip Hop

South African hip-hop discovery site. [Production](https://biggestyearofsahiphop.vercel.app/)

Run locally with `python3 -m http.server 8000 --directory dist`. Vercel publishes dist from main. The frontend uses plain JavaScript, Spotify’s iframe API and remotely hosted artwork.

## Catalogue

The release array stores album-level credits. Tracks are ordered arrays of title, duration, Spotify ID and song credits. Artist profiles and portraits are in artists.js. The site counts unique album artists, including groups. Featured performers appear in song searches.

## Local social prototype

Profiles are display names on this device, without authentication. Data for all local profiles lives under biggest:v2 in localStorage. Plays count on a Spotify playback event. Likes are unique per profile and song. Hot songs require both plays and likes and rank by their sum. No sample listeners or public data. Replace local persistence with authenticated storage and per-user permissions before public account use.

## Playback

One controller stays mounted when switching views. Spotify determines availability and preview length. The player expands for direct Spotify interaction when required. The site never handles Spotify credentials.
