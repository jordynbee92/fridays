# Fridays

New music from the artists I follow, plus upcoming albums and shows near Little Rock and Memphis. Plain HTML, CSS and JavaScript with no build step, so any static host works. To run it here: `python3 -m http.server` in this folder.

- `releases.json`, `shows.json`: the data. Replace them to refresh the app.
- `art.json`: cover addresses and page colors. After changing `releases.json`, run `python3 tools/get_art.py` (new upcoming or touring artists also need a file of Spotify artist IDs, see the script; needs Pillow, open.spotify.com and i.scdn.co). Releases missing from it still find their cover when the page loads.
- Playback uses Spotify's embedded player. Full songs need a Spotify Premium sign-in in the same browser; otherwise it plays previews.
