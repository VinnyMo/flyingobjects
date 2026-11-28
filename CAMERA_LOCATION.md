# Camera and location field guide

**Open camera** is available on the welcome screen. In Observe use **Camera**. Either path needs only permission to use the camera. Close, import, capture, leaving Observe, or hiding the page releases the stream. Camera mode hides the sky and its controls. Returning to Virtual sky restores the previous layers. **Motion** controls exploration; calibration is optional under Settings.

The fixed viewfinder is created at startup. Its opening surface covers the available web viewport on the Camera tap, while permission, playback and the first decoded frame are pending. The close and import actions remain available. Safari retains control of its own browser chrome. [Frame measurements and screenshots](design-review/premium/README.md)

## Zoom and private review

The app checks the active track's zoom range and reads back the applied setting. The right-edge vertical slider uses supported steps. Slide up to increase magnification. Safari and other browsers can expose different capabilities on the same phone. If zoom is unavailable or the track declines a setting, pinch and the slider provide 1–4× digital magnification. Digital zoom enlarges the preview without adding detail. Automatic focus and exposure stay under camera control. Their reported modes, when available, are saved privately.

Within the 10 MiB limit, still capture preserves the original photo. A browser without usable still capture saves the full camera frame. Private review uses the shutter-time preview frame and normalized crop, including the preview's cover fit and digital magnification. When the original still and preview frame are distinct, the archive stores both in a single transaction. Download private original retrieves the full original. Public submission presents a separate, sanitized full-image preview for consent. Removing a draft removes its preview frame too.

The comparison divider clips a transparent annotation over the same stationary photograph. Review uses the saved UTC time, capture-time device fix, heading, pitch, screen-corrected roll, facing direction and horizontal field of view. Camera-controlled zoom is already reflected in the active stream; digital zoom and the viewport crop further narrow its horizontal field. A generic field-of-view number with an unspecified axis cannot calibrate this projection. Most browsers may omit the necessary horizontal field. Stabilization, shutter latency, lens distortion and compass error can affect alignment even when metadata is available. The annotated view is labeled approximate. Legacy and imported records with missing geometry keep photo review, private saving and the normal submission path.

## iPhone location findings

Production alpha 4 served a valid HTTPS page. No Permissions-Policy response header disabled geolocation, and a Chromium top-level page reported a secure context with geolocation allowed. Those observations describe the deployed page, not an individual phone's settings. Alpha 4 rejected device fixes above 5 km reported uncertainty and newly acquired readings older than five minutes. It tried for five seconds, then twelve seconds. A foreground refresh depended on a successful Permissions API query. An approximate fix, timeout, unavailable provider or site denial could therefore appear to the observer as a missing location.

Alpha 5 accepts an exploration fix up to 100 km uncertainty. An initial request can use a 15-minute browser cache, with 10 seconds for the first acquisition and 25 seconds for a high-accuracy retry. A recent stored position can resume for up to 24 hours. Visible foreground checks refresh older automatic positions and respect manual selection. A device fix used as photographic location must be at most five minutes old with reported accuracy within 1 km. A manual or less certain site can be retained as private context. Later location notes are explicitly marked as recollections. Diagnostics under Advanced location settings show source, fix age, uncertainty, duration, permission state if available and the last acquisition code. Diagnostic coordinates are never sent upstream.

On iPhone check Settings → Privacy & Security → Location Services → Safari Websites, then Safari's page menu → Website Settings → Location. Approximate location is sufficient to explore. GPS can be slow indoors, and private browsing or cleared site data can limit persistence. [Apple Location Services](https://support.apple.com/en-us/102647) · [W3C geolocation errors and cached positions](https://www.w3.org/TR/geolocation/) · [W3C camera capability model](https://www.w3.org/TR/image-capture/)

## Compass setup

In Settings, open **Compass setup**. A fresh earth-referenced or magnetic reading can indicate readiness. Poor reported accuracy, a missing flat-phone reference and stale readings have separate guidance. Magnetic readings may still differ from true north. Advanced alignment accepts a known landmark bearing.

Apple documents its compass heading as magnetic. Browser earth-referenced orientation events do not expose a separate magnetic/true selector. A local WMM2025 calculation is feasible: NOAA supplies public-domain model code, coefficients and test vectors through 2029. A blanket correction could rotate an already north-referenced view twice. Shipping a verified magnetic-only path would require model evaluation and device validation beyond this presentation release. No automatic offset is applied. [Apple compass heading](https://developer.apple.com/documentation/webkitjs/deviceorientationevent/1804777-webkitcompassheading) · [NOAA model, licensing and test vectors](https://www.ncei.noaa.gov/products/world-magnetic-model)

## Physical iPhone acceptance

1. In a fresh Safari tab choose **Open camera** before choosing a location or signing in. Check the shutter, close and import controls around the screen insets in portrait and landscape. Close the camera and confirm the system camera indicator goes out.
2. Allow approximate location with Precise Location off. Check the site label, Aircraft summary and Advanced location diagnostics. Deny location once, retry after restoring site permission, then choose a manual city. Background and reopen Safari after travel and check automatic sites refresh while manual sites remain selected.
3. Tap **Motion**; rotate, switch it off, drag and re-enable it. Try optional compass calibration. Open Camera and return to Virtual sky to confirm the layer settings survive.
4. Pinch, drag the right-edge rail upward and downward while photographing a stationary landmark. Compare the saved crop and the private original. Check the reported zoom method and that the next session opens at normal magnification.
5. Check a known horizon or star field against annotations only if the device supplies the required geometry. Drag the divider and change layers. Verify landmarks in the photograph stay fixed. With missing heading or field of view, confirm the explanation appears and saving still works. Inspect the public preview without submitting a test case.

[Before screenshots](design-review/camera-before/) · [After screenshots](design-review/camera-after/)
