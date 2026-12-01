# Nightshift — After Hours

An original, single-player, third-person nightlife sandbox built with Three.js. The game opens on the dance floor at Club Eclipse.

**Play the offline build** by opening [dist/index.html](dist/index.html) in a browser with WebGL 2 and hardware acceleration. All graphics, fonts, game code, and synthesized music are bundled into that file. Click the scene or press a movement key to start the audio.

## Around the club

- Dance to three original tracks. Change moves with Space. The crowd tips $20 every 32 beats. Hair, jewelry, a two-link belt bandanna, and skirt fabric respond to motion with damped springs.
- Approach the DJ booth to change tracks and switch among three lighting programs. The dancers, booth meters, and light pulses follow the selected tempo.
- At the bar, citrus soda boosts sprint speed for 30 seconds. Midnight fizz doubles dance tips for one minute.
- Play four-deck blackjack with hit, stand, double down, and one split. A natural pays 3:2. The dealer stands on soft 17, and split aces receive one card each. The wallet and current hand are saved together.
- Walk out through the rear doors to Neon Mile. Talk to pedestrians and officers, drive the orange Comet GT, or take a $250 record-delivery job from Night Dispatch. Repeated noise complaints draw police attention and can result in an in-game citation.
- The map shows nearby activities and their locations. Select a destination to mark it or travel there. Wallet, unfinished hands, courier progress, and audio settings persist when local browser storage is available.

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
| Esc / ? | Pause, close a panel, or show controls |

On a touch screen, use the left stick to move, drag the scene to look, and tap the activity prompt. The minimap and radio are interactive.

## Development

Use Node.js 22 and npm.

```sh
npm install
npm run dev
```

`npm test` checks the blackjack rules and wallet settlement. `npm run build` produces the self-contained HTML game in `dist`.

## Credits

Game geometry, signs, screen artwork, choreography, audio synthesis, and gameplay are authored in the source. Three.js is distributed under the MIT license. Barlow and Barlow Condensed use the SIL Open Font License. Font licenses are in [src/assets](src/assets/), and the standalone build embeds the third-party notices.
