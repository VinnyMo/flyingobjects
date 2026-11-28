# Architecture

## Browser

Vite compiles a TypeScript application with a Canvas 2D drawing surface. A three-axis perspective camera projects 3D directions onto that surface. Canvas keeps the exhibit small and works without WebGL. HTML buttons and a native dialog expose the same aircraft to pointer, touch and keyboard users. The view has a fixed virtual focal length relative to viewport dimensions. It makes no optical field-of-view claim.

The simulator supplies fictional flight paths in a local scenario. The default scenario center is 45° N, 9° E. The first accepted device or manual position places the scenario at that observer. Subsequent changes move the observer independently. Neither coordinates nor device angles appear in HTTP requests.

Geodetic positions and ellipsoid heights are converted into WGS84 Earth-centered Earth-fixed Cartesian vectors. Subtract the observer vector, then rotate by observer longitude and latitude into local east, north and up axes. True bearing is atan2(east, north), elevation is atan2(up, hypot(east,north)), and slant range is the vector norm. Relative altitude is the difference in ellipsoid heights. The radius filter uses horizontal great-circle distance on a mean-radius sphere, a sub-percent approximation to ellipsoidal geodesic distance. Selection includes the 80.4672 km boundary. If the circle is empty, sort the available catalog by horizontal distance and take up to five.

Curvature can give negative elevation even when aircraft altitude exceeds observer altitude. Negative-elevation aircraft stay in the list. Terrain, buildings, atmospheric refraction and receiver coverage are outside the model. Synthetic aircraft heights are geometric. An unknown observer altitude currently assumes zero ellipsoid meters and can be overridden in settings. Pressure altitude has a different reference from geometric altitude and cannot be substituted as a precise ellipsoid height.

The sensor adapter rotates a rear-facing sightline with intrinsic Z-X′-Y″ device orientation angles. Screen orientation determines the visible right and up axes. Compass and relative-heading messages tell the observer when to align manually. Device motion and camera permissions are unnecessary. The renderer uses the dot products of the world vector with camera right, up and forward. Ground is the clipped half-plane where a pixel ray points below the local horizontal.

## Service

The loopback Node service exposes GET /api/health and GET /api/sky. It accepts no observer inputs. A replaceable synchronous provider returns one synthetic catalog shared by all visitors. Lazy snapshot generation removes idle upstream work. Concurrent readers reuse serialized JSON. Failures back off exponentially up to five minutes. A previous snapshot retains its original timestamp through failure. Clients extrapolate up to ten seconds, show stale status after two refresh intervals or a failed fetch, and suspend polling and animation when hidden. Sensor rendering uses requestAnimationFrame independently of snapshot refresh.

Nginx serves static assets and rate-limits API traffic. Production uses one unprivileged service and a private systemd state directory for quota accounting. The synthetic feed makes zero external requests. The independent regional adapter serves aggregate measurements from the authenticated FlyItalyADSB radius endpoint.

## Regional traffic

The HTTP server delegates fixed region IDs to a provider with an asynchronous region(id) method. It shares one in-flight request and one summary cache entry per region. A single Node process atomically reserves each upstream attempt against its rolling-minute and UTC-month counters before sending. Refresh intervals grow with active area count and remaining allowance. Errors trigger provider-wide backoff, and any cached summary retains its original timestamp. Persistent service state contains counters and aggregate diagnostics. The viewer requests summaries while the regional panel is visible. See [data sources](DATA_SOURCES.md).
