import { z } from "zod";

export const locationSuggestionSchema = z.object({
  id: z.string(),
  label: z.string(),
  subtitle: z.string(),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

export const locationSearchInputSchema = z.object({
  query: z.string().trim().min(2).max(120),
  biasLat: z.coerce.number().min(-90).max(90).optional(),
  biasLng: z.coerce.number().min(-180).max(180).optional(),
});

export const locationSearchOutputSchema = z.object({
  results: z.array(locationSuggestionSchema),
});

export const locationReverseInputSchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
});

export const geoSourceSchema = z.enum(["gps", "search", "map_pin"]);

export const locationReverseOutputSchema = z.object({
  label: z.string().nullable(),
});

export type GeoSourceDto = z.infer<typeof geoSourceSchema>;
export type LocationSuggestion = z.infer<typeof locationSuggestionSchema>;
export type LocationSearchInput = z.infer<typeof locationSearchInputSchema>;
export type LocationSearchOutput = z.infer<typeof locationSearchOutputSchema>;
export type LocationReverseInput = z.infer<typeof locationReverseInputSchema>;
export type LocationReverseOutput = z.infer<typeof locationReverseOutputSchema>;
