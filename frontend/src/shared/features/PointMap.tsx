import { lazy, Suspense, type ComponentProps } from "react";
import { kk } from "../i18n";
const Map = lazy(() => import("./FeatureMap"));
export function PointMap(props: ComponentProps<typeof Map>) {
  return (
    <Suspense
      fallback={
        <div className="feature-map-fallback" role="status">
          {kk.featurePages.mapLoading}
        </div>
      }
    >
      <Map {...props} />
    </Suspense>
  );
}
