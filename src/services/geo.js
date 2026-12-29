const UA = "SHADOW-v7.2/1.0 (https://github.com/ymparmar/SHADOW; deals-and-timeline)";
let nominatimChain = Promise.resolve();

function enqueueNominatim(task) {
  const run = nominatimChain.then(task, task);
  nominatimChain = run.catch(() => {});
  return run;
}

export async function reverseGeocode(lat, lon) {
  const latitude = Number(lat);
  const longitude = Number(lon);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    const err = new Error("Latitude and longitude are required.");
    err.status = 400;
    throw err;
  }
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
    const err = new Error("Coordinates are out of range.");
    err.status = 400;
    throw err;
  }
  const url = `https://nominatim.openstreetmap.org/reverse?lat=${encodeURIComponent(latitude)}&lon=${encodeURIComponent(longitude)}&format=json&zoom=16&addressdetails=1`;
  const data = await enqueueNominatim(async () => {
    let lastStatus = 0;
    for (const wait of [0, 1200, 2500, 4000]) {
      if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
      const res = await fetch(url, {
        headers: { "User-Agent": UA, Accept: "application/json" }
      });
      lastStatus = res.status;
      const body = await res.json().catch(() => ({}));
      if (res.ok) return body;
    }
    const err = new Error(`Reverse geocoding is unavailable right now (${lastStatus}).`);
    err.status = 502;
    throw err;
  });
  const address = data.address || {};
  const city = address.city || address.town || address.village || address.suburb || address.state_district || "";
  return {
    ok: true,
    lat: latitude,
    lon: longitude,
    displayName: data.display_name || "",
    city,
    state: address.state || "",
    country: address.country || "",
    source: "openstreetmap-nominatim"
  };
}

export function nearbyMapsUrl(query, lat, lon) {
  const q = encodeURIComponent(`${query} shop`);
  if (Number.isFinite(Number(lat)) && Number.isFinite(Number(lon))) {
    return `https://www.google.com/maps/search/${q}/@${Number(lat)},${Number(lon)},14z`;
  }
  return `https://www.google.com/maps/search/${encodeURIComponent(`${query} near me`)}`;
}
