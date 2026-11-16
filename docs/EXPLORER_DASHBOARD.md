# LocalLens — Explorer Dashboard

Рабочая ветка: `feature/explorer-dashboard`. Существующий проект и незакоммиченные изменения сохранены. Commit/push, изменения Supabase, базы и секретов не выполнялись.

## Результат

Home переработан из страницы с большим баннером в Explorer Dashboard: компактный поиск, приветствие «Әлемді өз жолыңмен аш», фильтры регионов, интерактивная карта, выбранное направление, быстрые действия, асимметричная сетка международных карточек и компактная подборка необычных мест. Сохранены рекомендации по интересам, диалоги с источниками и живой каталог FastAPI.

Sidebar имеет восемь уникальных пунктов, две группы с простым разделителем, читаемые подписи 14 px, небольшой индикатор активного раздела и подсказки при наведении/фокусе в компактном режиме. Ширина — 232/72 px. Состояние сохраняется в localStorage, при навигации и перезагрузке. При недоступном хранилище приложение продолжает работать. Desktop-оболочка согласованно изменяет ширину панели и отступ контента за 200 ms; карта получает новые размеры через ResizeObserver, контент не перекрывается. При reduced-motion переходы отключаются. Мобильная панель всегда раскрытая, с блокировкой фонового содержимого, ограничением Tab и закрытием Escape. Декоративные заголовки групп и выдуманный профиль не добавлялись.

Тема: #F8FAF9 / #FFFFFF / #087F5B / #066B4D / #152B25 / #61736B / #E5EBE7 / #F4A340. Segoe UI Variable/Segoe UI и системные fallback-шрифты поддерживают казахские символы. Пользовательские строки — централизованно в `frontend/src/locales/kk.json` (`dashboard`, `shell`, `nav`, существующий `discovery`). Общий заголовок секций перенесён в shared/ui с совместимым re-export для прежнего пути.

## Карта и достоверность

Leaflet 1.9.4 + OpenStreetMap: перемещение, zoom, сброс обзора, фильтрация маркеров, выбор карточки и маркера связаны общим состоянием. Маркеры доступны с клавиатуры (Enter/Пробел), фокус не теряется при выборе. Доступна отдельная карточка выбранного направления и диалог подробностей. При сбое загрузки есть сообщение и повторная попытка; карточки остаются доступны.

**Координаты международных направлений демонстрационные:** приблизительные центры городов/регионов, не проверенные POI и не API-результаты. Это явно указано возле карты и в `data/mapPoints.ts`. Они не передаются Route Planner и не записываются в базу. Девять редакционных направлений из предыдущего этапа сохранены. Фильтры остальных мировых регионов показывают честное пустое состояние, пока их каталог не подготовлен. Функция избранного на карточки не добавлялась: действующее хранилище для этих редакционных ID не подключено.

Используется стандартный HTTPS endpoint OSM; attribution видна постоянно, есть ссылка сообщения об ошибке карты, offline-prefetch и массовая загрузка отсутствуют. Требуется интернет. В CSP Tauri добавлен только точный image-origin `https://tile.openstreetmap.org`; script-src/connect-src и native permissions не расширялись. Перед распространением Windows-приложения нужно проверить WebView2/OSM identification и требования провайдера на целевой машине.

