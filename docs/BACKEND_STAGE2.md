# LocalLens Backend Stage 2

Explore и Hidden Gems подключены к UUID API Supabase. Подготовлены 50 проверенных мест из 16 стран, 3 категории и 11 редакционных Hidden Gems. Read-only проверка 23 ноября 2026 года подтвердила все 50 ожидаемых мест, 3 категории и 11 Hidden Gems в рабочем API. После согласования порта 8001 страницы проверены в браузере с настоящим API; Stage 2 завершён. Повторный импорт для просмотра каталога не требуется.

Ветка `feature/backend-stage2-catalog` создана поверх незакоммиченной работы Stage 1. Эта работа сохранена; commit и push не выполнялись.

## Каталог и источники

`backend/data/places.v1.json` содержит название, страну, город или явно обозначенное ближайшее место, краткое авторское описание на казахском, координаты, категорию, Hidden Gem, два URL, дату проверки и признаки публичности/публикации.

Страны: Жапония, Оңтүстік Корея, Италия, Франция, Исландия, Норвегия, Түркия, Индонезия, Таиланд, Қазақстан, Испания, Ұлыбритания, АҚШ, Аустралия, Сингапур, Бразилия.

Источники фактов и координат — страницы сущностей Wikidata и их JSON Special:EntityData с координатным утверждением P625. Для всех 50 объектов обе страницы проверены с HTTP 200. В `places.evidence.v1.json` сохранены ревизии, утверждения координат, страны P17, названия, типы объектов и хеши ответов. Структурированные данные Wikidata доступны под [CC0](https://www.wikidata.org/wiki/Wikidata:Licensing). Описания на казахском написаны для LocalLens и не копируют статьи.

Координаты соответствуют публичным туристическим объектам; это опорные точки, а не гарантированные входы или пешеходные маршруты. Иераполис исключён из набора из-за двух расходящихся координатных утверждений. Вместо него проверен Долмабахче. Частные дома, пользовательские геолокации и закрытые объекты не добавлялись. Hidden Gem — редакционный выбор, а не утверждение о количестве посетителей, бесплатном входе или доступности.

Для 46 объектов скачаны фотографии Wikimedia Commons, связанные с сущностями через P18. Лицензии CC BY, CC BY-SA, CC0 или Public domain, авторы, источники и локальные хеши находятся в `frontend/src/shared/data/catalogPhotos.json` и `frontend/public/images/catalog/ATTRIBUTION.md`. Источник, автор, лицензия и кадрирование указаны в подробностях. Для четырёх объектов остаётся существующий placeholder: у Намсан нет P18, у двух корейских дворцов метаданные KOGL Type 1, у Галата — FAL; эти изображения не использованы. Случайные фотографии других мест не подставляются.

## Импорт

Импортёр — отдельный Python-скрипт `backend/scripts/import_places.py`; реализация находится в `app/modules/explore/importer.py`. Он работает офлайн, не читает .env, не создаёт Supabase-клиент и не имеет режима записи в БД.

Проверяются UUIDv5, обязательные поля, координаты Земли и их точное соответствие свидетельству, страны P17, HTTPS URL сущностей, дата проверки, ссылки на категории, публичность, дубликаты UUID/QID/источников/названий. Ошибки возвращаются структурированным отчётом и ненулевым exit code.

Из корня проекта:

```powershell
backend/.venv/Scripts/python.exe backend/scripts/import_places.py --dry-run
```

Сохранить отчёт:

```powershell
backend/.venv/Scripts/python.exe backend/scripts/import_places.py --dry-run --report backend/data/dry-run-report.json
```

Подготовить SQL для ручного запуска:

```powershell
backend/.venv/Scripts/python.exe backend/scripts/import_places.py --output-sql backend/imports/places.v1.sql --report backend/data/import-report.v1.json
```

Dry-run проверяет локальные данные и сохранённые свидетельства проверки от 22 ноября 2026 года, а не заново скачивает все источники. Генерация SQL также не подключается к БД. При последующем обновлении каталога необходимо заново проверить источники и свидетельства.

UUID места детерминирован по URL Wikidata, UUID категории — по стабильному slug. SQL использует одну транзакцию, advisory lock и ON CONFLICT. Повторный запуск не создаёт дублей и сохраняет created_at. Решения владельца о снятии существующего объекта с публикации или запрете публичности сохраняются. Существующие записи не удаляются.

Если в БД уже есть тот же источник/название с другим UUID либо совпадающий slug категории с другим UUID, SQL прерывает импорт до записи. Такие конфликты нужно согласовать вручную, сохранив ссылки существующих данных; скрипт не объединяет их молча.

## Безопасный запуск в Supabase

1. Убедиться, что Stage 1 уже применён в нужном проекте и сделана резервная копия существующих данных. Новая миграция для Stage 2 не требуется.
2. Выполнить dry-run и просмотреть `places.v1.json`, источники и `backend/imports/places.v1.sql`.
3. Только после разрешения владельца открыть SQL Editor нужного проекта и выполнить **весь `backend/imports/places.v1.sql`** от административной роли. Не запускать `tests/sql` в Supabase и не применять Stage 1 заново.
4. Проверить результат `imported_places = 50`, запросы `/api/places?limit=100`, `/api/categories`, `/api/places?hidden_gem=true` и приложение.
5. При ошибке конфликта выполнить ROLLBACK, если редактор оставил ошибочную транзакцию открытой, и согласовать существующие ID. Не отключать RLS и не удалять рабочие записи ради импорта.

Административный SQL отделён от пользовательских запросов. Приложение продолжает использовать publishable key и JWT по правилам Stage 1; service_role/секретный ключ для каталога во frontend не добавлен. Реальный импорт, миграции и изменение RLS в этой задаче не выполнялись.

## API и frontend

- GET `/api/places`: `q` для имени или страны, `country`, UUID `category_id`, `hidden_gem`, прежние `limit`/`offset`.
- `q` ограничен 100 символами, нормализуется NFKC; разрешены буквы, цифры, пробелы, дефис и апостроф. Символы грамматики PostgREST отклоняются до запроса БД. Поиск использует ILIKE, а не SQL, собранный из пользовательского ввода.
- GET `/api/places/{uuid}` загружает подробности.
- GET `/api/categories` возвращает реальные категории, до 100 за запрос.

`frontend/src/lib/catalog.ts` — общий типизированный API-клиент с проверкой ответов и пагинацией. Он не принимает прежний curated snapshot вместо ответа БД. При ошибке Supabase/API отображается сообщение на казахском и повторная загрузка; при пустой таблице — Empty state. Демонстрационный fallback отсутствует.

Explore и Hidden Gems используют прежние FeaturePage/PointCard/PointDetails/PointMap. Сохранены размеры карточек, цвета, CSS, Sidebar, Home, маршрутизация и исходный MapLibre-компонент. Добавленный селектор страны использует существующий стиль фильтра. Выбор карточки/маркера синхронизирован, карта выполняет прежний flyTo с учётом клавиатуры/reduced motion. Поиск задерживается на 250 мс, устаревшие запросы отменяются. Региональный фильтр применяется к полученным записям по карте стран текущего каталога; страны вне этой карты видны в «Барлығы», для новых стран карту регионов нужно расширять.

Hidden Gems запрашивает `hidden_gem=true`. Подробности получают свежий GET по UUID. Локальное сохранение продолжает использовать существующую библиотеку устройства и не означает облачную синхронизацию.

UUID-каталог отделён от старого AI/Python-каталога: тип CatalogPlaceId, локальные ID `place:<uuid>`, без поля backendId. Старый `/api/catalog/places` и Route Planner не изменены. UUID нельзя передавать в существующий `/route-planner/plan`, который пока понимает строковые UNESCO ID.

## Проверки

| Проверка | Результат |
| --- | --- |
| Источники | 50 сущностей и 50 JSON-источников координат — HTTP 200, подтверждены P625/P17 и ревизии |
| Python unit/API | 137 passed; provenance, dry-run, ошибки, дубликаты, публичность и безопасные фильтры |
| Ruff | Lint и форматирование нового Python прошли |
| Frontend | 37 passed, TypeScript и production build прошли |
| SQL в PostgreSQL PGlite | Импорт 50 мест/3 категорий, повторный запуск без дублей и изменения created_at, сохранение решения о снятии с публикации, откат конфликтов |
| Фильтры SQL | ILIKE на казахском, страна, категория, 11 Hidden Gems; anon читает каталог, но не меняет его |
| Браузер | Проверенные 50 записей через тестовые HTTP fixtures: 50 карточек/маркеров, 46 фото, поиск, фильтры, подробности, credit, Empty/Error/503/retry, отмена старых запросов, обе страницы на 1440/1024/390 |
| Route Planner | Загружает прежние два UNESCO ID; они не смешиваются с UUID |
| Живой API | Проверка 23 ноября: backend 8001 и Vite proxy возвращают 200; 50 мест, 3 категории, 11 Hidden Gems |
| Сохранность дизайна | Контрольные суммы Home, Sidebar, всех исходных CSS и MapLibre-компонентов не изменились |

Браузерные fixtures и SQL в памяти не выдаются за импорт в реальный Supabase. В pytest реальные HTTP-запросы блокируются. Сохранились предупреждения о размере MapLibre chunk в Vite и Starlette/httpx TestClient deprecation; ошибок сборки нет.

Команды проверки:

```powershell
backend/.venv/Scripts/python.exe -m pytest -q backend/tests
backend/.venv/Scripts/python.exe -m ruff check backend/app backend/tests backend/scripts
npm.cmd --prefix frontend test
npm.cmd --prefix frontend run build
npm.cmd --prefix backend/tests/sql ci --ignore-scripts
npm.cmd --prefix backend/tests/sql run test:catalog
```

## Файлы Stage 2

Backend:

- `backend/app/api/data.py`
- `backend/app/models/catalog.py`
- `backend/app/modules/explore/repository.py`
- `backend/app/modules/explore/importer.py`
- `backend/scripts/import_places.py`
- `backend/data/places.v1.json`
- `backend/data/places.evidence.v1.json`
- `backend/data/import-report.v1.json`
- `backend/imports/places.v1.sql`
- `backend/tests/test_catalog_import.py`
- `backend/tests/test_data.py`
- `backend/tests/sql/catalog.cjs`
- `backend/tests/sql/package.json`

Frontend:

- `frontend/src/lib/catalog.ts`
- `frontend/src/lib/catalog.test.ts`
- `frontend/src/shared/features/catalogData.ts`
- `frontend/src/shared/features/usePlacesCatalog.ts`
- `frontend/src/shared/features/DiscoveryBrowser.tsx`
- `frontend/src/shared/features/data.ts`
- `frontend/src/shared/features/FeatureUI.tsx`
- `frontend/src/shared/data/catalogPhotos.json`
- `frontend/src/locales/kk.json` — только новое пространство catalog
- `frontend/public/images/catalog/` — 46 фотографий и ATTRIBUTION.md

Документация: `README.md`, `docs/BACKEND_STAGE2.md`, `docs/previews/catalog-stage2-*.png`. Изменения Stage 1, видимые в git status, не относятся целиком к этому этапу.

## Следующие задачи

Путь Supabase → FastAPI → Explore/Hidden Gems проверен с реальными данными после исправления порта. Импорт уже выполнен вне этой задачи; в ходе проверки данные не менялись. Подобрать фотографии с подтверждёнными подходящими лицензиями для оставшихся четырёх объектов. По мере расширения стран дополнить региональные метаданные. Облачные сохранения, связывание UUID с Python-маршрутизацией и нативная Windows-проверка остаются отдельными этапами. Gemini, WildLens и Top Events не расширялись.

Локальный запуск остаётся прежним: `cd backend`, затем `.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8001`; во втором терминале из корня — `npm.cmd --prefix frontend run dev`. Страницы: `http://127.0.0.1:5173/explore` и `/hidden-gems`.

## Завершение Stage 2 и порт 8001

23 ноября 2026 года согласованы Vite proxy, desktop fallback, CSP/devCSP и default-порт ручного Python desktop launcher: `http://127.0.0.1:8001`. Обновлены runtime.test.ts, .env.example и команды запуска в README, DEPLOYMENT, BACKEND_STAGE1, BACKEND_STAGE2 и REMAINING_FRONTEND_PAGES. Остальные директивы CSP сохранены без расширения прав. Исходные UI-компоненты, стили, Supabase, миграции и данные не менялись.

Через настоящий Vite proxy GET `/api/places?limit=100` вернул HTTP 200 и 50 мест; `hidden_gem=true` — 11. В headless Edge проверены реальные карточки и маркеры, загрузка векторной карты, поиск «Эйфель», фильтры «Жапония»/«Қала», фильтр Hidden Gems «Франция» и подробности места. API-ответы не подменялись.

Повторная проверка использовала настоящий production bundle, HashRouter, origin `http://tauri.localhost` и production CSP из tauri.conf.json. Запросы уходили напрямую на 8001; карточки/маркеры 50 и 11, фильтры и подробности работали. Ошибок JavaScript, CORS и securitypolicyviolation не было. Это браузерная проверка, а не нативный запуск Windows Tauri.

Frontend: 37 тестов, TypeScript и production build прошли. Предупреждение Vite о размере MapLibre chunk остаётся прежним. Скриншоты: `docs/previews/port-8001-vite-*.png`, `docs/previews/port-8001-production-csp-*.png`.

Старые отчёты о предыдущих этапах могут содержать исторические адреса 8000; в активной конфигурации приложения их нет. Ключи и локальные .env не изменялись. Git push/merge не выполнялись.
