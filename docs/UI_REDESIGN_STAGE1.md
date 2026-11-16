# LocalLens: UI/UX, этап 1 — Home и Sidebar

Дата: 2026-11-14. Статус: образец реализован, ожидает подтверждения перед редизайном остальных разделов. Push/commit и изменения базы не выполнялись.

## Анализ и выбранное направление

Предыдущий Home повторял промоблоки, декоративный CSS-пейзаж, карточки направлений и технический статус. Sidebar содержал отдельный рекламный блок и был шире необходимого. Тексты были разбросаны по компонентам на русском/английском.

Выбран Modern Minimal Travel / editorial: светлый фон, один фотографический акцент, крупный заголовок, зелёное основное действие и больше воздуха. Без ложных счётчиков, новых неработающих кнопок или UI-библиотек.

## Что изменено визуально

- Sidebar 216px вместо 252px, две группы навигации, все 8 существующих маршрутов. Промоблок удалён; действующая проверка FastAPI/Supabase и retry перенесены в раскрываемую строку.
- Home: новая типографическая иерархия, локальная фотография Шарынского каньона, две реальные карточки из GET /api/places, ссылки на существующие Explore/Route Planner/AI Guide/WildLens.
- Фото — редакционный визуал, не новая запись каталога и не результат AI-идентификации. [Источник: Necip Duman / Pexels](https://www.pexels.com/photo/stunning-canyon-landscape-at-charyn-kazakhstan-39859358/), [лицензия](https://www.pexels.com/license/). Копия 1600px ~384 kB хранится внутри приложения; автор/лицензия доступны в «Фото туралы». Во время работы фото и шрифты не загружаются с внешних сайтов.
- Адаптивная версия сохраняет фотографию, упрощает колонку и открывает меню отдельной панелью. Фокус удерживается в меню; Escape закрывает его; фон inert; при смене viewport на desktop блокировка снимается. Skip-link не ломает HashRouter.

Токены в frontend/src/shared/styles/tokens.css: фон #FAFAF7, карточки #FFFFFF, primary #087F5B, текст #172B25, secondary #66756D, accent #F59E42. Системный шрифт Segoe UI Variable / Segoe UI обеспечивает казахские символы и работу без внешних fonts.

## Что локализовано, но ещё НЕ переработано визуально

Все остальные разделы сохраняют прежнюю компоновку и существующие формы. Переведены их подписи, placeholder-тексты, consent, auth, статусы, 404, ошибки и формат расстояния. Часть общих базовых стилей и оболочка едины; полный новый дизайн этих экранов начнётся только после подтверждения пользователя.

Единый словарь: frontend/src/locales/kk.json. Типизированный доступ, интерполяция, Intl kk-KZ, aliases имён двух каталогизированных мест, локальные сообщения ошибок и browser validation — frontend/src/shared/i18n. HTML lang/title/description генерируются Vite из этого же словаря. LocalLens/WildLens не переведены.

Общие компоненты перенесены в frontend/src/shared/components, старые frontend/src/components пути оставлены как compatibility exports. Папки home/explore/hidden-gems/culture/route-planner/ai-guide/saved/wildlens сохранены. Токены/base/layout/предыдущие section styles разделены по файлам; старые декорации Home удалены как неиспользуемые стили.

## Python, API и Tauri

Бизнес-логика, расчёты, auth, Gemini adapter, квоты и база не менялись. Единственное production-изменение Python — язык системной инструкции Gemini: Kazakh (kk-KZ) вместо Russian; mock SDK test проверяет именно отправленную инструкцию. Генеративный контент не является статической локализацией, его язык задаётся prompt. Настоящий Gemini в ходе этой работы не вызывался.

FastAPI endpoints, body formats, JWT/consent headers, Vite proxy и Tauri config/capabilities сохранены. Статические русскоязычные API notices не выводятся как интерфейсные подписи: frontend использует централизованные kk-строки и insufficient_evidence. Динамические имена известных мест отображаются по ID на казахском, координаты/ID/источники не изменены.

## Проверки

| Проверка | Результат |
| --- | --- |
| Frontend Vitest | 13 passed |
| TypeScript + Vite production build | Успешно, без ошибок TypeScript |
| Backend pytest | 71 passed, Gemini mocks only |
| Backend Ruff | All checks passed |
| Centralized copy audit | TS AST: нет hardcoded visible strings/labels/placeholders в TSX |
| Live FastAPI | Home получает реальные 2 места, health работает |
| UI routes | Все 8 маршрутов и 404 открываются с kk-текстами |
| Error/retry | Сбой каталога и health → локализованная ошибка → успешный retry |
| Viewports | 1440×1100, 1024×900, 390×844; overflow отсутствует |
| Keyboard | Menu Tab/Shift+Tab/Escape, body lock и закрытие по переходу — успешно |
| Production bundle | Настоящий local static server, включённая CSP, simulated Tauri marker/HashRouter; direct API без proxy, локальное фото, reload и skip-link — успешно |
| JavaScript page errors | 0 в browser smoke |

Native Tauri executable не собирался: в среде по-прежнему нет Rust/MSVC/Windows SDK. Production-браузерная проверка не заменяет native smoke. Сохраняется прежнее StarletteDeprecationWarning тестового httpx transport. Системный диалог выбора файла зависит от языка Windows; все надписи самого web UI локализованы.

В QA были заблокированы попытки вставки внешнего скрипта установленным антивирусом; защита ОС не отключалась. AI/платные запросы не выполнялись, личные данные не использовались.

## Превью для согласования

- [Home: desktop](previews/home-kk-desktop.png)
- [Home: tablet](previews/home-kk-tablet.png)
- [Home: mobile](previews/home-kk-mobile.png)
- [Sidebar: mobile](previews/sidebar-kk-mobile.png)

## Запуск

Frontend: npm.cmd --prefix frontend run dev → http://127.0.0.1:5173.
Backend из backend: .\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000.
Tauri после установки toolchain: npm.cmd --prefix frontend run desktop:dev (вместо отдельного Vite, backend пока вручную).

Следующее действие — согласовать этот Home/Sidebar. Компоновку остальных разделов до подтверждения не перерабатывать.
