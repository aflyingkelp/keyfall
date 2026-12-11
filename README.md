# Keyfall

A typing PvP game: pick words to attack, shield or dig, bank and fire, and block with typed commands.
1v1, 2v2 and battle royale, with bots at any WPM.

## Play against bots
Open `index.html` in a browser, or turn on GitHub Pages for this repo
(Settings > Pages > Deploy from a branch > `main`, `/ (root)`).

## Play with friends online (Firebase, free)
Works from the GitHub Pages link. One-time setup:
1. At [console.firebase.google.com](https://console.firebase.google.com), create a project.
2. **Authentication** > Get started > Sign-in method > turn on **Anonymous**.
3. **Realtime Database** > Create database (locked mode). In its **Rules** tab, paste `database.rules.json` and publish.
4. **Project settings** > Your apps > add a **Web** app. Copy the `firebaseConfig` values (it must include `databaseURL`)
   into `firebase-config.js` as `window.KF_FIREBASE_CONFIG = { ... };` and commit.

Then everyone opens the page, picks **Play online** and enters the same room code. The host presses Play. Bots fill empty slots.

The first person in a room is the host, and their browser runs the match. They should keep the tab visible;
if they leave, the room closes. A host could cheat, so play with people you trust.

## Play on your own network (no Firebase)
Install [Node.js](https://nodejs.org), run `node server.js` and open http://localhost:3000.
Friends on the same Wi-Fi use the other address it prints.

## Files
- `index.html`: the screen
- `engine.js`: the rules
- `words.js`: word lists
- `room.js`: online lobby and match
- `firebase-net.js`, `firebase-config.js`, `database.rules.json`: Firebase play
- `server.js`: local network play
