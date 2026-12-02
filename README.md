# Nightshift — After Hours

An original third-person nightlife sandbox for solo play or a crew of up to eight built with Three.js. The game opens on the dance floor at Club Eclipse.

**Play the offline build** by opening [dist/index.html](dist/index.html) in a browser with WebGL 2 and hardware acceleration. All graphics, fonts, game code, and synthesized music are bundled into that file. Click the scene or press a movement key to start the audio.

## Port Calder PvP arenas

Select **PvP Arena** in the city HUD or game menu, or travel to **Port Calder** and press **E** at the Drydock sign. Enter your player name and select a map before creating a room or starting practice. Joining by code loads the host’s map.

- **[Breakwater](dist/index.html?arena=1&map=breakwater).** Raiders start each round on an incoming speedboat. Raiders can move, jump and fire throughout the 21-second approach. Defenders deploy at the north gate 1.5 seconds after launch. They can run toward either pier or climb the yellow ladder behind the port control tower to overlook the harbor. Dropping from the roof costs health. Jump across as the bow draws alongside, or swim to a yellow ladder and keep moving into it to climb. The buoys mark a clear boat lane. A water entry throws up spray for everyone and costs the swimmer their primary for the rest of the round. Swim to a ladder on either side of the bow or along the quay. Choose the next round’s primary between rounds.
- **[Drydock](dist/index.html?arena=1&map=drydock).** Both squads deploy behind shutter bays in the original container yard.
- **Play with friends.** Join from **Open rooms**, paste an invite link, or enter the eight-character room code. The list shows each room’s map, match state and occupied seats. After everyone leaves, the code still works and the room relists when someone returns. Newly created rooms are listed by default. Uncheck **List my room** before creating an invite-only room. Choose **Ready up** to start once both teams are present. Players who join a live round enter at the next spawn. A room seats up to eight players, four on each team.
- **Build your teams.** Create an online room to play with friends, or an offline room for local practice. In the lobby, pick Easy, Medium, or Hard and use **+ Bot** on either side. For solo 2v2, add one teammate and two opponents. **Join side** lets you play either role. Bots ready up automatically. The host can change all bots’ difficulty from the match menu during play.
- **How bots play.** Bots patrol separate lanes, accompany moving teammates, and react to opponents in their field of view. After contact breaks, they investigate the last sighting or the approximate source of gunfire. Hard bots react sooner, fire tighter bursts, and look for nearby cover when hurt or reloading.
- **Round loadout.** Ready up opens the Market before the first round. Pick a primary or confirm your current gun to deploy. Later rounds keep the Market closed until you press **B** or tap **Market**. Purchases during live combat or after your first approach shot equip next round. Switchback and Drift are SMGs, Longview and Kestrel are semi-autos, Vector and Breakwater are automatic rifles, and Harrier and Atlas are scoped bolt-action rifles. Use the numbered buttons or keys **1–8** while the Market is open. The picker compares magazine size, fire rate, reload time and damage at close and long range. Everyone carries the Relay sidearm. On Drydock, teams deploy behind numbered shutter bays facing an open exit. The moored Calder Star marks the west quay, the turbine hall marks the east lane, and the dispatch cabin sits below the central pipe bridge.
- **Accuracy.** Sustained fire raises the muzzle and widens the crosshair. Let it settle between taps for a precise shot. Damage decreases with distance according to each weapon’s range.
- **Hit feedback.** Headshots deal more damage than body hits. When eliminated, your report marks the hits you took on a silhouette and shows the direction of the final shot.
- **Win the match.** Eliminate the opposing team to win a round. After 75 seconds, surviving players decide the round, followed by remaining health. An exact tie awards no point. Everyone respawns next round, and the first team to five wins.
- **Controls.** Choose **Ready up** to capture the mouse for the match. Move with **WASD**, aim with the mouse and click to fire. Hold the right mouse button to aim and click the left button to fire while scoped. Hold **C** to crouch, press **R** to reload, **1 / 2** to switch between your primary and sidearm, and **Space** to jump. **Tab** shows the scoreboard. Drag-to-look, arrow-key aiming and **F** to fire are available without mouse capture. On touch screens, move with the stick, drag to aim, and use the fire, aim, crouch, reload, swap and jump buttons.

