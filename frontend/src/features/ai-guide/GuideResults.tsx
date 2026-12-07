import { useState } from "react";
import { Link } from "react-router-dom";
import { kk, userError } from "../../shared/i18n";
import { PointCard, PointDetails } from "../../shared/features/FeatureUI";
import { PointMap } from "../../shared/features/PointMap";
import { catalogPoint } from "../../shared/features/catalogData";
import type { MapPoint } from "../../shared/features/data";
import { getAuth } from "../../lib/auth";
import { useCloud, refreshCloud } from "../../lib/cloud";
import { saveTrip, getTrip } from "../../lib/account";
import type { CatalogCategory } from "../../lib/catalog";
import type { Answer } from "../../lib/guide";
export function GuideResults({
  answer,
  categories,
}: {
  answer: Answer;
  categories: CatalogCategory[];
}) {
  const cloud = useCloud(),
    [active, setActive] = useState<MapPoint | null>(null),
    [details, setDetails] = useState<MapPoint | null>(null),
    [trip, setTrip] = useState(""),
    [day, setDay] = useState(0),
    [place, setPlace] = useState(""),
    [confirm, setConfirm] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [saved, setSaved] = useState("");
  const points = answer.places.map(catalogPoint),
    plan = answer.plan;
  async function write(kind: "plan" | "stop") {
    const owner = getAuth().session?.user.id;
    if (!owner || busy) return;
    setBusy(true);
    setError("");
    try {
      if (kind === "plan" && plan && confirm) {
        const days = plan.days.map((d) => ({
          stops: [
            ...new Set(
              d.activities.flatMap((a) => (a.place_id ? [a.place_id] : [])),
            ),
          ].map((place_id) => ({ place_id })),
        }));
        if (!days.some((d) => d.stops.length)) throw Error(kk.guide4.noStops);
        const r = await saveTrip({ title: plan.title, days });
        if (getAuth().session?.user.id === owner) {
          setSaved(r.id);
          setConfirm(false);
        }
      } else if (kind === "stop" && trip && place) {
        const current = await getTrip(trip);
        if (getAuth().session?.user.id !== owner) return;
        if (
          !current.days[day] ||
          current.days[day].stops.some((s) => s.place_id === place)
        )
          throw Error(kk.account.tripInvalid);
        current.days[day].stops.push({ place_id: place });
        await saveTrip(
          {
            title: current.title,
            days: current.days,
            ...(current.destination_country
              ? { destination_country: current.destination_country }
              : {}),
            ...(current.destination_city
              ? { destination_city: current.destination_city }
              : {}),
            ...(current.start_date
              ? { start_date: current.start_date, end_date: current.end_date! }
              : {}),
          },
          current.id,
          current.version,
        );
        if (getAuth().session?.user.id === owner) setSaved(current.id);
      }
      await refreshCloud();
    } catch (e) {
      if (getAuth().session?.user.id === owner) setError(userError(e));
    } finally {
      if (getAuth().session?.user.id === owner) setBusy(false);
    }
  }
  return (
    <div className="guide-results">
      {answer.clarification && <p>{answer.clarification}</p>}
      {answer.general_advice.length > 0 && (
        <section>
          <h3>{kk.guide4.unverified}</h3>
          <ul>
            {answer.general_advice.map((x, i) => (
              <li key={i}>{x}</li>
            ))}
          </ul>
        </section>
      )}
      {points.length > 0 && (
        <section>
          <h3>{kk.guide4.verified}</h3>
          <div className="guide-place-grid">
            {points.map((p) => (
              <div key={p.id}>
                <PointCard
                  point={p}
                  onSelect={(p) => setActive(p)}
                  onDetails={setDetails}
                />
                <small>
                  {answer.places.find((x) => "place:" + x.id === p.id)?.city}
                  {" · "}
                  {
                    categories.find(
                      (c) =>
                        c.id ===
                        answer.places.find((x) => "place:" + x.id === p.id)
                          ?.category_id,
                    )?.name
                  }{" "}
                  {answer.places.find((x) => "place:" + x.id === p.id)
                    ?.is_hidden_gem && kk.nav.hiddenGems}
                </small>
                <p>{p.description?.slice(0, 220)}</p>
                <button
                  className="feature-text-button"
                  onClick={() => setActive(p)}
                >
                  {kk.guide4.map}
                </button>
                <button
                  className="feature-text-button"
                  onClick={() => setPlace(p.id.slice(6))}
                >
                  {kk.guide4.addTrip}
                </button>
              </div>
            ))}
          </div>
          {active && (
            <div className="guide-map">
              <PointMap
                points={points}
                activeId={active.id}
                onSelect={(p) => setActive(p)}
                onDetails={setDetails}
              />
            </div>
          )}
          {place && (
            <fieldset disabled={busy}>
              <legend>{kk.guide4.addTrip}</legend>
              <label>
                {kk.guide4.chooseTrip}
                <select
                  aria-label={kk.guide4.chooseTrip}
                  value={trip}
                  onChange={(e) => {
                    setTrip(e.target.value);
                    setDay(0);
                  }}
                >
                  <option value="">{kk.guide4.chooseTrip}</option>
                  {cloud.trips.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {kk.guide4.chooseDay}
                <select
                  aria-label={kk.guide4.chooseDay}
                  value={day}
                  onChange={(e) => setDay(Number(e.target.value))}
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
              <button
                className="button primary"
                disabled={!trip}
                onClick={() => void write("stop")}
              >
                {kk.guide4.confirmAdd}
              </button>
            </fieldset>
          )}
        </section>
      )}
      {plan && (
        <section className="feature-itinerary">
          <h3>{plan.title}</h3>
          <p>
            {plan.destination} · {plan.days.length} {kk.guide4.day}
          </p>
          <p>
            <strong>{kk.guide4.budget}:</strong> {plan.budget_note}
          </p>
          <p>
            <strong>{kk.guide4.transport}:</strong> {plan.transport_note}
          </p>
          {plan.days.map((d, i) => (
            <section key={i}>
              <h4>
                {kk.guide4.day} {i + 1}
              </h4>
              {d.activities.map((a, j) => (
                <p key={j}>
                  <strong>{kk.guide4[a.period]}:</strong> {a.description}{" "}
                  {a.place_id &&
                    answer.places.find((p) => p.id === a.place_id)?.name}
                </p>
              ))}
            </section>
          ))}
          {plan.days.some((d) => d.activities.some((a) => a.place_id)) ? (
            <>
              <label>
                <input
                  type="checkbox"
                  checked={confirm}
                  disabled={busy}
                  onChange={(e) => setConfirm(e.target.checked)}
                />
                {kk.guide4.confirmPlan}
              </label>
              <button
                className="button primary"
                disabled={!confirm || busy}
                onClick={() => void write("plan")}
              >
                {kk.guide4.savePlan}
              </button>
            </>
          ) : (
            <p>{kk.guide4.noStops}</p>
          )}
        </section>
      )}
      {error && (
        <p role="alert" className="feature-error">
          {error}
        </p>
      )}
      {saved && (
        <p role="status">
          {kk.guide4.saved}{" "}
          <Link to={"/route-planner?trip=" + saved}>
            {kk.guide4.openPlanner}
          </Link>
        </p>
      )}
      <PointDetails point={details} onClose={() => setDetails(null)} />
    </div>
  );
}
