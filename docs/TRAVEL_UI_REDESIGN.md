# LocalLens — Hybrid Travel Experience

Рабочая ветка: `feature/travel-ui-redesign`. Проект сохранён, предыдущие незакоммиченные изменения не сбрасывались. Commit/push, изменения Python backend, Supabase, базы и секретов не выполнялись.

## Что изменилось

- Белая тема #FFFFFF, текст #111827/#475569, основной акцент #008F68, hover #007A58, дополнительный #FF8A00 и границы #E5E7EB.
- Home: компактный header с LocalLens и поиском, короткий welcome, фильтры, фотографии направлений, небольшая карта с выбранным местом, необычные места, подготовленный блок событий и компактные ссылки инструментов.
- Убраны длинный welcome-подзаголовок, счётчик результатов и необязательные пояснения. Прежние рекомендации по интересам и живой каталог FastAPI сохранены в раскрываемых блоках.
- Sidebar: 72/232 px, белая поверхность, насыщенный активный пункт, подсказки, девять маршрутов, сохранение пользовательского состояния. Для нового пользователя по умолчанию компактный. Ранее сохранённый выбор сохраняется.
- Карточки: крупная фотография, город и страна; подробности открываются в диалоге с источниками. Нового хранилища избранного нет: сердечко отключено и имеет доступную подсказку «Әзірленуде». Функциональность сохранения не имитируется.
- «Әлемді зерттеу»: отдельный экран с поиском, фильтрами, списком направлений и большой картой. Выбор маркера выделяет карточку и прокручивает список к ней.
- «Іс-шаралар»: новый подготовленный UI-раздел и пункт навигации. Четыре категории работают как переключатели пустого состояния. Нет вымышленных событий, дат, цен или обещаний подключённого сервиса.

Все новые пользовательские строки находятся в `frontend/src/locales/kk.json`. Системные Segoe UI Variable/Segoe UI и fallback-шрифты поддерживают казахский алфавит; локализация и alt/aria-label проходят имеющийся тест.

## Карта

Leaflet сохранён. Новый основной слой — **OpenTopoMap**: дороги, населённые пункты, рельеф и водоёмы. Карта стартует в масштабе выбранного города/региона, а не с общего вида континентов. Есть резервная уличная карта OpenStreetMap, photo-маркеры, плавное перемещение (без анимации при reduced-motion), zoom, общий обзор, обработка ошибок и полноэкранный диалог внутри приложения. Полноэкранный режим блокирует фон, поддерживает Escape и возвращает фокус; изменение размера обрабатывает ResizeObserver.

