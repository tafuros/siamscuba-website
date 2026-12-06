import { describe, expect, it } from "vitest";
import { gatewayTarget, geoHeaders } from "../../middleware";

const t = (p: string) => gatewayTarget(new URL(`https://siamscuba.com${p}`))?.toString() ?? null;

describe("tag gateway routing", () => {
  it("forwards the GTM path with its prefix and query intact", () => {
    expect(t("/metrics/?id=GTM-TN3SM66Q")).toBe("https://gtm-tn3sm66q.fps.goog/metrics/?id=GTM-TN3SM66Q");
    expect(t("/metrics/g/collect?v=2")).toBe("https://gtm-tn3sm66q.fps.goog/metrics/g/collect?v=2");
  });
  it("restores the trailing slash on the bare prefix", () => {
    expect(t("/metrics")).toBe("https://gtm-tn3sm66q.fps.goog/metrics/");
    expect(t("/adsmetrics?id=AW-18357382437")).toBe("https://aw-18357382437.fps.goog/adsmetrics/?id=AW-18357382437");
  });
  it("leaves look-alike and unrelated paths alone", () => {
    expect(t("/metricsfoo")).toBeNull();
    expect(t("/he/metrics")).toBeNull();
    expect(t("/")).toBeNull();
  });
});

describe("tag gateway geo headers", () => {
  it("uses the ISO subdivision (countryRegion), never the edge region", () => {
    expect(geoHeaders({ country: "th", countryRegion: "84", latitude: "10.09", longitude: "99.83", city: "Ko%20Tao" })).toEqual({
      "X-Forwarded-CountryRegion": "TH-84",
      "X-Forwarded-Geolocation": "latlong=10.09,99.83;city=Ko Tao",
    });
  });
  it("falls back to country only and drops bad values", () => {
    expect(geoHeaders({ country: "IL", latitude: "200", longitude: "5", city: "a;b" })).toEqual({ "X-Forwarded-Country": "IL" });
    expect(geoHeaders({ city: "Tel%20Aviv%E2%80%93Yafo" })).toEqual({});
    expect(geoHeaders({})).toEqual({});
  });
});
