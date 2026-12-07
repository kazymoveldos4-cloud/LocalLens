import { useState } from "react";
import { safeTicket, type TravelEvent } from "../../lib/events";
import { isDesktop } from "../../lib/runtime";
import { kk } from "../../shared/i18n";
export function TicketLink({ event }: { event: TravelEvent }) {
  const [error, setError] = useState(false);
  const usable =
    event.ticket_url &&
    safeTicket(event.ticket_url) &&
    event.status !== "cancelled" &&
    event.phase !== "ended";
  return (
    <>
      {usable ? (
        <a
          className="button primary"
          href={event.ticket_url!}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => {
            if (!isDesktop()) return;
            e.preventDefault();
            setError(false);
            const bridge = (
              window as unknown as {
                __TAURI_INTERNALS__: {
                  invoke: (
                    cmd: string,
                    args: { url: string },
                  ) => Promise<unknown>;
                };
              }
            ).__TAURI_INTERNALS__;
            if (typeof bridge?.invoke !== "function") {
              setError(true);
              return;
            }
            void bridge
              .invoke("open_event_ticket", { url: event.ticket_url! })
              .catch(() => setError(true));
          }}
        >
          {event.source === "catalog" ? kk.events6.officialSite : kk.events6.tickets}
        </a>
      ) : (
        <span className="feature-muted">{kk.events6.noTickets}</span>
      )}
      {error && <p role="alert">{kk.events6.linkError}</p>}
    </>
  );
}
