# Start here

Use Node 22.13+ and npm. In the project directory run:

```bash
npm ci
npm run lint
npm test
npm run build
npm start
```

Leave the backend running. In another terminal in the project directory run `npm run dev` and open Vite's printed localhost URL. Vite proxies the API to 127.0.0.1:4763. The Node process serves JSON only. On the VPS, use the [deployment instructions](DEPLOYMENT.md) for HTTPS and systemd.

## iPhone acceptance check

1. Open the HTTPS site in Safari in portrait. Confirm **Compass** appears and the horizon is visible. Choose **☰ → Start simulated demo**, then open **☰ → Simulated aircraft**, select a callsign and check distance and position age.
2. Tap **Enable Sky View** and grant location and orientation. Check the accuracy and heading messages. If prompted, hold the phone flat to acquire magnetic north, then lift it upright.
3. Face a landmark with a known true bearing. Enter the difference between its true bearing and the displayed bearing under **View options (☰) → Observer settings → True heading correction**. Turn 90°, look upward, and roll right. The horizon should move down when looking up and tilt up on the right when rolling right. Rotate to landscape and back.
4. Choose **Use manual view** from the menu. Drag left/right and up/down. Enter a manual observer, then change latitude by five degrees to exercise the nearest-five fallback and below-horizon list. Reload to discard the observer settings.
5. Deny each permission separately in Safari site settings. Confirm the displayed explanation and manual controls. Lock and unlock the phone, then verify the reported update age recovers. With the site open, interrupt connectivity for two refresh intervals and check the stale indicator. Restore connectivity and allow the retry interval to pass.

## Regional traffic on iPhone

Open **☰ → Regional traffic**, select a region and check the snapshot time and attribution. Switch to another region and confirm the counts clear while it loads. Background Safari, return and check freshness. Turn off connectivity to check the unavailable state. Close the panel to end its polling. See [provider setup and validation](DATA_SOURCES.md).
