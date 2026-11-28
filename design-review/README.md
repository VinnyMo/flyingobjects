# Alpha 4 visual review

![Before and after on a 402-pixel phone](comparison.jpg)

Each folder contains full-resolution PNGs at 402 × 874, 390 × 844, 320 × 568, 1440 × 900 and 874 × 402 CSS pixels. The production baseline used the deployed alpha 3 frontend. Both baselines and the candidate use disposable browser profiles, a synthetic Columbus location, anonymous sessions and intercepted API reads. The test photograph is a generated reference pattern. The browser harness blocks API writes. No observer photographs, accounts or production case records appear here.

[Production alpha 3](production-before/) · [Local alpha 3](before/) · [Local alpha 4](after/)

| View | Before (402 × 874) | After (402 × 874) |
|---|---|---|
| First Visit | [Before](before/402x874/01-first-visit.png) | [After](after/402x874/01-first-visit.png) |
| Location | [Before](before/402x874/02-location.png) | [After](after/402x874/02-location.png) |
| Observe | [Before](before/402x874/03-observe.png) | [After](after/402x874/03-observe.png) |
| Menu | [Before](before/402x874/04-menu.png) | [After](after/402x874/04-menu.png) |
| Aircraft | [Before](before/402x874/05-aircraft.png) | [After](after/402x874/05-aircraft.png) |
| Archive | [Before](before/402x874/06-archive.png) | [After](after/402x874/06-archive.png) |
| Research | [Before](before/402x874/07-research.png) | [After](after/402x874/07-research.png) |
| Account | [Before](before/402x874/08-account.png) | [After](after/402x874/08-account.png) |
| Settings | [Before](before/402x874/09-settings.png) | [After](after/402x874/09-settings.png) |
| Photograph | [Before](before/402x874/10-photograph.png) | [After](after/402x874/10-photograph.png) |
| Review | [Before](before/402x874/11-review.png) | [After](after/402x874/11-review.png) |

## Findings and changes

The old location modal exposed a reference sky behind the permission prompt. The compact header wrapped the wordmark around a coordinate badge at 320 pixels. Research repeated six empty panels, and location, account and capture actions competed with equally weighted controls. In landscape, the compass and bottom navigation had conflicting position rules.

The redesigned welcome occupies the viewport. The header gives the site name and nearest city. On Observe the controls sit in the terrain beneath a compact heading readout. The first rendered pass revealed that an extra mobile orientation button cost a row of space. The final control shares the alignment position. The landmark pointer also shortens on compact screens. Camera import fields now expand on demand, and empty research datasets have one explanatory state.

The candidate directory includes additional synthetic sensor views on touch layouts and a clearly labeled fixture case card at each width. Chromium viewport checks cover overflow, navigation, actual rendered text and photos. Local WebKit tests cover permission denial, onboarding and the account view. Native Safari permission sheets, the physical compass, camera quality, and Dynamic Island/home-indicator insets require a physical phone.

## Repeat

Run a local Vite server or build preview. With Playwright installed, use:

```sh
node scripts/design-review.cjs http://127.0.0.1:4789 after
```

A separate Playwright installation and Chromium executable can be selected via PLAYWRIGHT_MODULE and CHROMIUM_BINARY. Screenshot folders are review artifacts and are excluded from the installed application by the existing release packager.
