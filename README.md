# Keyfall

A typing PvP game: pick words to attack, shield or dig, bank and fire, and block with typed commands.
1v1, 2v2 and battle royale, with bots at any WPM.

## Play against bots
Open `index.html` in a browser, or turn on GitHub Pages for this repo
(Settings > Pages > Deploy from a branch > `main`, `/ (root)`).

## Play with friends online (Supabase)
Works from the GitHub Pages link, with nothing to install. Everyone opens the page, picks **Play online**
and types the same room code. The host presses Play. Bots fill empty slots.

The first person in a room is the host, and their browser runs the match. They should keep the tab visible;
if they leave, the room closes. A host could cheat, and anyone who knows a room code can join it, so use a
code your friends will guess less easily than `abc`.

It uses Supabase Realtime broadcast only: no tables or accounts. `supabase-config.js` holds the project URL and
publishable key, which are meant to be public. The free plan allows 100 messages a second per project,
which is plenty for a few players but too tight for a full 16-player room.

## Play on your own network
Install [Node.js](https://nodejs.org), run `node server.js` and open http://localhost:3000.
Friends on the same Wi-Fi use the other address it prints.

## Files
- `index.html`, `style.css`, `game.css`: the page and its look
- `ui.js`, `board.js`, `juice.js`: menu, match screen, effects
- `sea.js`: WebGL water shader. `fx.js`: splashes and flying water. `sfx.js`: synthesized sound
- `engine.js`: the rules
- `words.js`: word lists
- `room.js`: online lobby and match
- `supabase-net.js`, `supabase-config.js`: online play through Supabase
- `server.js`: local network play

Settings (water quality, effects, sound, calm mode) are in the menu. The water falls back to plain CSS if WebGL is unavailable.

## Modes
1v1, 2v2, battle royale, Custom (any team size against any other, up to 8 a side, with an option for teammates to share one bank) and Ranked (online only: you queue, get matched with a real player of close rating, and the winner gains rating; leaving a match counts as a loss). Ratings are stored in your browser, so they are an honor system and the host of a match could cheat. Hotkeys: arrows or `[` `]` change target, number keys pick the nth enemy, Tab switches between sending and banking.

`rank-net.js` is the ranked matchmaking queue (Supabase Realtime broadcast, no tables).

## Letters only and replays

- **Letters only** (a checkbox in the match setup, works in every mode): digging and shield and small moves are a single key, a big attack is two keys, and the commands (fire, wall, fog, mirror, bomb, swap) stay as words. Stealing a big word is off in this mode.
- **Last stand** is marked on each tank with a dashed line at the eighth row. The line turns solid while that tank is at or above it.
- **Replays** are saved in your browser (the last 8) and can be exported and imported as files. A match is stored as its random seed plus what each person pressed, and the engine always runs in fixed 50 ms steps, so a replay plays out identically and can be paused, slowed, sped up and scrubbed. Online, the host sends the finished replay to everyone in the room. If `words.js` changes, older replays can drift.

## Boss, modifiers, daily challenge and replay links

- **Boss** (1 to 4 on your side against one huge bot, online too): the boss soaks up about half of what is thrown at it, scaled down further the more people are on your side, and hits 1.5x as hard. Its speed is the last slider. Someone online can sit in the boss slot and play it.
- **Modifiers** (any mode, synced online): Rising tide adds a row for everyone every 12 s, Blackout fogs everyone for 3 s every 20 s, Leaky banks drain banks older than 5 s.
- **Daily** (solo): the seed, bot speed, letters mode and modifiers come from the UTC date, so everyone gets the same start. Scores go to the `daily_scores` table in the Supabase project (the public key can only insert and read, and only for today's date). Scores are client-reported, so the board is an honor system.
- **Replay links**: "Copy replay link" packs a replay into the URL hash (gzip + base64), so anyone can open the link and watch without installing anything. Very long matches fall back to a saved file.

## Handicap, survival, presets and crews

- **Handicap**: tick it in a 1v1, 2v2 or custom match and slower players get an edge (more outgoing damage, less incoming) that scales with the speed gap. Your speed is the average of your recent matches; bots use their slider. Online, each player's speed is sent when they join.
- **Survival**: your team against endless waves of bots. Each wave is faster and hits harder, and clearing one gives the team two rows back. Your best wave is saved.
- **Presets**: save the mode, team sizes, modifiers, handicap, bot speeds and word list under a name, and copy a link (`#p=...`) that loads the same rules for anyone.
- **Crews and ladder**: set a 2 to 4 character crew tag next to your name. It shows in front of your name, and the Ladder lists players by ranked rating and crews by the sum of their five best. Ratings are reported by the browser, so the ladder runs on trust, the same as the daily board.
