# Span

A cinematic 3D bridge-building game for the browser. Three trucks need to cross a canyon and the road has nothing under it. Build the cheapest bridge that holds.

## Run it

There is no build step. Serve the folder with any static server and open the address it prints:

```sh
npx serve .
```

Opening `index.html` straight from disk won't work, because browsers block JavaScript modules on `file://`.

To host it, deploy the folder as a static site. On Vercel, import the repository, choose "Other" as the framework and leave the build command empty.

three.js 0.170.0 loads from jsDelivr and the Barlow fonts load from Google Fonts, so players need a connection.

## Files

| File | What it does |
| --- | --- |
| `index.html` | Screens, styles and text |
| `game.js` | Rules, drawing, scoring, menus and sharing |
| `sim.js` | Bridge physics, prices, loads and the canyon's layout |
| `stage.js` | Bridge, trucks, camera shots and graphics quality levels |
| `world.js` | Canyon, river, sky, plants and light |
| `models.js` | Steel, timber, cable, trucks, debris and explosions |
| `post.js` | Glow, sun shafts, contact shadows, focus and film colour |
| `sound.js` | Sound effects and the soundtrack |

## Good to know

- `sim.js` uses a fixed time step and no randomness, so a server can re-run a submitted bridge to check its score.
- Prices, strengths, truck loads and the budget are at the top of `sim.js`. Rank prices are at the top of `game.js`.
- Progress is kept in the player's own browser. There are no accounts or leaderboards yet.
