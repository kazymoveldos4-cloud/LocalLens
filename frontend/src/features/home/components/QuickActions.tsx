import { Link } from "react-router-dom";
import { Route, Sparkles, ScanEye, ArrowUpRight } from "lucide-react";
import { kk } from "../../../shared/i18n";
export function QuickActions() {
  return (
    <nav className="travel-quick" aria-label={kk.travel.quickTitle}>
      {[
        { path: "/route-planner", label: kk.travel.quickRoute, icon: Route },
        { path: "/ai-guide", label: kk.travel.quickAI, icon: Sparkles },
        { path: "/wildlens", label: kk.travel.quickWild, icon: ScanEye },
      ].map(({ path, label, icon: Icon }) => (
        <Link to={path} key={path}>
          <Icon size={19} />
          <span>{label}</span>
          <ArrowUpRight size={15} />
        </Link>
      ))}
    </nav>
  );
}
