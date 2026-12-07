import { useState } from "react";
import { kk } from "../../shared/i18n";
import {
  PointCard,
  PointDetails,
  EmptyState,
} from "../../shared/features/FeatureUI";
import { PointMap } from "../../shared/features/PointMap";
import { catalogPoint } from "../../shared/features/catalogData";
import type { MapPoint } from "../../shared/features/data";
import type { CatalogPlace } from "../../lib/catalog";
import type { WildSearch } from "../../lib/wildlens";
import { WildLensTripAction } from "./WildLensTripAction";
const w = kk.wildlens5;
export function WildLensResults({
  result,
  manual,
}: {
  result: WildSearch | null;
  manual: CatalogPlace[] | null;
}) {
  const [active, setActive] = useState<string>(),
    [details, setDetails] = useState<MapPoint | null>(null),
    [place, setPlace] = useState<CatalogPlace | null>(null);
  const analysis = result?.result;
  const points = (manual ?? result?.places ?? []).map(catalogPoint);
  const level = (c: string) =>
    c === "unknown" ? w.unknownLevel : w[c as "high" | "medium" | "low"];
  return (
    <>
      {manual !== null && <p className="feature-notice">{w.manualNotice}</p>}
      {analysis && (
        <>
          <h2>
            {analysis.privacy_sensitive
              ? w.privacy
              : analysis.confidence === "unknown"
                ? w.unknown
                : kk.featurePages.possible}
          </h2>
          {!analysis.privacy_sensitive && (
            <>
              <p>
                {w.confidence}: {level(analysis.confidence)}
              </p>
              <small>{w.confidenceNotice}</small>
              {analysis.observations.length > 0 && (
                <section>
                  <h3>{w.observations}</h3>
                  <ul>
                    {analysis.observations.map((s, i) => (
                      <li key={i}>{s}</li>
                    ))}
                  </ul>
                </section>
              )}
              {analysis.hypotheses.length > 0 && (
                <section>
                  <h3>{w.hypotheses}</h3>
                  {analysis.hypotheses.map((h, i) => (
                    <article key={i} className="wildlens-hypothesis">
                      <strong>{h.name}</strong>
                      <span>
                        {h.country} · {h.region}
                      </span>
                      <p>{h.reasoning}</p>
                      <small>
                        {w.confidence}: {level(h.confidence)}
                      </small>
                    </article>
                  ))}
                </section>
              )}
              {analysis.needs_more_info && (
                <p>{analysis.clarification || w.unknown}</p>
              )}
            </>
          )}
        </>
      )}
      {points.length > 0 ? (
        <section>
          <h3>{w.catalog}</h3>
          <p className="feature-muted">{w.catalogNotice}</p>
          <div className="feature-card-grid">
            {points.map((p, i) => (
              <div key={p.id}>
                <PointCard
                  point={p}
                  onSelect={(p) => setActive(p.id)}
                  onDetails={setDetails}
                />
                <div className="wildlens-card-actions">
                  <button
                    className="feature-text-button"
                    onClick={() => setPlace((manual ?? result!.places)[i])}
                  >
                    {kk.guide4.addTrip}
                  </button>
                  <button
                    className="feature-text-button"
                    onClick={() => setActive(p.id)}
                  >
                    {kk.guide4.map}
                  </button>
                </div>
              </div>
            ))}
          </div>
          <div className="feature-result-map">
            <PointMap
              points={points}
              activeId={active}
              onSelect={(p) => setActive(p.id)}
              onDetails={setDetails}
            />
          </div>
        </section>
      ) : manual !== null ? (
        <EmptyState title={w.notFound} />
      ) : null}
      {place && <WildLensTripAction key={place.id} place={place} />}
      <PointDetails point={details} onClose={() => setDetails(null)} />
    </>
  );
}
