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

1. Open in portrait. Confirm the observer shown is correct or enter a manual location. Explore with drag before granting permissions.
2. Tap **Enable Sky View**. Check location and orientation feedback. Align with a known true bearing using **Observer settings** if needed.
3. Turn, pitch upward, roll right, then rotate to landscape. Verify the sky and horizon follow continuously. Deny sensor access on a separate visit and confirm drag works.
4. Toggle each layer under **Sky overlays**. In daylight, use a known city bearing or the Moon when visible as a reference. City distances describe the route along Earth's surface.
5. Lock and unlock the phone. Check that the sky reflects the current time. Try the separate regional panel below.

## Regional traffic on iPhone

Open **☰ → Regional traffic**, select a region and check the snapshot time and attribution. Switch to another region and confirm the counts clear while it loads. Background Safari, return and check freshness. Turn off connectivity to check the unavailable state. Close the panel to end its polling. See [provider setup and validation](DATA_SOURCES.md).
