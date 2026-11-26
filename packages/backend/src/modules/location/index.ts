export { LocationService } from "./application/LocationService";
export type { GeocoderPort } from "./ports/GeocoderPort";
export { OsmGeocoderAdapter, type OsmGeocoderOptions } from "./infra/OsmGeocoderAdapter";
export { InMemoryGeocoder } from "./infra/InMemoryGeocoder";
export {
  dedupeParts,
  formatPhotonFeature,
  formatNominatimItem,
  formatReverseNominatim,
  formatReversePhoton,
  type PhotonFeature,
  type NominatimItem,
} from "./domain/formatters";
