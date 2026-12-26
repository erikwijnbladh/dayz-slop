# Greyhaven

A first-person survival game on a fictional northern island. Follow the road into Brannvik with three rounds in a hunting rifle, scavenge the coast and decide whether to risk a trip inland to repair the last transmitter. Play solo or share the island with up to 11 other survivors.

![The first approach to Brannvik, from the game client](docs/brannvik.jpg)

## Play

Use [Node.js](https://nodejs.org/) 24 or 22.18+ and a current browser with WebGL 2. A desktop with hardware acceleration, headphones, mouse and keyboard is recommended.

```sh
git clone https://github.com/erikwijnbladh/dayz-slop.git
cd dayz-slop
npm ci
npm run build
npm start
```

Open [localhost on port 3000](http://localhost:3000). Choose **Play solo** to start a standard run or **Difficulty** for an unarmed start. After making a save, **New survivor** offers Standard and Hardcore and replaces your solo world. Hardcore starts you with one bandage, increases exposure and puts 178 infected on the island. Check **Random beach** before choosing a difficulty to wake up on one of eight stretches of shore.

For a **single-file offline build**, run `npm run standalone` after `npm ci`. Open `portable/Greyhaven.html` in a browser that allows local HTML files. Audio, textures, fonts and the renderer are embedded. Saves depend on browser storage, so keep the file in the same folder and use the same browser profile. If local documents are blocked, run the server above.

![Starting Hardcore at South Quay with a shore bag beside the boat](docs/south-quay.jpg)

### Take a solo world with you

Choose **Save & exit** from the pause menu. On the title screen, use the disk icon at the top right to open **Solo saves**. Select **Download** to save the survivor and island as a JSON file. In another browser or the offline copy, select **Choose file**, compare the two worlds and confirm the restore. Download your current world first if you want to keep both. Save files leave out your settings and multiplayer reconnect token.

## Your first five minutes

1. If you start on a beach, press **E** by the bag beside the boat. Press **T** to take the knife, cloth and water. Close the pack and press **5** to equip the knife. Look for an inland sign pointing towards a settlement. If you start on the road, walk north to the travel bag by the red sedan. Search **both**. The sedan has five spare rounds, a camp axe, a bandage and water. Reload before you reach the first houses.
2. Crouch to stay quiet. A gunshot draws infected towards you. Listen for approaching footsteps, splashes and truck engines. Shut doors behind you to muffle the sound. Look for food at the market, medicine at the clinic and clean water at hand pumps. Keep empty bottles and press **E** at a pump to refill as many as you can carry.
3. Watch health, blood, hydration, energy and warmth. Bandage bleeding, treat infection with antibiotics and dry off indoors. Carry a knife and cut two pieces of cloth into a bandage.
4. Equip an axe and interact with a spruce to cut logs. Two logs and a matchbox make a campfire on open ground. Hunt deer and cook the venison. Three logs and one cloth build a 35 kg stash. Open it with E and select gear from your pack to store. The stash survives death, and other players can loot it.
5. Open the map and select a radio log entry to put a marker on your compass. Green utility trucks take fuel cans and seat two. Stop to pick up a passenger. Brake before getting out. If the driver disconnects, the passenger takes the wheel.

## Living on the coast

Survival is open-ended. There are no rounds, shrinking boundaries or last-player-standing victories. Fish from the shore or Havn Pier with a rod from a lodge, or craft one from a log and a piece of cloth. Stand still facing open water and press **E** to cast. Wait until the float dips and press **E** again to reel in. Grill the catch at a campfire. Hunters can use the same fire to cook venison.

Press **M** and open **My notes** to label up to eight places. Choose a spot on the map, or clear the pin to mark your current location. Select a note to follow it on the compass. Solo notes and your active waypoint travel in your backup. In multiplayer, each survivor's notes stay in that browser and are never sent to other players.

**The last relay** is an optional expedition for supplies. Find the battery in the port warehouse at Havn Pier and the coil in Fort Kald's east barracks. Install both at Skarn and interact again to broadcast. Keep at least one survivor on foot within 45 metres for 45 seconds. The transmission attracts infected. Watch the sky for a relief crate and follow the smoke once it lands. Anyone on the server can take the supplies.

![Havn Pier on the east coast](docs/havn.jpg)

## Controls

| Key or gesture | Action |
| --- | --- |
| W A S D, Shift, Space | Move, sprint, jump or stand up |
| Mouse, left click, hold right click | Look, fire or strike, aim |
| C, Z | Toggle crouch or prone |
| E | Interact, search, enter or exit a truck |
| T | Take all while looting |
| Tab or I | Open pack. Double-click an item to use or take it |
| R, B, F | Reload, bandage, toggle flashlight or headlights |
| 1 through 6 | Rifle, pistol, carbine, axe, knife, bare hands |
| Mouse wheel | Cycle carried weapons or zoom the map |
| M | Map, radio log and waypoints |
| V, H | Switch perspective, toggle instruments |
| G, Enter | Wave, open nearby or radio chat in multiplayer |
| Hold Q or the mic button | Talk to nearby players with voice enabled |
| Escape or P | Close a panel or pause |

In a truck, W and S control the throttle, brake and reverse. Steer with A and D. Press V to switch between the cab and the chase camera. Look around with the mouse. The driver can switch on the headlights with F. If mouse capture is unavailable, drag to look and click to fire. Touch controls put a movement stick on the left and action buttons on the right. Drag the world to look. Graphics, field of view, camera motion, mouse sensitivity, audio and input options are in **Settings**.

## Multiplayer and saves

Run one server with `npm start` after building. Other players on a trusted LAN can open `http://<host-address>:3000` and choose **Multiplayer**. Use a separate device or browser profile for each person. Each browser stores a private reconnect token for its survivor. The host resolves movement, loot, combat, AI, vehicles and the radio event. Friendly fire is enabled.

Pick an armband colour before joining so you can recognise friends at a distance. Anyone can wear any colour. Press **G** to wave or **Enter** to chat. Nearby reaches other players within 40 metres. Select the **Nearby** button to switch to **Radio** and reach the whole island. The game remembers your choice until you leave the server. Touchscreens have dedicated buttons for waving and chat. To help a bleeding survivor, face them at close range and press **E**. This uses a bandage from your own pack, or a medkit if you have no bandages.

**Nearby voice** is optional and starts off each time you join. Enable it before joining or from the pause menu. Use HTTPS or localhost with a browser that supports microphones and Web Audio. Hold **Q** or the mic button to talk. Release to stop capture. The game server forwards live audio to other living, opted-in survivors within 40 metres and doesn't record it. Use a host you trust. Text chat also works over a plain LAN connection and without microphone permission.

- The server binds to `0.0.0.0` by default. Set `HOST=127.0.0.1` for local-only play, or `PORT` to change ports. The status route is `/status` and the WebSocket endpoint is `/live`.
- Set `HARDCORE=1` when starting a **new** server world for unarmed starts and harsher conditions. The multiplayer screen displays the current difficulty. Existing worlds keep the difficulty they were created with.
- Use the production server for shared games. This alpha is intended for trusted groups. Anyone who can reach the server can join. Protect access and use TLS with WebSocket support before hosting outside a trusted network.
- The server autosaves to `.runtime/coast.json` every 15 seconds while occupied, on last disconnect and on graceful shutdown. Stop the process before backing up or restoring that file. Keep the directory private. `EPHEMERAL=1` runs a temporary world without loading or writing it.
- A solo game autosaves to the browser every eight seconds and on exit. Solo play pauses in menus. The shared world continues while anyone is connected, even if they are looking at their map.
- Ordinary supply containers refill 7 minutes and 10 seconds after the last item was taken, once no living survivor is within 45 metres. Stashes only contain what players leave inside.
- Death leaves your gear at the scene for 20 minutes of world time. In deep water, the bag floats on the surface. Respawning keeps the current island and your armband. You return on a beach, away from where you died. A full day takes 48 real minutes.
- On a fresh server up to three friends can start near Brannvik in the first 45 seconds. Later arrivals spread out along the coast. The host favours beaches further from infected and other survivors. Returning players keep their saved location.

![The transmitter calls in a shared supply drop](docs/skarn.jpg)

## Development

```sh
npm run dev
npm run check
npm test
npm run build
npm run test:browser
npm run test:voice
npm run standalone
npm run test:standalone
```

[Two end-to-end runs](tests/journey.test.ts) test the world with normal movement, inventory, enemy AI and the simulation clock. One starts unarmed, catches fish and survives a full day. The other crosses the island on foot and completes the optional relay defence. These scripts know the map and aim accurately.

The development server combines Vite with the same multiplayer simulation. The browser suites use Playwright. Install its Chromium with `npx playwright install chromium` or set `CHROMIUM_PATH` to an existing installation. They use isolated browser contexts and write captures to `.test-results/`. The voice suite tests microphone handling with a synthetic signal. It never uses the device microphone. The standalone suite runs offline with the HTML supplied from memory. Set `TEST_FILE_URL=1` to test direct file navigation where supported.

The 30 Hz TypeScript simulation in [src/sim](src/sim) runs in the browser in solo mode and in a [Node server](server/index.ts) online. The client predicts local movement and reconciles it with 15 Hz server snapshots. [src/render](src/render) builds the island, structures, wildlife, survivor rigs and weapons in Three.js. [src/ui](src/ui) contains the menus, map, backpack and instruments. The 1,536 m square world includes open sea, 11 named districts, 58 enterable buildings, 128 supply locations and six trucks.

This is an original playable alpha with one island and a single shared world per server. There is no public matchmaking. See [credits and asset sources](CREDITS.md) and [third-party license notices](public/notices.txt).
