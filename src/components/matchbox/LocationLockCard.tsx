import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  CheckCircle2,
  Loader2,
  LocateFixed,
  MapPin,
  Search,
  X,
} from "lucide-react";
import {
  searchOsmLocations,
  type OsmLocationSuggestion,
} from "@/lib/location.functions";
import type { GeoCoords, GeoSource, GeoStatus } from "@/hooks/useGeolocation";
import { cn } from "@/lib/utils";

interface LocationLockCardProps {
  pinLocation: boolean;
  onTogglePinLocation: () => void;
  radiusM: number;
  onRadiusChange: (radius: number) => void;
  locationLabel: string;
  onLocationLabelChange: (label: string) => void;
  geoStatus: GeoStatus;
  geoCoords: GeoCoords | null;
  geoSource: GeoSource;
  geoError: string | null;
  onRequestGps: () => void;
  onSelectOsmLocation: (coords: GeoCoords, label: string) => void;
  description?: string;
}

export function LocationLockCard({
  pinLocation,
  onTogglePinLocation,
  radiusM,
  onRadiusChange,
  locationLabel,
  onLocationLabelChange,
  geoStatus,
  geoCoords,
  geoSource,
  geoError,
  onRequestGps,
  onSelectOsmLocation,
  description = "Require scanners to be physically nearby to unlock this Spark.",
}: LocationLockCardProps) {
  const searchOsm = useServerFn(searchOsmLocations);

  const [query, setQuery] = useState("");
  const [results, setResults] = useState<OsmLocationSuggestion[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  const containerRef = useRef<HTMLDivElement>(null);
  const requestIdRef = useRef(0);

  // Close autocomplete dropdown on outside pointer click
  useEffect(() => {
    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    return () => document.removeEventListener("mousedown", handlePointerDown);
  }, []);

  // Debounced OpenStreetMap address autocomplete
  useEffect(() => {
    if (!pinLocation) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setIsSearching(false);
      setHasSearched(false);
      setActiveIndex(-1);
      return;
    }

    const reqId = ++requestIdRef.current;
    setIsSearching(true);

    const timer = setTimeout(() => {
      void (async () => {
        try {
          const res = await searchOsm({
            data: {
              query: trimmed,
              biasLat: geoCoords?.lat ?? null,
              biasLng: geoCoords?.lng ?? null,
            },
          });
          if (reqId !== requestIdRef.current) return;
          setResults(res.results);
          setHasSearched(true);
          setIsDropdownOpen(true);
          setActiveIndex(res.results.length > 0 ? 0 : -1);
        } catch {
          if (reqId !== requestIdRef.current) return;
          setResults([]);
          setHasSearched(true);
        } finally {
          if (reqId === requestIdRef.current) {
            setIsSearching(false);
          }
        }
      })();
    }, 280);

    return () => clearTimeout(timer);
  }, [query, pinLocation, searchOsm, geoCoords?.lat, geoCoords?.lng]);

  const handlePickSuggestion = (item: OsmLocationSuggestion) => {
    const formattedLabel = item.subtitle
      ? `${item.label}, ${item.subtitle.split(",")[0].trim()}`
      : item.label;
    const cleanLabel = formattedLabel.slice(0, 60);
    onSelectOsmLocation({ lat: item.lat, lng: item.lng }, cleanLabel);
    setQuery(item.label);
    setResults([]);
    setIsDropdownOpen(false);
    setHasSearched(false);
    setActiveIndex(-1);
  };

  return (
    <div className="space-y-3 rounded-2xl border border-border bg-secondary/40 p-3.5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <MapPin className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
          <div>
            <p className="text-xs font-bold text-foreground">Location Lock (Optional)</p>
            <p className="text-[11px] leading-snug text-muted-foreground">{description}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onTogglePinLocation}
          role="switch"
          aria-checked={pinLocation}
          className={cn(
            "theme-motion min-h-8 shrink-0 rounded-xl border px-3 text-xs font-bold",
            pinLocation
              ? "border-primary bg-primary text-primary-foreground"
              : "border-border bg-card text-muted-foreground hover:text-foreground",
          )}
        >
          {pinLocation ? "On" : "Off"}
        </button>
      </div>

      {pinLocation && (
        <div className="space-y-3 border-t border-border/80 pt-3">
          {/* Device GPS Status + Action */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="min-w-0 flex-1">
              {geoStatus === "locating" && (
                <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                  <Loader2 className="size-3.5 shrink-0 animate-spin text-primary" aria-hidden />
                  <span>Detecting device GPS…</span>
                </span>
              )}
              {geoStatus !== "locating" && geoCoords && (
                <span className="inline-flex flex-wrap items-center gap-1.5 font-mono text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 className="size-3.5 shrink-0" aria-hidden />
                  <span>
                    {geoSource === "search" ? "Pinned via OSM" : "Pinned via GPS"}
                    {geoSource === "gps" && geoCoords.accuracyM ? ` (±${geoCoords.accuracyM}m)` : ""}
                  </span>
                  <span className="text-[10px] text-muted-foreground">
                    {geoCoords.lat.toFixed(4)}, {geoCoords.lng.toFixed(4)}
                  </span>
                </span>
              )}
              {geoStatus !== "locating" && !geoCoords && geoStatus === "error" && (
                <span className="text-destructive">
                  {geoError || "GPS unavailable — search an address below."}
                </span>
              )}
              {geoStatus === "idle" && !geoCoords && (
                <span className="text-muted-foreground">
                  Use GPS or type an address below to pin.
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={onRequestGps}
              disabled={geoStatus === "locating"}
              className="theme-motion inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-xl border border-border bg-card px-2.5 text-[11px] font-semibold text-foreground hover:bg-secondary disabled:opacity-50"
            >
              <LocateFixed className="size-3.5 text-primary" aria-hidden />
              <span>{geoStatus === "locating" ? "Locating…" : "Use My GPS"}</span>
            </button>
          </div>

          {geoError && geoCoords && (
            <p className="text-[11px] text-amber-600 dark:text-amber-400">{geoError}</p>
          )}

          {/* OpenStreetMap Address Autocomplete */}
          <div ref={containerRef} className="relative space-y-1">
            <label
              htmlFor="osm-location-search"
              className="flex items-center justify-between text-[11px] font-medium text-muted-foreground"
            >
              <span>Or search address / place</span>
              <span className="font-mono text-[10px] opacity-75">OpenStreetMap</span>
            </label>

            <div className="relative flex items-center">
              <Search
                className="pointer-events-none absolute left-3 size-3.5 text-muted-foreground"
                aria-hidden
              />
              <input
                id="osm-location-search"
                type="text"
                autoComplete="off"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  if (e.target.value.trim().length >= 2) {
                    setIsDropdownOpen(true);
                  }
                }}
                onFocus={() => {
                  if (results.length > 0 || hasSearched) {
                    setIsDropdownOpen(true);
                  }
                }}
                onKeyDown={(e) => {
                  if (!isDropdownOpen || results.length === 0) return;
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setActiveIndex((prev) => (prev + 1) % results.length);
                  } else if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setActiveIndex((prev) => (prev - 1 + results.length) % results.length);
                  } else if (e.key === "Enter" && activeIndex >= 0 && results[activeIndex]) {
                    e.preventDefault();
                    handlePickSuggestion(results[activeIndex]);
                  } else if (e.key === "Escape") {
                    setIsDropdownOpen(false);
                  }
                }}
                placeholder="Type street, café, park, or campus…"
                className="min-h-10 w-full rounded-xl border border-border bg-background py-2 pr-8 pl-8.5 text-xs text-foreground outline-none focus:border-ring placeholder:text-muted-foreground/60"
              />
              {isSearching ? (
                <Loader2
                  className="pointer-events-none absolute right-2.5 size-3.5 animate-spin text-primary"
                  aria-hidden
                />
              ) : query ? (
                <button
                  type="button"
                  onClick={() => {
                    setQuery("");
                    setResults([]);
                    setHasSearched(false);
                    setIsDropdownOpen(false);
                  }}
                  aria-label="Clear address search"
                  className="absolute right-2 rounded-md p-0.5 text-muted-foreground hover:text-foreground"
                >
                  <X className="size-3.5" aria-hidden />
                </button>
              ) : null}
            </div>

            {isDropdownOpen && (results.length > 0 || (hasSearched && !isSearching)) && (
              <div
                role="listbox"
                aria-label="OpenStreetMap address suggestions"
                className="absolute right-0 left-0 z-30 mt-1 max-h-56 overflow-y-auto rounded-xl border border-border bg-card shadow-lift"
              >
                {results.length > 0 ? (
                  <ul className="divide-y divide-border/60 py-1">
                    {results.map((item, idx) => (
                      <li key={item.id} role="option" aria-selected={idx === activeIndex}>
                        <button
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            handlePickSuggestion(item);
                          }}
                          onMouseEnter={() => setActiveIndex(idx)}
                          className={cn(
                            "flex w-full items-start gap-2.5 px-3 py-2 text-left text-xs transition-colors",
                            idx === activeIndex
                              ? "bg-primary/10 text-foreground"
                              : "text-foreground hover:bg-secondary/70",
                          )}
                        >
                          <MapPin
                            className="mt-0.5 size-3.5 shrink-0 text-primary"
                            aria-hidden
                          />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-semibold">{item.label}</span>
                            {item.subtitle && (
                              <span className="block truncate text-[11px] text-muted-foreground">
                                {item.subtitle}
                              </span>
                            )}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <div className="px-3 py-2.5 text-[11px] text-muted-foreground">
                    No matching places found on OpenStreetMap. Try adding a city or street name.
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Allowed Radius */}
          <div className="space-y-1">
            <span className="block text-[11px] font-medium text-muted-foreground">
              Allowed scan radius
            </span>
            <div className="flex gap-1.5">
              {[100, 300, 1000].map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => onRadiusChange(r)}
                  className={cn(
                    "theme-motion min-h-8 flex-1 rounded-xl border text-[11px] font-semibold",
                    radiusM === r
                      ? "border-primary/60 bg-primary/15 text-primary"
                      : "border-border bg-card text-muted-foreground hover:text-foreground",
                  )}
                >
                  {r >= 1000 ? `${r / 1000} km` : `${r} m`}
                </button>
              ))}
            </div>
          </div>

          {/* Editable Spot Hint */}
          <div className="space-y-1">
            <label
              htmlFor="spark-spot-hint"
              className="block text-[11px] font-medium text-muted-foreground"
            >
              Spot label shown to scanners (optional)
            </label>
            <input
              id="spark-spot-hint"
              type="text"
              maxLength={60}
              value={locationLabel}
              onChange={(e) => onLocationLabelChange(e.target.value)}
              placeholder="e.g. Blue Bottle Patio, Main Stage, Library 2F"
              className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground outline-none focus:border-ring placeholder:text-muted-foreground/60"
            />
          </div>
        </div>
      )}
    </div>
  );
}
