import { Route, Routes } from "react-router-dom";
import { Layout } from "./Layout";
import { HomePage } from "../features/home/HomePage";
import { ExplorePage } from "../features/explore/ExplorePage";
import { HiddenGemsPage } from "../features/hidden-gems/HiddenGemsPage";
import { CulturePage } from "../features/culture/CulturePage";
import { SavedPage } from "../features/saved/SavedPage";
import { RoutePlannerPage } from "../features/route-planner/RoutePlannerPage";
import { AiGuidePage } from "../features/ai-guide/AiGuidePage";
import { WildLensPage } from "../features/wildlens/WildLensPage";
import { SectionPage } from "../components/SectionPage";
export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<HomePage />} />
        <Route path="explore" element={<ExplorePage />} />
        <Route path="hidden-gems" element={<HiddenGemsPage />} />
        <Route path="culture" element={<CulturePage />} />
        <Route path="saved" element={<SavedPage />} />
        <Route path="route-planner" element={<RoutePlannerPage />} />
        <Route path="ai-guide" element={<AiGuidePage />} />
        <Route path="wildlens" element={<WildLensPage />} />
        <Route
          path="*"
          element={
            <SectionPage
              eyebrow="404"
              title="Это место ещё не на карте"
              description="Страница не найдена. Вернитесь к началу путешествия."
              next={[]}
            />
          }
        />
      </Route>
    </Routes>
  );
}
