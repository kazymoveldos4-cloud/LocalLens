import { kk } from "../i18n";
import type { Region } from "../data/destinations";
export function RegionFilters({
  value,
  onChange,
}: {
  value: Region;
  onChange: (r: Region) => void;
}) {
  return (
    <div className="travel-regions" aria-label={kk.dashboard.destinations}>
      {(Object.keys(kk.dashboard.regions) as Region[]).map((region) => (
        <button
          key={region}
          aria-pressed={value === region}
          onClick={() => onChange(region)}
        >
          {kk.dashboard.regions[region]}
        </button>
      ))}
    </div>
  );
}
