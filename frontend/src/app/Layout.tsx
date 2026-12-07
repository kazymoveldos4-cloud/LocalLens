import { useCallback, useEffect, useState } from "react";
import { Link, Outlet, useLocation } from "react-router-dom";
import { Globe2, Menu, UserRound } from "lucide-react";
import { navigation } from "./navigation";
import { Sidebar } from "../shared/components/Sidebar";
import { useAuth } from "../lib/auth";
import { format, kk } from "../shared/i18n";
export function Layout() {
  const auth = useAuth();
  const [open, setOpen] = useState(false);
  const [compact, setCompact] = useState(() => {
    try {
      return localStorage.getItem("locallens.sidebar.compact") !== "false";
    } catch {
      return true;
    }
  });
  const toggleCompact = () =>
    setCompact((value) => {
      const next = !value;
      try {
        localStorage.setItem("locallens.sidebar.compact", String(next));
      } catch {
        /* Storage may be unavailable in private contexts. */
      }
      return next;
    });
  const close = useCallback(() => setOpen(false), []);
  useEffect(() => {
    const media = window.matchMedia("(min-width: 861px)");
    const change = () => {
      if (media.matches) setOpen(false);
    };
    media.addEventListener("change", change);
    return () => media.removeEventListener("change", change);
  }, []);
  const location = useLocation();
  const mapFirst = location.pathname === "/";
  const current = navigation.find((item) => item.path === location.pathname);
  return (
    <div
      className={`app-shell explorer-shell ${compact ? "is-compact" : ""} ${mapFirst ? "map-first-shell" : ""}`}
    >
      <a
        className="skip-link"
        href="#main"
        onClick={(event) => {
          event.preventDefault();
          const main = document.getElementById("main");
          main?.focus();
          main?.scrollIntoView({ block: "start" });
        }}
      >
        {kk.shell.skip}
      </a>
      <Sidebar
        open={open}
        onClose={close}
        compact={compact}
        onToggleCompact={toggleCompact}
      />
      {open && (
        <button
          className="sidebar-overlay"
          aria-label={kk.shell.closeMenu}
          onClick={close}
        />
      )}
      <div className="workspace" inert={open}>
        <header className="topbar">
          <div className="breadcrumbs">
            <button
              id="mobile-menu-toggle"
              className="icon-button mobile-menu"
              aria-label={open ? kk.shell.closeMenu : kk.shell.openMenu}
              aria-expanded={open}
              aria-controls="main-sidebar"
              onClick={() => setOpen(!open)}
            >
              <Menu size={22} />
            </button>
            <span className="breadcrumb-brand">{kk.brand.name}</span>
            <span className="breadcrumb-divider" aria-hidden="true">
              /
            </span>
            <strong>
              {current?.label ??
                (location.pathname === "/profile"
                  ? kk.account.profile
                  : location.pathname === "/login" ||
                      location.pathname === "/register"
                    ? kk.account.login
                    : kk.sections.notFound.eyebrow)}
            </strong>
          </div>
          {mapFirst && <div id="discover-search-slot" />}
          <span className="language-label" aria-label={kk.shell.languageLabel}>
            <Globe2 size={15} />
            {kk.shell.language}
            <Link
              className="icon-button"
              to={auth.session ? "/profile" : "/login"}
              title={auth.session ? kk.account.profile : kk.account.login}
              aria-label={auth.session ? kk.account.profile : kk.account.login}
            >
              <UserRound size={17} />
            </Link>
          </span>
        </header>
        <main id="main" tabIndex={-1}>
          <Outlet />
        </main>
        <footer className="page-footer">
          <span>
            {format(kk.shell.copyright, { year: new Date().getFullYear() })}
          </span>
          <span>{kk.shell.footer}</span>
        </footer>
      </div>
    </div>
  );
}
