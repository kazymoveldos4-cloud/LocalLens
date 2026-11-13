import { useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { Aperture, ArrowUpRight, Menu, X } from "lucide-react";
import { navigation } from "./navigation";
export function Layout() {
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const current = navigation.find((item) => item.path === location.pathname);
  return (
    <div className="app-shell">
      <a className="skip-link" href="#main">
        Перейти к содержимому
      </a>
      <aside className={`sidebar ${open ? "is-open" : ""}`}>
        <NavLink to="/" className="brand" onClick={() => setOpen(false)}>
          <span className="brand-mark">
            <Aperture size={28} />
          </span>
          LocalLens<span className="green-text">.</span>
        </NavLink>
        <p className="nav-caption">ВАШ МИР БЛИЖЕ</p>
        <nav aria-label="Главная навигация">
          {navigation.map(({ path, label, icon: Icon }) => (
            <NavLink
              key={path}
              to={path}
              end={path === "/"}
              onClick={() => setOpen(false)}
              className={({ isActive }) =>
                `nav-link ${isActive ? "active" : ""}`
              }
            >
              <Icon size={19} />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-note">
          <span>
            Меньше туристических троп.
            <br />
            Больше настоящего.
          </span>
          <ArrowUpRight size={20} />
          <small>Новый взгляд на знакомый мир</small>
        </div>
        <div className="sidebar-footer">
          <span className="status-dot" />
          Foundation <span>v0.1</span>
        </div>
      </aside>
      {open && (
        <button
          className="sidebar-overlay"
          aria-label="Закрыть меню"
          onClick={() => setOpen(false)}
        />
      )}
      <div className="workspace">
        <header className="topbar">
          <div className="breadcrumbs">
            <button
              className="icon-button mobile-menu"
              aria-label={open ? "Закрыть меню" : "Открыть меню"}
              aria-expanded={open}
              onClick={() => setOpen(!open)}
            >
              {open ? <X size={22} /> : <Menu size={22} />}
            </button>
            <span>LocalLens</span>
            <span>/</span>
            <strong>{current?.english ?? "404"}</strong>
          </div>
          <span className="topbar-tag">Откройте своё рядом ✳</span>
        </header>
        <main id="main" tabIndex={-1}>
          <Outlet />
        </main>
        <footer className="page-footer">
          <span>© {new Date().getFullYear()} LocalLens</span>
          <span>Места. Люди. Истории.</span>
        </footer>
      </div>
    </div>
  );
}
