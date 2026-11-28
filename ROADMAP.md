# Observation and research roadmap

## Observing now

Validate the six sky layers outdoors on iPhone against known landmarks, Polaris, and the Moon. Record clock accuracy, location uncertainty and compass calibration separately from catalog accuracy. Preserve manual navigation and low bandwidth. Retain the independent FlyItalyADSB service for future passive list/map work.

## Private observation capture

Design an explicit capture action and a private record first. Retain the original photograph, cryptographic digest, UTC observation time and uncertainty, observer coordinates and accuracy, phone orientation with its reference frame and available sensor accuracy, calculated celestial region, catalog version, and observer description. Unknown accuracy stays unknown. Request camera permission only when capture starts. Before implementing uploads, define access controls, retention, export and deletion for originals.

## Retrospective assessment

Proposed workflow: seal the observation privately, then review completed past observations after the observing session. Query completed historical days for identified candidate aircraft, recording coverage gaps, timestamps, source, uncertainty, and alternative explanations. Exclude current-day traces and rolling live-feed lookups from this workflow. Free-tier candidate discovery by location and time is a significant limitation. Assess ordinary astronomical sources first using the original observation time. Keep the research interface separate from the live compass. [Historical data findings](DATA_SOURCES.md)

## Voluntary public case files

Publication requires a separate opt-in and a preview of exactly what will be shared. Assign a case ID and include the sanitized photo, observation date/time with privacy-appropriate precision, approximate location, apparent constellation, description, identification assessment, evidence quality, review status and candidate corroborating observations. Keep the original private. Re-encode public derivatives, strip EXIF/GPS and other embedded metadata, review visible landmarks and descriptions, and coarsen times/locations where combinations could identify an observer. Serve public derivatives from separate storage and an allowlisted public schema. Plan moderation, withdrawal, deletion and an assessment revision history before accepting submissions.

Assess corroboration by independent evidence, temporal uncertainty and geographic compatibility. Use statuses such as unreviewed, insufficient evidence, probable identification, identified, and unresolved. Missing tracking coverage or an unresolved assessment does not establish extraordinary behavior.