Документация: [Leaflet](https://leafletjs.com/reference.html), [правила OSM tiles](https://operations.osmfoundation.org/policies/tiles/). BSD-2-Clause лицензия Leaflet включена в `frontend/public/licenses/leaflet.txt`, попадает в dist. Фотографии не менялись: локальные Pexels, [оригиналы и условия](../frontend/public/images/discovery/ATTRIBUTION.md).

## Референсы

Ранее изученные [travel-vista](https://github.com/Sarthak-dev1/travel-vista), [travel_ui_ux](https://github.com/adrianhajdin/travel_ui_ux) и [travel-itinerary-app](https://github.com/tworoniak/travel-itinerary-app) использованы как ориентир для токенов, карточек, фотографий и функциональной иерархии. На этом этапе акцент перенесён на карту, выбор и инструменты. Код и изображения из репозиториев не копировались. Ограничения доступных исходников и лицензий описаны в [предыдущем исследовании](INTERNATIONAL_REDESIGN.md#изученные-референсы).

## Изменённые файлы этого этапа

Обновлены:

- `frontend/src/app/Layout.tsx` — сохранение состояния Sidebar и общая оболочка.
- `frontend/src/app/navigation.ts` — восемь пунктов в нужном порядке.
- `frontend/src/shared/components/Sidebar.tsx` — переключатель, доступность и подсказки.
- `frontend/src/shared/components/SectionHeading.tsx` — совместимый re-export.
- `frontend/src/shared/styles/tokens.css`, `frontend/src/styles.css` — тема и подключение dashboard CSS.
- `frontend/src/features/home/HomePage.tsx` — dashboard и единое состояние выбора/поиска/фильтров.
- `frontend/src/features/home/components/DestinationCard.tsx` — активное состояние и действие подробностей.
- `frontend/src/features/home/data/destinations.ts` — типы фильтров мировых регионов.
- `frontend/src/locales/kk.json` — казахские тексты, меню, подсказки и состояния карты.
- `frontend/src-tauri/tauri.conf.json` — точечное разрешение картографических изображений.
- `frontend/package.json`, `package-lock.json` — Leaflet и @types/leaflet.
- `README.md` — ссылка на текущий этап.

Добавлены:

- `frontend/src/features/home/components/ExploreMap.tsx`.
- `frontend/src/features/home/components/QuickActions.tsx`.
- `frontend/src/features/home/data/mapPoints.ts`.
- `frontend/src/features/home/dashboard.css`.
- `frontend/src/shared/ui/SectionHeading.tsx`.
- `frontend/public/licenses/leaflet.txt`.
- Этот отчёт, `docs/previews/dashboard-*.png` и `dashboard-integrity.json`.

Python и остальные feature-папки не перерабатывались. SHA-256 сравнение с началом этого этапа: 40 защищённых файлов без изменений. [Проверка целостности](previews/dashboard-integrity.json). Старые изменения в git status принадлежат предыдущим этапам и не были сброшены.

## Проверки

- `npm.cmd --prefix frontend test`: **16 passed**, 5 файлов, включая проверку отсутствия hardcoded TSX-текстов.
- `npm.cmd --prefix frontend run build`: TypeScript и Vite production build успешно.
- `backend/.venv/Scripts/python.exe -m pytest -q`: **71 passed**, 1 существующее предупреждение Starlette/httpx TestClient. Реальные Gemini-запросы не выполнялись.
- `git diff --check`: успешно.
- Edge, 1440/1024/390 px: карта/маркеры, карточки, поиск и фильтры; горизонтального переполнения нет. Девять маркеров, восемь пунктов навигации.
- Панель 72 px, переход в другой раздел и reload сохраняют состояние. Мобильное меню: focus trap, inert, Escape и возврат фокуса проверены.
- Карта: реальные OSM tiles загружаются; ошибка сети и повторная попытка проверены. Enter выбирает маркер с сохранением фокуса; zoom и три quick-action маршрута работают.
- Production bundle с фактической CSP Tauri и HashRouter marker: локальные фотографии, карта и GET /api/places + /api/health (200), диалог/Escape/возврат фокуса, навигация и reload прежних разделов. Ошибок JavaScript нет. В headless Edge предоставлено тестовое local-network-access разрешение; настройки приложения не ослаблялись.

## Просмотр и запуск

Frontend уже доступен на **http://127.0.0.1:5173/**, FastAPI — http://127.0.0.1:8000/api/health.

Для следующего запуска — два терминала из корня проекта:

```powershell
cd backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

```powershell
npm.cmd --prefix frontend run dev
```

[Desktop](previews/dashboard-desktop.png) · [Свёрнутая панель](previews/dashboard-compact.png) · [Tablet](previews/dashboard-1024.png) · [Mobile](previews/dashboard-390.png) · [Мобильное меню](previews/dashboard-mobile-menu.png).

Для native Tauri вместо отдельного Vite: `npm.cmd --prefix frontend run desktop:dev` при установленных Rust MSVC/C++ Build Tools/Windows SDK/WebView2. Настоящая Windows-сборка не подтверждена; браузерная проверка CSP/HashRouter не заменяет native QA. Python sidecar не упаковывался.

Следующий этап: проверенные международные координаты и источники в backend-каталоге, подключение сохранения с Auth/RLS, затем карта и авторизация на настоящем Windows WebView2. Изменения базы и push требуют отдельного разрешения.