OpenTopoMap доступен без API-ключа. [Официальные условия](https://opentopomap.org/about) разрешают использование с атрибуцией CC-BY-SA; в карте видны OpenStreetMap, SRTM, OpenTopoMap и ссылка на лицензию. [Условия резервных OSM-тайлов](https://operations.osmfoundation.org/policies/tiles/). Нет предзагрузки для offline или массового скачивания. Нужен интернет; доступность внешних tile-серверов не гарантируется. Платный API не подключался.

Приблизительные демонстрационные точки заменены snapshot-координатами **Wikidata P625** для всех девяти направлений. Названия сущностей проверены при получении. Источник, редакция и дата проверки сохранены; на карточке карты есть раскрываемая ссылка на источник. Это координаты города или региона, не геоточка конкретной фотографии или входа в достопримечательность. [Все координаты и источники](COORDINATE_SOURCES.md).

Снимок данных хранится локально, runtime-запросы к Wikidata не нужны. Международные ID/координаты не передаются в прежний Route Planner и не записываются в базу. Маршрутный API продолжает работать с собственным проверенным каталогом.

CSP Tauri расширена только точным image-origin `https://a.tile.opentopomap.org`; прежний OSM image-origin сохранён. Новые script/connect permissions и native permissions не добавлялись. Тяжёлые библиотеки не устанавливались. Leaflet и его [BSD-лицензия](../frontend/public/licenses/leaflet.txt) уже были подключены.

Фотографии прежние, локальные, по лицензии Pexels. [Список оригиналов и условий](../frontend/public/images/discovery/ATTRIBUTION.md). Названия городов соответствуют имеющимся фотографиям; Венеция не переименовывалась в Рим, Каппадокия — в Стамбул.

## Изменённые файлы этого этапа

Обновлены:

- `frontend/src/app/{Layout,App,navigation}.tsx/ts` — default compact, events route и навигация.
- `frontend/src/shared/styles/tokens.css`, `frontend/src/styles.css` — белая тема и подключение новых стилей.
- `frontend/src/features/home/HomePage.tsx` — новая структура Home.
- `frontend/src/features/home/components/{DestinationCard,DestinationDialog,ExploreMap}.tsx` — совместимые re-export общих компонентов.
- `frontend/src/features/home/components/{QuickActions,Recommendations}.tsx` — компактные действия и удаление лишнего текста.
- `frontend/src/features/home/data/destinations.ts` — совместимый re-export общей коллекции.
- `frontend/src/features/home/data/mapPoints.ts` — совместимый экспорт координат из проверенного snapshot вместо прежних приблизительных значений.
- `frontend/src/features/explore/ExplorePage.tsx` — полноценное исследование карты.
- `frontend/src/locales/kk.json` — новые казахские строки.
- `frontend/src-tauri/tauri.conf.json` — разрешение точного tile-image origin.
- `README.md` — ссылка на актуальную документацию.

Добавлены:

- `frontend/src/shared/maps/DestinationMap.tsx` — общий Leaflet-компонент, слои, маркеры и fullscreen.
- `frontend/src/shared/ui/{DestinationCard,DestinationDialog,DestinationSearch,RegionFilters}.tsx`.
- `frontend/src/shared/data/destinations.ts`, `coordinates.json`.
- `frontend/src/shared/styles/travel.css`.
- `frontend/src/features/events/{EventsPage,EventsPreview}.tsx`.
- Этот отчёт, `docs/COORDINATE_SOURCES.md`, `docs/previews/travel-*.png` и `travel-integrity.json`.

Git status содержит и более ранние изменения — в том числе backend. Проверка SHA-256 с началом именно этого этапа: все 39 защищённых файлов Python/tests и остальных frontend-разделов сохранены. [Результат](previews/travel-integrity.json). Explore и Home изменены в рамках нового задания; остальные существующие feature-страницы сохранены.

## Проверки

- `npm.cmd --prefix frontend run build` — TypeScript и production build успешно.
- `npm.cmd --prefix frontend test` — **16 passed**, 5 файлов; централизованные TSX-тексты проверены.
- `backend/.venv/Scripts/python.exe -m pytest -q` — **71 passed**, 1 прежнее предупреждение Starlette/httpx TestClient. Gemini API не вызывался.
- `git diff --check` — успешно.
- Edge: 1440/1024/390 px, белый фон, 9 пунктов меню, 6 начальных/9 всех карточек, поиск, фильтры, disabled-избранное с подсказкой, события, мобильное меню и Sidebar 72/232 px.
- Карта: реальные OpenTopoMap tiles, связь маркера/карточки, Enter с сохранением фокуса, полный экран на Home и Explore, Escape, блокировка прокрутки фона, мобильный fullscreen. Ошибка OpenTopoMap, ручное переключение на OSM и возвращение основного слоя проверены.
- Production bundle под фактической CSP Tauri: OpenTopoMap загружается, HashRouter marker, навигация/reload Explore/Events/Saved/Culture работают, JS-ошибок нет. Проверка выполнена в headless Edge с тестовым local-network-access разрешением; это не ослабляет CORS приложения.
- Реальные GET /api/health и /api/places работают. Production UI обращается напрямую к FastAPI; dev сохраняет Vite proxy. Из каталога получены два прежних объекта. Три quick-action ссылки открывают Route Planner, AI Guide и WildLens.

Нативная Windows-сборка в этом этапе не запускалась. Проверка браузерного bundle с CSP/HashRouter не заменяет native WebView2 QA и упаковку Python sidecar.

## Как посмотреть

**http://127.0.0.1:5173/** — работающий локальный frontend.

[Home desktop](previews/travel-home-desktop.png) · [Home mobile](previews/travel-home-390.png) · [Explore](previews/travel-explore-desktop.png) · [Полный экран](previews/travel-map-fullscreen.png) · [Мобильный полный экран](previews/travel-fullscreen-mobile.png).

При следующем запуске — два терминала из корня проекта:

```powershell
cd backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

```powershell
npm.cmd --prefix frontend run dev
```

Для Tauri вместо отдельного Vite: `npm.cmd --prefix frontend run desktop:dev` при настроенных Rust MSVC/C++ Build Tools/Windows SDK/WebView2. API остаётся локальным.

Следующие отдельные задачи: реальное приватное сохранение с Supabase Auth/RLS, проверяемый поставщик событий, международный backend-каталог и native Windows/sidecar QA. Они не подменены демонстрационными ответами.
