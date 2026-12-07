import { AuthPage } from "../features/auth/AuthPage";
import { ProfilePage } from "../features/profile/ProfilePage";
import { kk } from "../shared/i18n";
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
import { EventsPage } from "../features/events/EventsPage";
export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<HomePage />} />
        <Route path="login" element={<AuthPage />} />
        <Route path="register" element={<AuthPage />} />
        <Route path="profile" element={<ProfilePage />} />
        <Route path="explore" element={<ExplorePage />} />
        <Route path="hidden-gems" element={<HiddenGemsPage />} />
        <Route path="culture" element={<CulturePage />} />
        <Route path="events" element={<EventsPage />} />
        <Route path="saved" element={<SavedPage />} />
        <Route path="route-planner" element={<RoutePlannerPage />} />
        <Route path="ai-guide" element={<AiGuidePage />} />
        <Route path="wildlens" element={<WildLensPage />} />
        <Route
          path="*"
          element={<SectionPage {...kk.sections.notFound} next={[]} />}
        />
      </Route>
    </Routes>
  );
}
