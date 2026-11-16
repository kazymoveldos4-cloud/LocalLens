import { useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { kk } from "../../shared/i18n";
import {
  worldPoints,
  cultureDestinations,
  type MapPoint,
} from "../../shared/features/data";
import {
  FeaturePage,
  DetailDialog,
  SaveButton,
  DeviceNotice,
} from "../../shared/features/FeatureUI";
type Category = keyof typeof kk.featurePages.cultureCategories;
type CultureId = (typeof cultureDestinations)[number];
function cultureSource(id: CultureId, category: Category) {
  if (id === "kyoto")
    return category === "cuisine"
      ? "https://kyoto.travel/en/food-and-drink/"
      : "https://kyoto.travel/en/activities";
  if (id === "venice")
    return category === "traditions"
      ? "https://www.italia.it/en/veneto/venice/venice-island-murano"
      : category === "festivals"
        ? "https://www.labiennale.org/en"
        : "https://www.italia.it/en/veneto/venice/guide-history-facts";
  if (id === "seoul")
    return "https://english.visitseoul.net/mvp/SeoulTraditionalCultureExperienceCourse/ENN034902";
  return "https://www.indonesia.travel/id/id/destination/bali-nusa-tenggara/bali/bali---subak";
}
export function CulturePage() {
  const [category, setCategory] = useState<Category>("traditions"),
    [country, setCountry] = useState("all"),
    [selected, setSelected] = useState<{
      point: MapPoint;
      title: string;
      text: string;
      source: string;
    } | null>(null);
  const items = cultureDestinations.filter(
    (id) => country === "all" || country === id,
  );
  return (
    <FeaturePage
      title={kk.nav.culture}
      subtitle={kk.featurePages.cultureSubtitle}
    >
      <div className="feature-toolbar">
        <div className="feature-tabs" aria-label={kk.featurePages.category}>
          {(Object.keys(kk.featurePages.cultureCategories) as Category[]).map(
            (key) => (
              <button
                key={key}
                aria-pressed={category === key}
                onClick={() => setCategory(key)}
              >
                {kk.featurePages.cultureCategories[key]}
              </button>
            ),
          )}
        </div>
        <label className="feature-filter">
          {kk.featurePages.country}
          <select
            aria-label={kk.featurePages.country}
            value={country}
            onChange={(e) => setCountry(e.target.value)}
          >
            <option value="all">{kk.featurePages.all}</option>
            {cultureDestinations.map((id) => (
              <option key={id} value={id}>
                {kk.discovery.destinations[id].country}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="feature-editorial-grid">
        {items.map((id) => {
          const point = worldPoints.find((p) => p.id === id)!;
          const copy = kk.featurePages.cultures[id as CultureId][category];
          return (
            <article className="feature-editorial-card" key={id}>
              <button
                onClick={() =>
                  setSelected({
                    point,
                    ...copy,
                    source: cultureSource(id, category),
                  })
                }
                aria-label={copy.title}
              >
                <img
                  src={point.image}
                  alt={kk.discovery.destinations[id].alt}
                  width={800}
                  height={600}
                />
                <span className="feature-editorial-caption">
                  <small>{point.country}</small>
                  <strong>{copy.title}</strong>
                </span>
              </button>
              <div>
                <p>{copy.text}</p>
                <button
                  className="feature-text-button"
                  onClick={() =>
                    setSelected({
                      point,
                      ...copy,
                      source: cultureSource(id, category),
                    })
                  }
                >
                  {kk.featurePages.details}
                  <ArrowUpRight size={15} />
                </button>
              </div>
            </article>
          );
        })}
      </div>
      {selected && (
        <DetailDialog title={selected.title} onClose={() => setSelected(null)}>
          <div className="feature-detail-body">
            <img
              className="feature-detail-image"
              src={selected.point.image}
              alt={selected.point.label}
            />
            <p>{selected.text}</p>
            <div className="feature-detail-actions">
              <a
                className="button primary"
                href={selected.source}
                target="_blank"
                rel="noopener noreferrer"
              >
                {kk.featurePages.source}
                <ArrowUpRight size={15} />
              </a>
              <SaveButton
                point={selected.point}
                label={kk.featurePages.saveDirection}
              />
            </div>
            <DeviceNotice />
          </div>
        </DetailDialog>
      )}
    </FeaturePage>
  );
}
