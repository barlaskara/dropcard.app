import {
  Coffee,
  GraduationCap,
  MapPin,
  Music,
  PartyPopper,
  QrCode,
  Sparkles,
  Wine,
} from "lucide-react";
import type { MatchPool, PoolCategory } from "@/lib/matchbox/types";

export function PoolCategoryIcon({
  category,
  kind,
  className = "size-5",
}: {
  category?: PoolCategory;
  kind?: MatchPool["kind"];
  className?: string;
}) {
  if (kind === "gps") return <MapPin className={className} aria-hidden />;
  switch (category) {
    case "cafe":
      return <Coffee className={className} aria-hidden />;
    case "festival":
      return <Music className={className} aria-hidden />;
    case "party":
      return <PartyPopper className={className} aria-hidden />;
    case "uni":
      return <GraduationCap className={className} aria-hidden />;
    case "bar":
      return <Wine className={className} aria-hidden />;
    case "event":
      return <Sparkles className={className} aria-hidden />;
    default:
      return <QrCode className={className} aria-hidden />;
  }
}
