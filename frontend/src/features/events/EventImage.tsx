import { useEffect, useState } from "react";
import { MapPin } from "lucide-react";
import { apiBaseUrl } from "../../lib/api";
import type { TravelEvent } from "../../lib/events";
export function EventImage({ event }: { event: TravelEvent }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    setUrl("");
    if (!event.image_url) return;
    const c = new AbortController();
    let blobUrl = "";
    void fetch(apiBaseUrl + "/api/top-events/" + event.id + "/image", {
      signal: c.signal,
    })
      .then(async (r) => {
        if (
          !r.ok ||
          r.headers.get("content-type")?.split(";")[0] !== "image/jpeg"
        )
          return;
        const blob = await r.blob();
        if (blob.size > 2_000_000 || c.signal.aborted) return;
        blobUrl = URL.createObjectURL(blob);
        setUrl(blobUrl);
      })
      .catch(() => {});
    return () => {
      c.abort();
      if (blobUrl) URL.revokeObjectURL(blobUrl);
    };
  }, [event.id, event.image_url]);
  return url ? (
    <img src={url} alt={event.name} width={800} height={500} loading="lazy" />
  ) : (
    <span className="events-image-placeholder">
      <MapPin size={32} />
    </span>
  );
}
