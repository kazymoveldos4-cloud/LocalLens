import { useState } from "react";
import {
  useNavigate,
  useSearchParams,
  useLocation,
  Link,
} from "react-router-dom";
import {
  login,
  register,
  sendRecovery,
  verifyEmail,
  changePassword,
  useAuth,
} from "../../lib/auth";
import { supabase } from "../../lib/supabase";
import { FeaturePage } from "../../shared/features/FeatureUI";
import { kk, invalidField } from "../../shared/i18n";
export function AuthPage() {
  const location = useLocation();
  const auth = useAuth(),
    navigate = useNavigate(),
    [params] = useSearchParams();
  const [mode, setMode] = useState<"login" | "register" | "recover">(
      params.get("mode") === "register" || location.pathname === "/register"
        ? "register"
        : "login",
    ),
    [step, setStep] = useState<"form" | "code" | "password">("form"),
    [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [again, setAgain] = useState(""),
    [name, setName] = useState(""),
    [code, setCode] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const next = params.get("next");
  const destination =
    next?.startsWith("/") && !next.startsWith("//") && !next.includes("\\")
      ? next
      : "/profile";
  const reset = () => {
    setStep("form");
    setPassword("");
    setAgain("");
    setCode("");
    setError("");
    setNotice("");
  };
  async function submit() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (step === "password" || auth.recovering) {
        if (password !== again) throw Error(kk.account.passwordMismatch);
        await changePassword(password);
        setNotice(kk.account.passwordDone);
        navigate("/profile", { replace: true });
      } else if (step === "code") {
        await verifyEmail(email, code, mode === "recover");
        setCode("");
        if (mode === "recover") setStep("password");
        else navigate(destination, { replace: true });
      } else if (mode === "recover") {
        await sendRecovery(email);
        setStep("code");
        setNotice(kk.account.checkEmail);
      } else if (mode === "register") {
        if (password !== again) throw Error(kk.account.passwordMismatch);
        const signedIn = await register(email, password, name);
        if (signedIn) navigate(destination, { replace: true });
        else {
          setStep("code");
          setNotice(kk.account.checkEmail);
        }
      } else {
        await login(email, password);
        navigate(destination, { replace: true });
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : kk.account.failed);
    } finally {
      setBusy(false);
      setPassword("");
      setAgain("");
    }
  }
  const passwordStep = step === "password" || auth.recovering;
  return (
    <FeaturePage
      title={
        passwordStep
          ? kk.account.newPassword
          : mode === "register"
            ? kk.account.register
            : mode === "recover"
              ? kk.account.forgot
              : kk.account.login
      }
    >
      {!supabase ? (
        <p role="status">{kk.account.unavailable}</p>
      ) : (
        <section className="feature-itinerary">
          <div className="feature-tabs">
            {(["login", "register", "recover"] as const).map((m) => (
              <button
                key={m}
                disabled={busy}
                aria-pressed={mode === m}
                onClick={() => {
                  setMode(m);
                  reset();
                }}
              >
                {m === "login"
                  ? kk.account.login
                  : m === "register"
                    ? kk.account.register
                    : kk.account.forgot}
              </button>
            ))}
          </div>
          <form
            className="ai-login"
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            {!passwordStep && (
              <label>
                {kk.account.email}
                <input
                  type="email"
                  name="email"
                  autoComplete="email"
                  required
                  disabled={busy || step === "code"}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  onInvalid={(e) => invalidField(e.currentTarget)}
                  onInput={(e) => e.currentTarget.setCustomValidity("")}
                />
              </label>
            )}
            {mode === "register" && step === "form" && !passwordStep && (
              <label>
                {kk.account.name}
                <input
                  autoComplete="nickname"
                  maxLength={100}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
            )}
            {step === "code" && !passwordStep ? (
              <label>
                {kk.account.code}
                <input
                  autoComplete="one-time-code"
                  inputMode="numeric"
                  minLength={6}
                  maxLength={10}
                  pattern="[0-9]{6,10}"
                  required
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  onInvalid={(e) => invalidField(e.currentTarget)}
                  onInput={(e) => e.currentTarget.setCustomValidity("")}
                />
              </label>
            ) : (
              (mode !== "recover" || passwordStep) && (
                <>
                  <label>
                    {passwordStep
                      ? kk.account.newPassword
                      : kk.account.password}
                    <input
                      type="password"
                      autoComplete={
                        mode === "login" && !passwordStep
                          ? "current-password"
                          : "new-password"
                      }
                      required
                      minLength={mode === "login" && !passwordStep ? 1 : 8}
                      maxLength={128}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      onInvalid={(e) => invalidField(e.currentTarget)}
                      onInput={(e) => e.currentTarget.setCustomValidity("")}
                    />
                  </label>
                  {(mode === "register" || passwordStep) && (
                    <>
                      <label>
                        {kk.account.passwordAgain}
                        <input
                          type="password"
                          autoComplete="new-password"
                          required
                          minLength={8}
                          maxLength={128}
                          value={again}
                          onChange={(e) => setAgain(e.target.value)}
                          onInvalid={(e) => invalidField(e.currentTarget)}
                          onInput={(e) => e.currentTarget.setCustomValidity("")}
                        />
                      </label>
                      <small>{kk.account.passwordHint}</small>
                    </>
                  )}
                </>
              )
            )}
            <button className="button primary" disabled={busy}>
              {busy
                ? kk.account.loading
                : passwordStep
                  ? kk.account.updatePassword
                  : step === "code"
                    ? kk.account.verify
                    : mode === "recover"
                      ? kk.account.sendCode
                      : mode === "register"
                        ? kk.account.register
                        : kk.account.login}
            </button>
            {notice && <p role="status">{notice}</p>}
            {error && (
              <p className="feature-error" role="alert">
                {error}
              </p>
            )}
          </form>
        </section>
      )}
      {auth.session && !auth.recovering && (
        <Link className="feature-text-button" to="/profile">
          {kk.account.profile}
        </Link>
      )}
    </FeaturePage>
  );
}
