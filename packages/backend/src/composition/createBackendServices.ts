import { LocationService, OsmGeocoderAdapter, type GeocoderPort } from "../modules/location";

export interface BackendDependencies {
  geocoder?: GeocoderPort;
}

export interface BackendServices {
  location: LocationService;
}

export function createBackendServices(deps: BackendDependencies = {}): BackendServices {
  const geocoder = deps.geocoder ?? new OsmGeocoderAdapter();
  return {
    location: new LocationService(geocoder),
  };
}
