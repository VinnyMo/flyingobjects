export function browserFix(): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation)
      return reject(
        Error(
          "Browser location is unavailable. Enter a manual location in Observe settings.",
        ),
      );
    navigator.geolocation.getCurrentPosition(
      (p) => {
        const { latitude, longitude, accuracy } = p.coords,
          age = Date.now() - p.timestamp;
        if (
          ![latitude, longitude, accuracy, age].every(Number.isFinite) ||
          Math.abs(latitude) > 90 ||
          Math.abs(longitude) > 180 ||
          accuracy < 0 ||
          accuracy > 5000 ||
          age > 60000 ||
          age < -5000
        )
          return reject(
            Error(
              "Location is stale or uncertain. Try again or enter a manual location.",
            ),
          );
        resolve(p);
      },
      (e) =>
        reject(
          Error(
            e.code === 1
              ? "Location permission denied. Allow location in browser settings or use manual coordinates."
              : "A location fix was unavailable. Try again or enter a manual location.",
          ),
        ),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 15000 },
    );
  });
}
export function surveyCell(lat: number, lon: number) {
  return (
    "cell-" + Math.round((lat + 90) * 2) + "-" + Math.round((lon + 180) * 2)
  );
}
