import { useState } from "react";
import { Link } from "react-router-dom";
import { getAuth } from "../../lib/auth";
import { useCloud, refreshCloud } from "../../lib/cloud";
import { getTrip, saveTrip } from "../../lib/account";
import type { TravelEvent } from "../../lib/events";
import { kk, userError } from "../../shared/i18n";
import { tripWarnings, eventDate } from "./presentation";
export function EventTripAction({ event }: { event: TravelEvent }) {
  const cloud = useCloud(),
    [trip, setTrip] = useState(""),
    [day, setDay] = useState(0),
    [title, setTitle] = useState(event.name.slice(0, 80)),
    [confirm, setConfirm] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [saved, setSaved] = useState("");
  const selected = cloud.trips.find((t) => t.id === trip),
    warnings = tripWarnings(
      event,
      selected ?? { start_date: null, end_date: null },
      day,
    );
  async function write() {
    const owner = getAuth().session?.user.id;
    if (!owner || !confirm || busy) return;
    setBusy(true);
    setError("");
    try {
      let id: string;
      if (!trip) {
        id = (
          await saveTrip({
            title,
            days: [{ stops: [], event_stops: [{ event_id: event.id }] }],
            ...(event.country ? { destination_country: event.country } : {}),
            ...(event.city ? { destination_city: event.city } : {}),
          })
        ).id;
      } else {
        const t = await getTrip(trip);
        if (getAuth().session?.user.id !== owner) return;
        if (
          !t.days[day] ||
          t.days[day].event_stops?.some((s) => s.event_id === event.id)
        )
          throw Error();
        // If the trip changed since the displayed confirmation, require a fresh confirmation.
        if (selected && selected.version !== t.version)
          throw new Error(kk.events6.conflict);
        const days = t.days.map((d, i) =>
          i === day
            ? {
                ...d,
                event_stops: [...(d.event_stops ?? []), { event_id: event.id }],
              }
            : d,
        );
        id = (
          await saveTrip(
            {
              title: t.title,
              days,
              ...(t.destination_country
                ? { destination_country: t.destination_country }
                : {}),
              ...(t.destination_city
                ? { destination_city: t.destination_city }
                : {}),
              ...(t.start_date
                ? { start_date: t.start_date, end_date: t.end_date! }
                : {}),
            },
            t.id,
            t.version,
          )
        ).id;
      }
      if (getAuth().session?.user.id === owner) {
        setSaved(id);
        setConfirm(false);
        await refreshCloud();
      }
    } catch (e) {
      if (
        getAuth().session?.user.id === owner &&
        e instanceof Error &&
        [kk.events6.conflict, kk.account.conflict].includes(e.message)
      ) {
        setConfirm(false);
        await refreshCloud();
      }
      if (getAuth().session?.user.id === owner)
        setError(
          e instanceof Error && e.message === kk.events6.conflict
            ? e.message
            : userError(e),
        );
    } finally {
      if (getAuth().session?.user.id === owner) setBusy(false);
    }
  }
  return (
    <fieldset className="events-trip" disabled={busy}>
      <legend>{kk.events6.addTrip}</legend>
      <p>{eventDate(event)}</p>
      <label>
        {kk.guide4.chooseTrip}
        <select
          aria-label={kk.guide4.chooseTrip}
          value={trip}
          onChange={(e) => {
            setTrip(e.target.value);
            setDay(0);
            setConfirm(false);
          }}
        >
          <option value="">{kk.events6.newTrip}</option>
          {cloud.trips.map((t) => (
            <option key={t.id} value={t.id}>
              {t.title}
            </option>
          ))}
        </select>
      </label>
      {trip ? (
        <label>
          {kk.guide4.chooseDay}
          <select
            aria-label={kk.guide4.chooseDay}
            value={day}
            onChange={(e) => {
              setDay(Number(e.target.value));
              setConfirm(false);
            }}
          >
            {selected?.days.map((_, i) => (
              <option key={i} value={i}>
                {kk.guide4.day} {i + 1}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <label>
          {kk.events6.tripTitle}
          <input
            maxLength={80}
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              setConfirm(false);
            }}
          />
        </label>
      )}
      {warnings.map((s) => (
        <p className="feature-notice" key={s}>
          {s}
        </p>
      ))}
      <small>{kk.events6.zoneNote}</small>
      <label>
        <input
          type="checkbox"
          checked={confirm}
          onChange={(e) => setConfirm(e.target.checked)}
        />
        {kk.events6.confirm}
      </label>
      <button
        className="button primary"
        disabled={
          !confirm ||
          !title.trim() ||
          cloud.loading ||
          !event.catalogued ||
          event.status === "cancelled"
        }
        onClick={() => void write()}
      >
        {kk.guide4.confirmAdd}
      </button>
      {!event.catalogued && <p>{kk.events6.notCatalogued}</p>}
      {error && <p role="alert">{error}</p>}
      {saved && (
        <Link to={"/route-planner?trip=" + saved}>{kk.guide4.openPlanner}</Link>
      )}
    </fieldset>
  );
}