To host on the same Wi-Fi, run `npm run dev -- --host 0.0.0.0` and open the **Network** address Vite prints before copying the invite. The room server runs alongside the game.

## Play with friends

Open [Nightshift on Cloudflare](https://nightshift-after-hours.hotel-atlas-can.workers.dev). Select **Multiplayer → Create room**, then open **Crew → Copy invite link**. Friends can also join with the eight-character room code. The older four-player build on the [ChatGPT Site](https://nightshift-after-hours.can-1234.chatgpt.site) connects to the same rooms. Open the Cloudflare invite to see the full eight-player crew.

Each crew has the whole city. Find one another on the map, ride in the Comet together, take turns driving, share the club radio, tag the same targets, and complete a courier run for $250 per crew member. The Comet seats a driver and one passenger. To ride, approach the stopped car and press **E**. At blackjack, each player chooses a chip and takes a seat. The dealer starts after ten seconds, or a seated player can deal early. Every seat plays against the same dealer.

The room keeps online wallets, unfinished hands, vehicle location, and job progress. Reopening a room in the same browser on the same host restores the saved player when browser storage is available. An unused room expires after seven days. Returning to solo restores the separate offline save.

## Explore Vesper City

The outdoor map measures **4 km × 4 km (16 km²)**. Drive east on the six-lane Shoreline Freeway, exit onto Ocean Drive, and follow Dune Access to Solana Beach. Walk along the shore or up the ramp onto the pier beneath the illuminated Ferris wheel. Harbor Way leads to the container cranes at Port Calder.

The city clock starts at 06:42. Walk along the sidewalk across from Club Eclipse to see the morning sun move from pane to pane. The same sun lights the towers and ocean, and follows the clock through sunset. Roads show worn lane paint and asphalt repairs. At Solana Beach, weathered boards cover the pier and the sand darkens along the waterline. [Start on Neon Mile](dist/index.html#neon-mile)

Press **M**, choose **Vesper City**, and select a destination. **Set waypoint** draws a route along the streets. **Go there** travels instantly, and **Start a drive** brings the Comet GT to the selected parking spot and puts you behind the wheel. [Start at the beach](dist/index.html#coastal-drive) · [Start on the freeway](dist/index.html#freeway-drive)

The Comet grips asphalt, slows in loose sand and rolls more easily on wet sand. Hold **S** to brake, then keep holding to reverse. Tap **Space** while turning to slide the rear wheels, and release it to regain grip. On touch screens, pull the stick back to brake or hold **BRAKE** for the handbrake. Each wheel leaves tread in sand and rubber on asphalt. Hard braking and sliding darken the rubber. You can get out and follow your tracks on foot before they fade.

Buildings, palms, pedestrians and the Comet cast shadows as the sun moves. Streetlights illuminate the pavement after dark, and the headlights follow the car through corners. Inside Eclipse, the moving stage lights cast pools of color onto the dance floor in time with the music.

Visit **Pulse Yard** to try the arcade weapons. Click a floating hologram to tag it. The Pulse Sidearm fires individual bolts. Hold the mouse button, F, or the touch fire button for continuous fire with the Ion Repeater. The Nova Scattergun fires five short-range pulses in a fan. Charge returns when you stop firing. There are additional targets at the beach and port. Pedestrians react to the weapons, and firing in the street or hitting a bystander draws police attention.

## Around the club

- Walk up to any of the 24 guests or three staff. Press **T**, click the person, or tap their name to start a conversation. Ask a guest for a high five or invite them to dance. During a duet, **Space** changes both dancers’ moves, nearby guests step back and clap, and **E** or walking away ends it.
- Guests shift their weight and step sideways on the beat. Brush past a shoulder to squeeze through, or sprint into a group to see the impact travel from person to person. The bar stools, lounge tables, and stage edge have physical contact.
- Ask Lux for a bass drop. Listen for the snare roll and watch the lights draw together before a wave of raised hands travels from the booth to the back of the club. Crew members share the downbeat and see one another’s duets and high fives.
- Dance to three original tracks. Change moves with Space. The crowd tips $20 every 32 beats. Hair, jewelry, a two-link belt bandanna, and skirt fabric respond to motion with damped springs.
- Approach the DJ booth to change tracks and switch among three lighting programs. The dancers, booth meters, and light pulses follow the selected tempo.
- At the bar, citrus soda boosts sprint speed for 30 seconds. Midnight fizz doubles dance tips for one minute.
- Play four-deck blackjack on green felt with hit, stand, double down, and one split. A natural pays 3:2. The dealer stands on soft 17, and split aces receive one card each. The wallet and current hand are saved together.
- Walk out through the rear doors to Neon Mile. Talk to pedestrians and officers, drive the orange Comet GT, or take a $250 record-delivery job from Night Dispatch. Repeated noise complaints draw police attention and can result in an in-game citation.
- Wallet, unfinished hands, courier progress, equipped weapon, hologram tags, and audio settings persist when local browser storage is available.

## Controls

| Input | Action |
| --- | --- |
| W A S D | Move on foot or accelerate, brake, reverse, and steer in the car |
| Drag the scene | Look around |
| Left / right arrow | Turn the camera on foot or steer in the car |
| Shift | Sprint |
| E | Use the nearby activity, enter or leave the car, or stop dancing |
| Space | Jump, change dance move, or apply the handbrake |
| T | Talk to someone nearby. Inside Eclipse, you can also click or tap the person or their name |
| H | Cheer inside, make noise outside, or honk while driving |
| M / R | Open the map or club radio |
| Q / 1–4 | Open the weapon wheel or select a slot. Use 1 to holster |
| Click / F | Fire at the pointer or at the center reticle while on foot outside |
| Esc / ? | Pause, close a panel, or show controls |

On a touch screen, use the left stick to move, drag the scene to look, and tap the activity prompt. Tap the loadout button to choose equipment, then tap a target or the fire button. The minimap and radio are interactive.

## Development

Use Node.js 22.23+ (22.x) or 24.22+ (24.x) and npm.

```sh
npm install
npm run dev
```

`npm test` checks blackjack rules, wallet settlement, map dimensions, routing, collisions, sunlight, handling, and tire tracks. `npm run build` produces the self-contained HTML game in `dist`. The bottom-right HUD reads the version from `package.json`.

`npm run dev` runs Vite and a local Cloudflare room server. `npm test` also connects independent WebSocket clients to the local Workers runtime. `npm run build:cloudflare` packages the game and the SQLite-backed CityRoom, ArenaRoom and ArenaDirectory Durable Objects. With the target Cloudflare account authenticated, `npm run deploy` publishes them at the configured Workers address.

Every push to `main` triggers the [Nightshift build on Cloudflare](https://dash.cloudflare.com/13ff3afd20dfa3c14b32c7d6b12ad828/pages/view/nightshift-main-build). The Pages builder runs `npm test` and `npm run build:cloudflare`, then publishes the Worker and game assets with `bash scripts/deploy-main.sh`. It tags the Worker with the Git commit and verifies the public HTML against that build. The build link redirects to the live game on `workers.dev`.

## Credits

Game geometry, signs, screen artwork, choreography, audio synthesis, and gameplay are authored in the source. Three.js is distributed under the MIT license. Barlow and Barlow Condensed use the SIL Open Font License. Font licenses are in [src/assets](src/assets/), and the standalone build embeds the third-party notices.

The outdoor materials use CC0 asphalt, sand and timber scans by Poly Haven. The club felt and floor scuffs are original textures. [Surface credits](src/assets/surfaces/CREDITS.txt)

# gta7
