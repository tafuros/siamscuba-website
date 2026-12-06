// Google tag gateway for advertisers - serves Google's tag scripts and
// measurement hits first-party from siamscuba.com instead of
// googletagmanager.com. First-party requests survive Safari ITP and most
// content blockers, so fewer conversions go missing.
//
// Each Google tag gets its own reserved path, forwarded unchanged (prefix
// included) to that tag's gateway host <tag-id-lowercase>.fps.goog - the
// gateway keys the measurement path off the request path.
//   /metrics/*     -> GTM-TN3SM66Q (web container: GA4 + its tags)
//   /adsmetrics/*  -> AW-18357382437 (the Ads gtag loaded directly in index.html)
//
// Health checks (each answers "ok"):
//   https://siamscuba.com/metrics/healthy
//   https://siamscuba.com/metrics/?validate_geo=healthy
//
// Rollback: point the loaders in index.html back at www.googletagmanager.com;
// this file can stay (it only answers its own two paths).
// Based on https://vercel.com/kb/guide/google-tag-gateway-for-advertisers-on-vercel
import { geolocation, rewrite } from "@vercel/functions";

export const GATEWAYS: Record<string, string> = {
  "/metrics": "gtm-tn3sm66q.fps.goog",
  "/adsmetrics": "aw-18357382437.fps.goog",
};

// Location headers the gateway reads. Strip any a caller sent, so a visitor
// cannot spoof their own location into the reports.
const GEO_HEADERS = [
  "x-forwarded-country",
  "x-forwarded-region",
  "x-forwarded-countryregion",
  "x-forwarded-geolocation",
];

export function gatewayTarget(url: URL): URL | null {
  for (const [prefix, host] of Object.entries(GATEWAYS)) {
    if (url.pathname === prefix || url.pathname.startsWith(prefix + "/")) {
      // "/metrics" -> "/metrics/": the gateway serves the loader at the slash.
      const path = url.pathname === prefix ? prefix + "/" : url.pathname;
      return new URL(`https://${host}${path}${url.search}`);
    }
  }
  return null;
}

// NOTE: geolocation().region is Vercel's edge-network region (e.g. "sin1"),
// NOT the visitor's region - the ISO 3166-2 subdivision is countryRegion.
type Geo = { country?: string; countryRegion?: string; city?: string; latitude?: string; longitude?: string };

export function geoHeaders(geo: Geo): Record<string, string> {
  const out: Record<string, string> = {};
  const country = geo.country?.toUpperCase();
  const region = geo.countryRegion?.toUpperCase();
  if (country && region) out["X-Forwarded-CountryRegion"] = `${country}-${region}`;
  else if (country) out["X-Forwarded-Country"] = country;

  const parts: string[] = [];
  const lat = Number(geo.latitude);
  const lon = Number(geo.longitude);
  if (geo.latitude && geo.longitude && Math.abs(lat) <= 90 && Math.abs(lon) <= 180) {
    parts.push(`latlong=${lat},${lon}`);
  }
  if (geo.city) {
    let city = geo.city;
    try {
      city = decodeURIComponent(city);
    } catch {
      city = "";
    }
    if (city && /^[\x20-\x7e]+$/.test(city) && !/[;=]/.test(city)) parts.push(`city=${city}`);
  }
  if (parts.length) out["X-Forwarded-Geolocation"] = parts.join(";");
  return out;
}

export default function middleware(request: Request): Response | undefined {
  const target = gatewayTarget(new URL(request.url));
  if (!target) return undefined; // matcher keeps us off every other path

  const headers = new Headers(request.headers);
  for (const h of GEO_HEADERS) headers.delete(h);
  for (const [k, v] of Object.entries(geoHeaders(geolocation(request)))) headers.set(k, v);

  return rewrite(target, { request: { headers } });
}

export const config = {
  runtime: "nodejs",
  matcher: ["/metrics", "/metrics/:path*", "/adsmetrics", "/adsmetrics/:path*"],
};
