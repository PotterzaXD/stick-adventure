# Stick Adventure

A 3D side-on, turn-based paper adventure by Taratorn. It started inside Stickman Fight and is now its own game.

- Move: ← → (or A/D), up/down toward or away from the screen: ↑ ↓ (or W/S)
- Jump: Space · Dash: Shift · Slash: F · Talk / press: E · Menu: Esc
- Phones and tablets get on-screen buttons.

## Battles
On your turn you get up to 2 moves. The first is an attack (Stick, or Power Stick for 1 SP with the Power Card equipped) or Defend.
After you attack once, Defend turns into Pass. Defend and Pass give +1 SP. Hold Space (or the screen) and let go on the green for more damage.

## Run it
```
npm install
npm run dev     # local
npm run build   # checks types and builds to dist/
```
Vite + TypeScript + three.js, no server. Deploys as a static site on Vercel.
