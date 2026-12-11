# Keyfall

A typing PvP game: pick words to attack, shield or dig, bank and fire, and block with typed commands.
1v1, 2v2 and battle royale, with bots at any WPM.

## Play against bots
Open `index.html` in a browser, or turn on GitHub Pages for this repo
(Settings > Pages > Deploy from a branch > `main`, `/ (root)`).

## Play with friends
1. Install [Node.js](https://nodejs.org). No other packages are needed.
2. In this folder, run `node server.js`.
3. Open http://localhost:3000. Friends on the same Wi-Fi use the other address it prints.
4. Everyone picks **Play online** and enters the same room code. The host presses Play. Bots fill empty slots.

GitHub Pages cannot run the server. Friends elsewhere need it on a public host that runs Node and allows
WebSockets. It has no accounts or abuse protection, so share it with friends only.

## Files
- `index.html`: the screen
- `engine.js`: the rules, shared by the browser and the server
- `words.js`: word lists
- `server.js`: online play
