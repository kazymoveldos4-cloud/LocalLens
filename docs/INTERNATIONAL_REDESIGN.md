# LocalLens: международный Home и Sidebar

Ветка: `redesign/international-discovery-2026-11-15`. Этап завершён локально, без commit/push и без изменения базы. Существующие незакоммиченные изменения сохранены.

## Дизайн

Светлая редакционная композиция: панорамный Киото, компактный поиск, четыре направления на первом экране, три необычных места, рекомендации по интересам и вход в AI-инструменты. В подборке девять стран: Япония, Италия, Швейцария, Исландия, Южная Корея, Турция, Таиланд, Индонезия и Норвегия. Остальные разделы не перерабатывались; общий sidebar, его подписи и оболочка едины для всех страниц.

Токены: фон #FAFAF7, белые поверхности, зелёный #087F5B, текст #172B25, вторичный #66756D, акцент #F59E42. Системный шрифт Segoe UI Variable поддерживает казахский алфавит без загрузки шрифтов из сети. Единые кнопки, отступы, заголовки секций, карточки и диалог. Tailwind 4 подключён официальным Vite plugin; Preflight отключён, чтобы не сбросить стили существующих разделов. Ненавязчивые hover-переходы учитывают reduced-motion.

Статические пользовательские тексты, alt, aria-label и описания направлений находятся в `frontend/src/locales/kk.json`, раздел `discovery`. LocalLens и WildLens сохранены.

## Изученные референсы

- [travel-vista](https://github.com/Sarthak-dev1/travel-vista): изучены дерево main, README, package.json, Tailwind-конфигурация. Семантические токены, модульность и компактная навигация послужили ориентиром. В доступном main нет исходной папки src, поэтому реализации карточек из этого репозитория не оценивались.
- [travel_ui_ux](https://github.com/adrianhajdin/travel_ui_ux): изучены Hero, Camp, Guide, Navbar, стили и структура. Адаптированы принципы крупных фотографий, свободного пространства и выразительных заголовков. Декоративные элементы, вымышленные отзывы и статистика не переносились.
- [travel-itinerary-app](https://github.com/tworoniak/travel-itinerary-app): изучены README, feature-структура, ItineraryCard, DayColumn и sticky bar. Полезны ясные действия карточек и компактная иерархия метаданных. Планировщик LocalLens не переписывался.

В просмотренных деревьях явный файл лицензии не найден. Это не трактуется как разрешение на копирование: исходники, логотипы и изображения из референсов не переносились. Новый UI написан в текущем проекте. Фотографии отдельно получены с Pexels по [Pexels License](https://www.pexels.com/license/); [полный список оригиналов](../frontend/public/images/discovery/ATTRIBUTION.md). Каждая карточка открывает диалог со ссылкой на оригинал фотографии и лицензию. Фотографии локальные, CSP Tauri не расширялся.

## Файлы этого этапа

Обновлены:

- `frontend/src/features/home/HomePage.tsx`, `home.css` — новая композиция и работающий поиск.
- `frontend/src/shared/components/Sidebar.tsx` — фирменный знак; оформление навигации обновлено в общих стилях.
- `frontend/src/shared/styles/layout.css`, `tokens.css` — компактная навигация и система размеров.
- `frontend/src/locales/kk.json` — международные тексты, подписи меню и метаданные.
- `frontend/src/styles.css`, `frontend/vite.config.ts` — подключение Tailwind без глобального reset.
- `frontend/package.json`, `package-lock.json` — Tailwind и официальный Vite plugin, без новой библиотеки UI.
- `README.md` — ссылка на актуальный отчёт.

Добавлены:

- `frontend/src/features/home/components/{BackendCatalog,DestinationCard,DestinationDialog,Recommendations}.tsx`.
- `frontend/src/features/home/data/destinations.ts`, `destinations.test.ts`.
- `frontend/src/shared/components/SectionHeading.tsx`, `frontend/src/shared/styles/utilities.css`.
- `frontend/public/images/discovery/`: девять JPG и ATTRIBUTION.md.
- Этот отчёт и `docs/previews/international-*`: скриншоты и JSON проверки сохранности кода.

В git status также присутствуют изменения предыдущего этапа, в том числе в backend. Их нельзя приписывать этому редизайну. Сравнение SHA-256 с состоянием перед работой подтвердило: все 40 защищённых файлов Python backend/tests и остальных frontend-разделов сохранены побайтно. [Результат](previews/international-integrity.json).

## Проверки

- `npm.cmd --prefix frontend test`: 16 тестов, 5 файлов, успешно. Включены тесты поиска, региона, рекомендаций и наличия локальных фото/локализации; проверка отсутствия hardcoded UI-текстов проходит.
- `npm.cmd --prefix frontend run build`: TypeScript и production Vite build успешно.
- `backend/.venv/Scripts/python.exe -m pytest -q`: 71 тест успешно, без платных Gemini-запросов. Существующее предупреждение Starlette/httpx о deprecated TestClient-зависимости осталось.
- Headless Edge: 1440, 1024 и 390 px; изображения загружаются, горизонтального переполнения нет; работают поиск, региональные фильтры, рекомендации и мобильное меню.
- Production bundle: применена фактическая CSP Tauri, включён HashRouter через тестовый marker. Проверены открытие/закрытие диалога и возврат фокуса, девять фото, навигация/перезагрузка Explore, Hidden Gems, Culture и Saved. Ошибок JavaScript нет.
- Настоящие GET /api/health и /api/places возвращают 200; production UI обращается непосредственно к FastAPI, dev использует прежний Vite proxy. Для headless Edge выдано локальное browser-разрешение local-network-access; настройки CORS/CSP приложения не ослаблялись.

## Как посмотреть

Из корня проекта, в двух терминалах:

```powershell
cd backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

```powershell
npm.cmd --prefix frontend run dev
```

Открыть http://127.0.0.1:5173. Нажать карточку для подробностей; поиск фильтрует текущую редакционную подборку по казахскому названию страны/города. «Барлық бағытты көру» раскрывает все девять направлений. Блок «Қолданыстағы каталогты ашу» показывает настоящий каталог backend.

[Desktop](previews/international-desktop.png) · [Tablet](previews/international-1024.png) · [Mobile](previews/international-390.png) · [Карточка](previews/international-dialog.png) · [Мобильное меню](previews/international-menu.png).

Для Tauri вместо отдельного Vite: `npm.cmd --prefix frontend run desktop:dev`. Нужны Rust MSVC, C++ Build Tools/Windows SDK и WebView2. Нативная Windows-сборка в этой среде не подтверждена: проверен браузерный production bundle с CSP и desktop routing. Python sidecar пока не упакован.

## Ограничения и продолжение

Международные карточки — редакционная подборка со ссылками на официальные туристические источники, не новая backend-база и не результаты Gemini. Рекомендации фильтруются локально по интересам; нет вымышленных рейтингов, цен, координат, бронирований или обещаний AI-персонализации. Фотографии иллюстративные; текущую доступность объектов нужно сверять с источником. Поиск не является поиском по всему миру. Существующий маршрутный API использует прежний проверенный каталог, международные ID в него не отправляются.

Остальные семь разделов ждут следующего согласованного этапа. Разработчик frontend: после одобрения применить систему к Explore и карточкам карты. Разработчик backend: отдельно подготовить международный проверяемый каталог, источники и контракт поиска/сохранения; изменения базы только после подтверждения. Затем совместно проверить Supabase Auth и native Tauri/sidecar на настроенной Windows toolchain. На этом этапе backend, Auth, секреты, RLS и база не менялись.
