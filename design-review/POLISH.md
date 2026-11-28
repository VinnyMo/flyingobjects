# Observe interaction review

Alpha 5 presented a segmented mode switch above a shutter-shaped menu button. On compact phones both offered entry to photography, while compass instructions occupied another control. Alpha 6 uses one bottom row. The bright central Camera action opens a full-screen preview. The flanking Layers and Motion controls remain in the same positions as Motion changes state. Settings houses compass guidance and advanced alignment.

| Screen | Alpha 5 | Alpha 6 |
| --- | --- | --- |
| Observe, portrait | [Before](polish-before/402x874/03-observe.png) | [After](polish-after/402x874/03-observe.png) |
| Observe, landscape | [Before](polish-before/874x402/03-observe.png) | [After](polish-after/874x402/03-observe.png) |
| Camera opening | [Before](polish-before/journeys/camera-opening.jpg) | [After](polish-after/journeys/camera-opening.jpg) |
| Camera ready | [Before](polish-before/journeys/camera-active.jpg) | [After](polish-after/journeys/camera-active.jpg) |
| Compass setup | [Before](polish-before/journeys/compass-setup.jpg) | [After](polish-after/journeys/compass-setup.jpg) |

The screenshot folders cover 320×568, 390×844, 402×874, 874×402 and 1440×900. The journeys subdirectories include permission denial, private drafts, authentication, role-specific workflows, empty and network-error states. Test media, coordinates and accounts are synthetic. Full authentication and moderation journeys use an isolated SQLite database. Opening and ready frames use a deliberately delayed browser camera. They show visual feedback and do not measure real-device startup latency.

## Interaction references

- Keep the sky visible around a small group of controls. [Sky Guide gallery](https://www.fifthstarlabs.com/sky-guide)
- Keep adjustments secondary to moving around the sky. [Stellarium Mobile](https://stellarium.com/products/)
- Distinguish opening the camera from pressing the shutter. [Apple Camera guide](https://support.apple.com/guide/iphone/camera-basics-iph263472f78/ios)
- Give visitors a direct path from exploration to a photograph. [Seek by iNaturalist](https://www.inaturalist.org/pages/seek_app)

## Physical acceptance

On iPhone, enable Motion and confirm that the label stays fixed while its selection changes. Try denying permission, dragging, and opening Compass setup with and without fresh readings. Enter Camera from Observe, cancel during startup, reopen, zoom and close. Check that the camera indicator goes out and the previous sky layers return.
