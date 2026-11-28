# Aircraft data and device references

Reviewed 27 November 2026. The Virtual Sky prototype uses fictional aircraft. Its simulated feed needs no credentials and consumes no provider quota.

## FlyItalyADSB

The standard free key permits 30 requests per minute and 300,000 per month, with an additional IP cap of 100 per minute. The largest permitted radius is 500 km. A single continuously active region at ten-second intervals would cost 267,840 calls in a 31-day month. Multiple regions share one budget. The upstream reports usage in `X-FIA-Used-Month`. It returns 401 for missing or invalid credentials, 403 for unsupported features or radius, and 429 for rate or quota exhaustion. [Limits and errors](https://flyitalyadsb.com/data/api/docs/limits-and-errors/)

The documented area request uses `GET /v2/lat/{latitude}/lon/{longitude}/dist/{radiusKm}` at api.flyitalyadsb.com. Authentication uses the `X-Api-Key` header. The response is readsb JSON with a snapshot time and an aircraft array. Coverage varies by altitude, terrain and nearby receivers. The coverage checker shows observations over the past 24 hours and refreshes every five minutes. [API overview](https://flyitalyadsb.com/data/api/) · [Coverage checker](https://flyitalyadsb.com/data/coverage/)

The provider permits a product backend to cache data for its own clients. Real-time redistribution as a feed for other products requires written agreement. Credit FlyItalyADSB visibly and link to its website and the data license. Adapted data carries CC BY-SA 4.0 and should identify modifications. The MIT license covers the project's original software. The provider excludes navigation, air traffic control, safety-of-life use, limit evasion, and harassment. [Product caching and attribution](https://flyitalyadsb.com/data/api/docs/commercial-use/) · [Terms](https://flyitalyadsb.com/terms/) · [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)

### Key acquisition and protected storage

Choose **Free API key** on the API page, enter your email and choose the product-users audience. Follow the emailed link to reveal the key once. Opening a replacement link for the same email rotates the old key. A key is optional for this release, and saving one does not switch on a provider. [Registration](https://flyitalyadsb.com/data/api/)

For future provider-backed releases the operator can prepare the protected systemd environment file on the VPS. Run these commands locally in your own administrator terminal. They preserve existing file contents.

```sh
sudo install -d -o root -g root -m 0700 /etc/flyingobjects
sudo touch /etc/flyingobjects/backend.env
sudo chown root:root /etc/flyingobjects/backend.env
sudo chmod 0600 /etc/flyingobjects/backend.env
sudoedit /etc/flyingobjects/backend.env
```

In the editor, set `FLYITALY_API_KEY=<your key>`. Keep the value out of command arguments, browser-prefixed environment variables, screenshots, chat, and the Git checkout. systemd reads the environment file when starting the backend. The simulator ignores this variable.

## adsb.lol

The API lists ODbL 1.0. Keyless access allows 500 requests per IP per UTC day. Anonymous 30-day keys also allow 500/day, application keys 1,000/day and feeder keys 7,200/day with a 20 GB monthly allowance. Over-limit responses use HTTP 429 with Retry-After. Continuous ten-second polling would require 8,640 requests a day for one region. No adsb.lol integration is enabled. A future use must account for database attribution, derivative database licensing and access obligations separately from FlyItalyADSB. [API and key tiers](https://www.adsb.lol/docs/open-data/api) · [Privacy and license](https://www.adsb.lol/docs/privacy-license) · [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/)

## Orientation references for device testing

On Safari, issue the orientation permission request synchronously inside the enabling gesture, before waiting for location. The standard defines separate relative and absolute reference frames. A relative rotation alone cannot establish geographic north. Screen orientation changes the mapping from device axes to the visible viewport. [W3C Device Orientation and Motion](https://www.w3.org/TR/orientation-event/)

Apple describes `webkitCompassHeading` as clockwise from magnetic north. Negative values indicate invalid headings. `webkitCompassAccuracy` reports uncertainty in degrees and −1 means uncalibrated. For checks against true bearings, use a known true-north reference or a verified local magnetic declination. GPS course describes travel direction and can differ from the direction the phone faces. [Apple device orientation](https://developer.apple.com/documentation/webkitjs/deviceorientationevent) · [Compass accuracy](https://developer.apple.com/documentation/webkitjs/deviceorientationevent/1804769-webkitcompassaccuracy) · [Heading and course](https://developer.apple.com/documentation/corelocation/getting-heading-and-course-information)
