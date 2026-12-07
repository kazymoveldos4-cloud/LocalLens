import { useLocation, useNavigate } from "react-router-dom";
import { Heart } from "lucide-react";
import { useAuth } from "../../lib/auth";
import { useCloud, toggleCloudPlace } from "../../lib/cloud";
import { kk } from "../i18n";
export function CloudSaveButton({ id }: { id: string }) {
  const auth = useAuth(),
    cloud = useCloud(),
    navigate = useNavigate(),
    location = useLocation();
  const saved = cloud.places.some((p) => p.place_id === id);
  const busy =
    !auth.ready ||
    cloud.loading ||
    cloud.pending.includes(id) ||
    Boolean(auth.session && cloud.error);
  return (
    <button
      type="button"
      className={"feature-save " + (saved ? "saved" : "")}
      disabled={busy}
      aria-pressed={saved}
      aria-label={
        !auth.session
          ? kk.account.authRequired
          : saved
            ? kk.featurePages.unsave
            : kk.featurePages.save
      }
      title={
        !auth.session
          ? kk.account.authRequired
          : saved
            ? kk.featurePages.unsave
            : kk.featurePages.save
      }
      onClick={() => {
        if (!auth.session) {
          navigate(
            "/login?next=" +
              encodeURIComponent(location.pathname + location.search),
          );
          return;
        }
        void toggleCloudPlace(id);
      }}
    >
      <Heart size={17} fill={saved ? "currentColor" : "none"} />
    </button>
  );
}
