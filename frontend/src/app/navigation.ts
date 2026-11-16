import {
  CalendarDays,
  House,
  Compass,
  Gem,
  Landmark,
  Bookmark,
  Route,
  Sparkles,
  ScanEye,
} from "lucide-react";
import { kk } from "../shared/i18n";
export const navigation = [
  { path: "/", label: kk.nav.home, icon: House, group: "discover" },
  { path: "/explore", label: kk.nav.explore, icon: Compass, group: "discover" },
  {
    path: "/hidden-gems",
    label: kk.nav.hiddenGems,
    icon: Gem,
    group: "discover",
  },
  {
    path: "/culture",
    label: kk.nav.culture,
    icon: Landmark,
    group: "discover",
  },
  {
    path: "/events",
    label: kk.nav.events,
    icon: CalendarDays,
    group: "discover",
  },
  {
    path: "/route-planner",
    label: kk.nav.routePlanner,
    icon: Route,
    group: "tools",
  },
  { path: "/saved", label: kk.nav.saved, icon: Bookmark, group: "tools" },
  { path: "/ai-guide", label: kk.nav.aiGuide, icon: Sparkles, group: "tools" },
  { path: "/wildlens", label: kk.nav.wildlens, icon: ScanEye, group: "tools" },
] as const;
