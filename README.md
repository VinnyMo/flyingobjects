# Flying Objects

A mobile-first virtual sky with fictional traffic, a horizon that follows the phone, and an observer-relative aircraft list. The exhibit opens in manual mode. On phones, tap **Enable Sky View** for sensor controls. Desktop opens with drag controls. The hamburger menu contains nearby aircraft and observer settings. Keyboard users can focus the sky and use the arrow keys.

The prototype serves synthetic tracks only. It can run entirely on one VPS with no database, provider account, camera, analytics, or runtime npm dependencies. Geolocation and manual coordinates stay in tab memory. The target production hostname is flyingobjects.vincentmossman.com.

- [Run the app and test an iPhone](START_HERE.md)
- [Geometry, rendering and service design](ARCHITECTURE.md)
- [Provider terms, quotas and credentials](PROVIDERS.md)
- [Deploy, validate and update the origin](DEPLOYMENT.md)
- [Future work](ROADMAP.md) and [release history](CHANGELOG.md)

Original application code is licensed under the [MIT License](LICENSE). External data retains its own terms.
