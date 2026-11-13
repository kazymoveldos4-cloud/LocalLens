import {
  House,
  Compass,
  Gem,
  Landmark,
  Bookmark,
  Route,
  Sparkles,
  ScanEye,
} from "lucide-react";
export const navigation = [
  { path: "/", label: "Главная", english: "Home", icon: House },
  { path: "/explore", label: "Исследовать", english: "Explore", icon: Compass },
  {
    path: "/hidden-gems",
    label: "Скрытые жемчужины",
    english: "Hidden Gems",
    icon: Gem,
  },
  { path: "/culture", label: "Культура", english: "Culture", icon: Landmark },
  {
    path: "/saved",
    label: "Сохранённое",
    english: "Saved Places",
    icon: Bookmark,
  },
  {
    path: "/route-planner",
    label: "Мои маршруты",
    english: "Route Planner",
    icon: Route,
  },
  { path: "/ai-guide", label: "AI-гид", english: "AI Guide", icon: Sparkles },
  { path: "/wildlens", label: "WildLens", english: "WildLens", icon: ScanEye },
];
