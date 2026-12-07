import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth, logout } from "../../lib/auth";
import { privateRequest, type Profile } from "../../lib/account";
import { FeaturePage } from "../../shared/features/FeatureUI";
import { AccountRequired } from "../../shared/features/AccountRequired";
import { kk } from "../../shared/i18n";
export function ProfilePage() {
  const auth = useAuth();
  const [profile, setProfile] = useState<Profile | null>(null),
    [error, setError] = useState(""),
    [attempt, setAttempt] = useState(0),
    [busy, setBusy] = useState(false);
  const uid = auth.session?.user.id;
  useEffect(() => {
    let active = true;
    setProfile(null);
    setError("");
    if (uid)
      void privateRequest("profile", "GET", undefined, uid)
        .then((value) => {
          const p = value as Profile;
          if (
            p.id !== uid ||
            !Number.isInteger(p.saved_places_count) ||
            !Number.isInteger(p.trips_count)
          )
            throw Error(kk.account.cloudError);
          if (active) setProfile(p);
        })
        .catch((e) => {
          if (active)
            setError(e instanceof Error ? e.message : kk.account.cloudError);
        });
    return () => {
      active = false;
    };
  }, [uid, attempt]);
  return (
    <FeaturePage title={kk.account.profile}>
      {!auth.session ? (
        <AccountRequired />
      ) : (
        <section className="feature-itinerary">
          {profile && profile.id === uid ? (
            <>
              <h2>{profile.display_name || kk.account.noName}</h2>
              <p>{profile.email}</p>
              <div className="feature-tabs">
                <Link className="button secondary" to="/saved">
                  {kk.account.savedCount}
                  <strong>{profile.saved_places_count}</strong>
                </Link>
                <Link className="button secondary" to="/route-planner">
                  {kk.account.tripCount}
                  <strong>{profile.trips_count}</strong>
                </Link>
              </div>
            </>
          ) : (
            !error && <p role="status">{kk.account.loading}</p>
          )}
          {error && (
            <p className="feature-error" role="alert">
              {error}
              <button onClick={() => setAttempt((n) => n + 1)}>
                {kk.account.retry}
              </button>
            </p>
          )}
          <button
            className="button secondary"
            disabled={busy}
            onClick={() => {
              setBusy(true);
              void logout()
                .catch((e) => setError(e.message))
                .finally(() => setBusy(false));
            }}
          >
            {kk.account.logout}
          </button>
        </section>
      )}
    </FeaturePage>
  );
}
