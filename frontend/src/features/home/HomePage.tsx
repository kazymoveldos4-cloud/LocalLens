import { Link } from "react-router-dom";
import {
  ArrowRight,
  Compass,
  Gem,
  Sparkles,
  MapPin,
  Route,
  ScanEye,
} from "lucide-react";
import { ApiStatus } from "../../components/ApiStatus";
import { isSupabaseConfigured } from "../../lib/supabase";
const journeys = [
  {
    title: "За пределами путеводителя",
    label: "Hidden Gems",
    description: "Маленькие открытия с большой историей.",
    path: "/hidden-gems",
    icon: Gem,
    color: "sand",
  },
  {
    title: "У каждого места свой голос",
    label: "Culture",
    description: "Традиции, люди и культурный контекст.",
    path: "/culture",
    icon: Compass,
    color: "sage",
  },
  {
    title: "Ваш личный проводник",
    label: "AI Guide",
    description: "Идеи для путешествий с помощью AI.",
    path: "/ai-guide",
    icon: Sparkles,
    color: "lavender",
  },
];
export function HomePage() {
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">ЛЮБОПЫТСТВО ВЕДЁТ ДАЛЬШЕ</span>
          <h1>
            Мир ближе, чем кажется<span className="green-text">.</span>
          </h1>
        </div>
        <span className="badge">Начало путешествия</span>
      </div>
      <section className="hero">
        <div className="hero-copy">
          <span className="hero-kicker">
            <MapPin size={15} />
            МЕСТА С ХАРАКТЕРОМ
          </span>
          <h2>
            Сверните
            <br />с привычного
            <br />
            <em>маршрута.</em>
          </h2>
          <p>
            Взгляните на знакомые улицы по-новому.
            <br />
            Найдите места, которые хочется сохранить.
          </p>
          <Link to="/explore" className="button light">
            Начать исследование
            <ArrowRight size={18} />
          </Link>
        </div>
        <div className="landscape" aria-hidden="true">
          <div className="sun" />
          <div className="hill hill-back" />
          <div className="hill hill-middle" />
          <div className="hill hill-front" />
          <div className="trail" />
          <div className="map-label">
            <MapPin size={17} />
            Где-то начинается ваша история
          </div>
          <span className="landscape-caption">
            A DIFFERENT POINT OF VIEW · LOCALLENS
          </span>
        </div>
      </section>
      <div className="section-heading">
        <h2>Какое открытие сегодня?</h2>
        <span>
          Выберите направление
          <ArrowRight size={16} />
        </span>
      </div>
      <div className="journey-grid">
        {journeys.map(
          ({ title, label, description, path, icon: Icon, color }) => (
            <Link className={`journey-card ${color}`} to={path} key={path}>
              <div className="card-top">
                <span className="card-icon">
                  <Icon size={22} />
                </span>
                <ArrowRight size={18} />
              </div>
              <span className="card-label">{label}</span>
              <h3>{title}</h3>
              <p>{description}</p>
            </Link>
          ),
        )}
      </div>
      <section className="foundation">
        <div>
          <span className="eyebrow">ПРОЕКТ В РАЗРАБОТКЕ</span>
          <h2>Хорошие открытия начинаются с основы</h2>
          <p>
            Навигация и сервер готовы к развитию. Карта, реальные места и
            AI-функции — следующий этап.
          </p>
          <div className="feature-links">
            <Link to="/route-planner">
              <Route size={16} />
              Маршруты
              <ArrowRight size={14} />
            </Link>
            <Link to="/wildlens">
              <ScanEye size={16} />
              WildLens
              <ArrowRight size={14} />
            </Link>
          </div>
        </div>
        <div className="connection-panel">
          <ApiStatus />
          <p className="config-note">
            Frontend Supabase:{" "}
            {isSupabaseConfigured ? "настроен" : "ожидает переменных окружения"}
            . Статус настройки не проверяет доступность базы.
          </p>
        </div>
      </section>
    </>
  );
}
