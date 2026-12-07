# Оставшиеся frontend-страницы LocalLens

Ветка: `feature/remaining-frontend-pages`. Работа выполнена поверх существующего проекта, без commit/push. Незакоммиченные изменения, имевшиеся до начала задачи, сохранены.

## Результат

| Раздел | Было → стало |
| --- | --- |
| Explore / Hidden Gems | Стартовые страницы → каталог, поиск, фильтры, выбор карточки/маркера, MapLibre, подробности и сохранение |
| Culture | Стартовая страница → четыре международных направления, пять культурных категорий, фотографии и официальные источники |
| Events | Превью → фильтры, карточки, отдельный экран подробностей с URL, официальные ссылки и сохранение |
| Route Planner | Форма API → план по дням, добавление/перестановка/удаление точек, карта, локальные черновики и существующий Python API |
| Saved | Заглушка → места, демонстрационные события, маршруты, фильтры, открытие черновиков, пустое состояние |
| AI Guide | Форма → чат с историей в памяти открытой страницы, подсказками, загрузкой, ошибками и повтором; рекомендации сохранены |
| WildLens | Форма → drag & drop, проверка размера и сигнатуры, предпросмотр, реальный анализ API и карта результатов |

Использованы существующие токены Home, фотографии с имеющейся атрибуцией, Lucide и установленный MapLibre. Новые зависимости не добавлялись. Применены рекомендации навыков emil-design-eng и animation-performance: короткие transform-анимации, отдельные состояния клавиатуры и reduced motion.

Home, его основная карта, Sidebar, Layout, маршрутизация, исходные стили/токены, Tauri config, Python backend и тесты backend не изменены в рамках этой задачи. Проверены SHA-256 для 65 защищённых файлов. Старые пространства имён локализации сохранены; новый текст находится в `featurePages`.

## Файлы этой задачи

Обновлены:

- `frontend/src/features/explore/ExplorePage.tsx`
- `frontend/src/features/hidden-gems/HiddenGemsPage.tsx`
- `frontend/src/features/culture/CulturePage.tsx`
- `frontend/src/features/events/EventsPage.tsx`
- `frontend/src/features/route-planner/RoutePlannerPage.tsx`
- `frontend/src/features/saved/SavedPage.tsx`
- `frontend/src/features/ai-guide/AiGuidePage.tsx`
- `frontend/src/features/wildlens/WildLensPage.tsx`
- `frontend/src/locales/kk.json`
- `README.md`

Добавлены:

- `frontend/src/features/events/EventCard.tsx`
- `frontend/src/features/events/EventDetails.tsx`
- `frontend/src/features/ai-guide/RecommendationsForm.tsx`
- `frontend/src/features/wildlens/imageValidation.ts`
- `frontend/src/features/wildlens/imageValidation.test.ts`
- `frontend/src/shared/features/data.ts`
- `frontend/src/shared/features/DiscoveryBrowser.tsx`
- `frontend/src/shared/features/FeatureUI.tsx`
- `frontend/src/shared/features/FeatureMap.tsx`
- `frontend/src/shared/features/PointMap.tsx`
- `frontend/src/shared/features/features.css`
- `frontend/src/shared/features/library.ts`
- `frontend/src/shared/features/library.test.ts`
- `frontend/src/shared/features/useService.ts`
- `frontend/src/shared/features/ServicePanel.tsx`
- `docs/REMAINING_FRONTEND_PAGES.md`
- `docs/previews/remaining-*.png` — визуальная проверка, включая снимки с явными mock-ответами.

`EventsPreview.tsx` был только автоматически отформатирован; его поведение и содержимое не менялись. В `git status` также видны многочисленные изменения предыдущих этапов: они не относятся целиком к этой задаче.

## Запуск

Из корня, терминал 1:

```powershell
cd backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8001
```

Терминал 2:

```powershell
npm.cmd --prefix frontend run dev
```

