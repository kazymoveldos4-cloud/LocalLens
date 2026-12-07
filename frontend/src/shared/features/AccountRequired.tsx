import { Link } from "react-router-dom";
import { useAuth } from "../../lib/auth";
import { kk } from "../i18n";
export function AccountRequired() {
  const auth = useAuth();
  return (
    <div className="feature-empty" role="status">
      <h2>{!auth.ready ? kk.account.restore : kk.account.authRequired}</h2>
      {auth.ready && (
        <Link className="button primary" to="/login">
          {kk.account.login}
        </Link>
      )}
    </div>
  );
}
