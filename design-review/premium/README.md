# Alpha 7 visual acceptance

The baseline is the alpha.6 application at commit c580f3f. Browser media, locations and accounts are disposable. No test cases were sent to the public archive.

| Viewport in CSS pixels | Alpha 6 | Alpha 7 |
| --- | --- | --- |
| 440 × 956 | [Before](before/440x956/) | [After](after/440x956/) |
| 402 × 874 | [Before](before/402x874/) | [After](after/402x874/) |
| 390 × 844 | [Before](before/390x844/) | [After](after/390x844/) |
| 320 × 568 | [Before](before/320x568/) | [After](after/320x568/) |
| 956 × 440 | [Before](before/956x440/) | [After](after/956x440/) |
| 1440 × 900 | [Before](before/1440x900/) | [After](after/1440x900/) |

Each folder includes welcome, city search, first and returning Observe, navigation, Aircraft, archive, Research, Account, Settings, compass setup, camera startup, ready camera, import and review. Moderation, case details, signed-in Account and private archive use an isolated application database. The [baseline journeys](before/journeys/) and [release journeys](after/journeys/) cover sign-in, registration, submission preview, recovery states and optional alignment.

## Viewfinder and zoom

Alpha 6 created its preview inside the main application after a module import, then showed the video before playback delivered a frame. Both were opportunities for an intermediate render. A physical Safari trace of the original symptom was unavailable.

The new shell is a fixed child of the body and enters its opening state in the same event handler as the tap. A decoded frame or a frame-ready fallback gates video visibility. Chromium and WebKit tests sample the shell on the tap and on successive animation frames; compare each edge to the visual viewport; and check visible video geometry, permission denial, cancellation, track termination and reopening. During the one-second scenario the viewport changes to landscape. Measurements use browser-provided synthetic cameras and include test-machine scheduling. A separate canvas-stream experiment intermittently produced no metadata in Linux WebKit. The app bounds playback and frame readiness together and offers retry/import on failure.

| Delayed camera acquisition | Chromium time to ready | WebKit time to ready |
| --- | --- | --- |
| 0 ms | 172 ms | 480 ms |
| 250 ms | 337 ms | 519 ms |
| 1000 ms | 1112 ms | 1523 ms |
| 3000 ms | 3083 ms | 3364 ms |

The maximum viewport edge deviation was 0 CSS pixels across 599 samples. The shutter and zoom rail had disjoint touch targets in both orientations.

| Evidence | Chromium | WebKit |
| --- | --- | --- |
| Raw timings, sampled frame counts, start and end rectangles, edge deviation and drag values | [JSON](viewfinder/chromium.json) | [JSON](viewfinder/webkit.json) |
| Opening → waiting → ready → closed | [Opening](viewfinder/chromium-opening.jpg) · [Waiting](viewfinder/chromium-waiting.jpg) · [Ready](viewfinder/chromium-hardware-portrait-min.jpg) · [Closed](viewfinder/chromium-closed.jpg) | [Opening](viewfinder/webkit-opening.jpg) · [Waiting](viewfinder/webkit-waiting.jpg) · [Ready](viewfinder/webkit-hardware-portrait-min.jpg) · [Closed](viewfinder/webkit-closed.jpg) |
| Camera-controlled zoom | [Min](viewfinder/chromium-hardware-portrait-min.jpg) · [Mid](viewfinder/chromium-hardware-portrait-mid.jpg) · [Max](viewfinder/chromium-hardware-portrait-max.jpg) | [Min](viewfinder/webkit-hardware-portrait-min.jpg) · [Mid](viewfinder/webkit-hardware-portrait-mid.jpg) · [Max](viewfinder/webkit-hardware-portrait-max.jpg) |
| Digital zoom, landscape | [Min](viewfinder/chromium-digital-landscape-min.jpg) · [Mid](viewfinder/chromium-digital-landscape-mid.jpg) · [Max](viewfinder/chromium-digital-landscape-max.jpg) | [Min](viewfinder/webkit-digital-landscape-min.jpg) · [Mid](viewfinder/webkit-digital-landscape-mid.jpg) · [Max](viewfinder/webkit-digital-landscape-max.jpg) |

Upward and downward pointer drags exercise the native vertical range. Chromium also sends multi-touch pinch input and checks the same range value and indicator. The existing capture suite checks original/crop retention and comparison registration.

## iPhone acceptance

1. In Safari open Camera from a fresh welcome screen, then from Observe. Repeat with camera permission undecided and already granted. The dark viewfinder should fill the available viewport immediately.
2. Rotate before the preview appears, close during startup, reopen and background Safari. Confirm that a late stream never appears after closing and the iPhone camera indicator goes out.
3. Drag up and down on the right edge and pinch in the preview in both orientations. Check the magnification readout, center shutter, lower-left import action and clearance around the Dynamic Island and home indicator.
4. Capture a stationary landmark and compare the saved composition with the full original. Keep the draft private. WebKit automation does not exercise physical optics, Safari's browser chrome transitions or actual permission sheets.
