import { useState } from "react";
import { Link } from "react-router-dom";
import type { CatalogPlace } from "../../lib/catalog";
import { getAuth } from "../../lib/auth";
import { getTrip, saveTrip } from "../../lib/account";
import { refreshCloud, useCloud } from "../../lib/cloud";
import { kk, userError } from "../../shared/i18n";
const w = kk.wildlens5;
export function WildLensTripAction({ place }: { place: CatalogPlace }) {
  const cloud = useCloud(),
    [trip, setTrip] = useState(""),
    [day, setDay] = useState(0),
    [title, setTitle] = useState(w.newTripTitle),
    [confirm, setConfirm] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [saved, setSaved] = useState("");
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
            destination_country: place.country,
            ...(place.city ? { destination_city: place.city } : {}),
            days: [{ stops: [{ place_id: place.id }] }],
          })
        ).id;
      } else {
        const t = await getTrip(trip);
        if (getAuth().session?.user.id !== owner) return;
        if (
          !t.days[day] ||
          t.days[day].stops.some((s) => s.place_id === place.id)
        )
          throw Error();
        const days = t.days.map((d, i) => ({
          ...d,
          stops: i === day ? [...d.stops, { place_id: place.id }] : d.stops,
        }));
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
      if (getAuth().session?.user.id === owner) setError(userError(e));
    } finally {
      if (getAuth().session?.user.id === owner) setBusy(false);
    }
  }
  return (
    <fieldset disabled={busy} className="wildlens-trip">
      <legend>
        {kk.guide4.addTrip} · {place.name}
      </legend>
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
          <option value="">{w.newTrip}</option>
          {cloud.trips.map((t) => (
            <option value={t.id} key={t.id}>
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
            {cloud.trips
              .find((t) => t.id === trip)
              ?.days.map((_, i) => (
                <option value={i} key={i}>
                  {kk.guide4.day} {i + 1}
                </option>
              ))}
          </select>
        </label>
      ) : (
        <label>
          {w.tripName}
          <input
            value={title}
            maxLength={200}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
      )}
      <label>
        <input
          type="checkbox"
          checked={confirm}
          onChange={(e) => setConfirm(e.target.checked)}
        />
        {w.confirm}
      </label>
      <button
        className="button primary"
        disabled={!confirm || !title.trim() || cloud.loading}
        onClick={() => void write()}
      >
        {kk.guide4.confirmAdd}
      </button>
      {error && <p role="alert">{error}</p>}
      {saved && (
        <Link to={"/route-planner?trip=" + saved}>{kk.guide4.openPlanner}</Link>
      )}
    </fieldset>
  );
}
