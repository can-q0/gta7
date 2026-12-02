# Nightshift — After Hours

An original, single-player, third-person nightlife sandbox built with Three.js. The game opens on the dance floor at Club Eclipse.

**Play the offline build** by opening [dist/index.html](dist/index.html) in a browser with WebGL 2 and hardware acceleration. All graphics, fonts, game code, and synthesized music are bundled into that file. Click the scene or press a movement key to start the audio.

## Explore Vesper City

The outdoor map measures **4 km × 4 km (16 km²)**. Drive east on the six-lane Shoreline Freeway, exit onto Ocean Drive, and follow Dune Access to Solana Beach. Walk along the shore or up the ramp onto the pier beneath the illuminated Ferris wheel. Harbor Way leads to the container cranes at Port Calder.

The city clock starts at 06:42. Walk along the sidewalk across from Club Eclipse to see the morning sun move from pane to pane. The same sun lights the towers and ocean, and follows the clock through sunset. Roads show worn lane paint and asphalt repairs. At Solana Beach, weathered boards cover the pier and the sand darkens along the waterline. [Start on Neon Mile](dist/index.html#neon-mile)

Press **M**, choose **Vesper City**, and select a destination. **Set waypoint** draws a route along the streets. **Go there** travels instantly, and **Start a drive** brings the Comet GT to the selected parking spot and puts you behind the wheel. You can also [start at the beach in the Comet](dist/index.html#coastal-drive). The Comet has working steering, rotating wheels, headlights, brake lights, and a handbrake.

Visit **Pulse Yard** to try the arcade weapons. Click a floating hologram to tag it. The Pulse Sidearm fires individual bolts. Hold the mouse button, F, or the touch fire button for continuous fire with the Ion Repeater. The Nova Scattergun fires five short-range pulses in a fan. Charge returns when you stop firing. There are additional targets at the beach and port. Pedestrians react to the weapons, and firing in the street or hitting a bystander draws police attention.

## Around the club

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
| T | Talk to someone nearby |
| H | Cheer inside, make noise outside, or honk while driving |
| M / R | Open the map or club radio |
| Q / 1–4 | Open the weapon wheel or select a slot. Use 1 to holster |
| Click / F | Fire at the pointer or at the center reticle while on foot outside |
| Esc / ? | Pause, close a panel, or show controls |

On a touch screen, use the left stick to move, drag the scene to look, and tap the activity prompt. Tap the loadout button to choose equipment, then tap a target or the fire button. The minimap and radio are interactive.

## Development

Use Node.js 22 and npm.

```sh
npm install
npm run dev
```

`npm test` checks blackjack rules, wallet settlement, map dimensions, road routing, and collision placement. `npm run build` produces the self-contained HTML game in `dist`. The bottom-right HUD reads the version from `package.json`.

## Credits

Game geometry, signs, screen artwork, choreography, audio synthesis, and gameplay are authored in the source. Three.js is distributed under the MIT license. Barlow and Barlow Condensed use the SIL Open Font License. Font licenses are in [src/assets](src/assets/), and the standalone build embeds the third-party notices.

The outdoor materials use CC0 asphalt, sand and timber scans by Poly Haven. The club felt and floor scuffs are original textures. [Surface credits](src/assets/surfaces/CREDITS.txt)
