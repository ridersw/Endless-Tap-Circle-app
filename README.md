# Endless Tap Circle

Minimal cross-platform reflex game built with Expo React Native.

## Gameplay

- One circle is visible at a time.
- Tap it before the timer expires to gain `+1`.
- Miss three circles and the run ends.
- Difficulty ramps by shortening the timer and shrinking the circle later in the run.

## Run

1. Install dependencies:

```bash
npm install
```

2. Start the app:

```bash
npm run start
```

3. Launch on a device or simulator with Expo, or run:

```bash
npm run ios
npm run android
```

## Notes

- Orientation is locked to portrait in `app.json`.
- High score is stored locally with AsyncStorage.
- Vibration feedback fires on successful taps.
- Sound effects are self-generated local `.wav` assets in `assets/sounds/`.
- Regenerate sound effects with `python3 scripts/generate_sounds.py`.
- Privacy policy draft is in `PRIVACY_POLICY.md`.
- Hosted privacy policy page is in `privacy-policy.html`.
- Hosted support page is in `support.html`.
- App Store privacy answer draft is in `APP_STORE_PRIVACY_ANSWERS.md`.
- App Store submission copy is in `APP_STORE_METADATA.md`.