Открыть `http://127.0.0.1:5173/explore`, затем переходить через существующий Sidebar. Остальные пути: `/hidden-gems`, `/culture`, `/events`, `/route-planner`, `/saved`, `/ai-guide`, `/wildlens`. Для Tauri при установленном toolchain: `npm.cmd --prefix frontend run desktop:dev`, backend работает отдельно. Нативная Windows-сборка в этой задаче не проверялась.

## Проверки

- TypeScript (`tsc -b`) и production-сборка Vite.
- Frontend: 22 теста, 7 файлов. Добавлены проверки отказа хранилища, сохранности повреждённых данных, URL/координат, многодневных маршрутов и сигнатур изображений.
- Backend: 71 тест без изменения Python. Одно существующее предупреждение Starlette/httpx.
- Headless Edge: все восемь страниц, ширины 1440/1024/390, отсутствие горизонтального переполнения и JS-ошибок; поиск, фильтры, подробности, локальное сохранение, перезагрузка, перестановка и повторное открытие маршрута.
- Отдельные mock-сценарии: JWT/согласие, ответ чата, 429/Retry-After, история/очистка, Python payload/применение порядка, WildLens upload/отрицательный ответ/защита чувствительных геолокаций. Настоящие лимиты Gemini не расходовались.
- Реальная production-сборка с текущим Tauri CSP: first-party MapLibre worker, OpenFreeMap, HashRouter, восемь маршрутов с перезагрузкой, сохранение, blob preview; реальные GET status/catalog FastAPI. Это браузерная проверка, а не нативный запуск Tauri.
- Утверждённый Home проверяется отдельным регрессионным сценарием: карта, фильтры, вкладки/клавиатура, детали, fullscreen, адаптивность и возврат из других страниц.

Vite предупреждает о размере общего SDK MapLibre (~1,08 МБ до gzip, ~296 КБ gzip). Он загружается отдельным lazy chunk; предупреждение не подавлялось.

## Честные ограничения

Сохранения находятся только в localStorage этого устройства, без синхронизации аккаунта. Ошибка записи не выдаётся за успех. Повреждённая библиотека не перезаписывается. Не сохраняются фотографии, JWT или история AI-переписки. Существующие отключённые кнопки сохранения на Home не менялись по требованию сохранить Home.

События — явно отмеченные демонстрационные карточки реальных организаторов. Текущих дат, цен и доступности билетов нет. Фотографии подписаны как иллюстрации, а не фотографии самого события. При фильтрации по дате события без подтверждённой даты исключаются.

Explore использует девять уже существовавших редакционных направлений с источниками. Координаты относятся к городам/регионам, а не обязательно к объекту на фотографии. Карта зависит от сети/OpenFreeMap; при отказе остаются карточки и повторная загрузка. Географические подписи самой базовой карты поступают от провайдера и могут быть на местном языке.

В Python-каталоге пока два публичных объекта UNESCO в Казахстане. Международные точки можно планировать вручную; расчёт Python доступен только для точек его каталога. Пунктир и расстояние не означают автомобильный маршрут или время в пути. AI требует существующей Supabase-сессии, согласия и настроенного Gemini; без них успешный ответ не имитируется. Ключи и .env не менялись.

## Следующие задачи backend (не выполнены здесь)

1. API синхронизации сохранённых мест, событий и маршрутов с проверкой владельца, JWT и действующим RLS; миграции только после подтверждения.
2. Международный проверенный каталог мест и интеграция поиска/геокодинга с источниками; согласование его ID с Route Planner и WildLens.
3. Источник событий с подтверждёнными датами, часовыми поясами, официальными ссылками и правами на фотографии.
4. Дорожный routing provider, если нужны реальные пути, расстояния и время в дороге.
5. Проверка Gemini с реальным ключом и Supabase-аккаунтом в разрешённом окружении; mock-проверки не доказывают доступность внешнего провайдера.
6. Отдельный нативный Windows smoke test и дальнейшая упаковка Python sidecar.
