# Observing and saving a photograph

Open Observe and choose the outside camera. The browser asks for video permission at that point. A microphone is unnecessary. Camera mode clears all sky references. Review reconstructs eligible annotations from capture-time metadata. [Camera, zoom and location field guide](CAMERA_LOCATION.md)

Capture observation saves a private draft with the original camera photograph when the browser supports still capture. Other browsers save a JPEG of the full camera frame. Both capture paths exclude application overlays. The camera stops after capture, on leaving the page, or when the page becomes hidden. The private review identifies the capture method.

The record includes the UTC time of the shutter request, available observer and orientation estimates, the provenance of those estimates, and reported accuracy where available. Browser acquisition latency can separate that timestamp from actual exposure. The region at the recorded view center is an estimate. Compare celestial objects uses that saved time and pose to rank nearby bright catalog stars and solar-system bodies by angular separation. Manual observations, uncertain north and lens misalignment can affect the comparisons. The observer records their own identification assessment. Historical aircraft review is manual.

## Private archive and publication

Originals up to 10 MiB and private notes share two IndexedDB stores in the observing browser profile. Download private original saves a separate copy. Clearing site data, private browsing or storage eviction can erase local observations. Anyone who can access that browser profile may be able to read them. Server backups cover the moderation archive only.

Edit the description, characteristics, investigation state and evidence in private review, or delete the record. For voluntary publication, prepare a separate public description, choose a broad observer region, inspect the resized photograph and approve the preview. The public copy contains the UTC date, optional six-hour UTC time block and estimated constellation. Browser and server re-encoding remove private photographic metadata. Review visible landmarks, people and text in the photograph. The original, private notes, exact coordinates and exact time stay in the browser. Public copies require observer authorization and moderator approval. Deleting a local record leaves any previously submitted copy in moderation or in the public archive.

## iPhone field check

1. In Safari, grant orientation and location access and check the sky horizon while rotating the phone. Try camera denial first and confirm the ordinary sky view remains usable.
2. Enable the rear camera, check the preview in both orientations, take a photo, and confirm the camera indicator switches off. Verify the saved photo excludes overlays.
3. Inspect measurements and their sources. Save a private description, reload, open the private archive, and run the celestial comparison.
4. Prepare a public copy. Check that the public description starts empty, choose the observer region, inspect the image and confirm only the optional broad time block is shown. Submit a legitimately observed case only with explicit consent.

## Development validation

Run the ordinary test suite for known celestial reference directions and unavailable metadata. To exercise the full browser capture and local storage lifecycle, start a local Vite server with `npm run dev -- --host 127.0.0.1 --port 4789 --strictPort`, then run `node scripts/check-camera.cjs` using a local Playwright installation with Chromium. When Playwright is installed elsewhere set `PLAYWRIGHT_MODULE` to its module path and, if needed, `CHROMIUM_BINARY` to the installed Chromium executable. The test uses a synthetic camera, a new browser profile, and intercepted session and submission endpoints.

Public research statistics count moderator-approved observations. Moderators mark synthetic demonstrations separately. Publishing authorizes display of the reviewed copy. The project's MIT software license does not grant a license to reuse an observer's photographs.

Choose **Photograph** in Observe or **Submit observation** in Unidentified Flying Objects. An imported JPEG can supply embedded GPS coordinates to the private draft. Imported PNGs and JPEGs without supported GPS tags have unknown coordinates. Imported observation time is entered by the observer in UTC. Reviewers see the reported capture method, a coarse consistency result for supported U.S. states, and the number of other exact matches to the server-processed JPEG. A reported state discrepancy needs a written moderator assessment. These checks cannot authenticate the camera, rule out location spoofing, or reliably detect AI imagery. Reviews should seek independently corroborated observations, landmarks and lighting.

Alpha 3 preserves the original private draft when sign-in is needed. The public preview restores the selected fields and asks for consent after authentication. The description is optional. A supported broad region can be suggested from the saved observation, including embedded photograph coordinates. The observer can choose location withheld. Imported photographs never inherit the current observer position as their historical capture location.
