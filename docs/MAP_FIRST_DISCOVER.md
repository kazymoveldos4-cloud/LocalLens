# LocalLens — Premium Map-First Discover

Дата этапа: 2026-11-16. Ветка: `feature/map-first-discover`. Рабочее дерево предыдущих этапов сохранено. Push/commit, изменения базы, секретов и Python backend не выполнялись.

## Компоновка и прототипы

Основным визуальным ориентиром был приложенный скриншот: узкая навигация, небольшая верхняя панель, карта слева и фотографии справа. Использованы собственный знак LocalLens, Lucide и прежние лицензированные фотографии; чужие логотипы, фотографии, аватары и рейтинги не переносились.

Через навык prototype подготовлены два изолированных интерактивных варианта с picker, переключением кнопками/клавишами и URL-параметром. Они использовали настоящий MapLibre, текущий каталог и рабочий выбор направлений.

| Вариант | Ось | Преимущество | Компромисс |
| --- | --- | --- | --- |
| [Карта үстіндегі AI](previews/map-first-prototype-1.png) | Панель поверх нижнего края карты | Ближе к референсу, больше высота карты | Часть карты занята AI-панелью |
| [Карта астындағы AI](previews/map-first-prototype-2.png) | Отдельная строка AI под картой | Карта без перекрытия | Меньше картографическая область |

Выбран и интегрирован первый вариант согласно заданию выбрать наиболее близкий к референсу. Временный стенд удалён после переноса, скриншоты сохранены. Финальный стиль воды/парков дополнительно уточнён.

Desktop: sidebar 72 px, Header с поиском и фильтрами, компактный синий блок с настоящей ссылкой в Route Planner, основная область примерно 55/45. Карта и правая панель помещаются в один viewport; рекомендации прокручиваются внутри своей панели. На узком экране области располагаются друг под другом.

Sidebar можно раскрыть: на Home раскрытая панель накладывается поверх интерфейса, не меняя ширину карты на каждом кадре. Существующие девять маршрутов, сохранение состояния и мобильный focus trap сохранены. Профиль пользователя не имитируется.

## Design Skills

Установлены из [emilkowalski/skills](https://github.com/emilkowalski/skills), revision `64eb3deb9a5fbfa041faf783e0bc3fd635872e9c`:

- `emil-design-eng`
- `prototype`
- `improve-animations`
- `animation-performance`

Путь: `C:/Users/User/.codex/skills/`. Навыки доступны автоматически со следующего хода; в этом этапе инструкции прочитаны и применены напрямую.

| Before | After | Why |
| --- | --- | --- |
| Анимация width/margin рядом с картой | Постоянный отступ 72 px и overlay sidebar на Home | Нет повторного layout картографического viewport |
| flyTo без различения клавиатуры и мыши | jumpTo для клавиатуры/reduced-motion; прерываемый flyTo для мыши | Частые клавиатурные действия остаются мгновенными |
| Разрозненные hover-переходы | Общая кривая cubic-bezier(0.23,1,0.32,1), feedback 160 ms, фото 200 ms | Единые, короткие и предсказуемые реакции |
| Hover без учёта touch | Движение фото только при hover:hover/pointer:fine | Нет ложного hover после касания |
| Масштабирование внешнего маркера могло конфликтовать с движком | Анимируется только внутренняя точка | Внешним transform управляет MapLibre |

[Выполненные планы и quick audit](../plans/README.md). Новая библиотека анимаций не добавлялась. Нет React state updates на каждый кадр камеры; один основной map instance, корректный remove/disconnect при размонтировании, два worker-потока, pixelRatio не выше 1.5. Эти меры проверены по коду и в браузере. FPS на реальном среднем ноутбуке/native WebView2 не измерен.

## Векторная карта

Для Home/Discover используется **MapLibre GL JS 6.18.0 + OpenFreeMap Liberty**. Вода и парки настроены под светлую композицию. Дороги, здания, подписи и береговые линии появляются по масштабу. Есть zoom, общий обзор, полноэкранный диалог, выбор маркеров и всплывающая карточка с фото/деталями. Переключение карточек и карты связано общим состоянием. Клавиатурный выбор и reduced-motion не запускают перелёт.

Источник [OpenFreeMap](https://openfreemap.org/) допускает коммерческое использование, не требует ключа/регистрации и заявляет отсутствие лимитов просмотров/запросов публичной карты. SLA не предоставляется. Атрибуция OpenFreeMap/OpenMapTiles/OpenStreetMap постоянно видна. Массовая/offline-загрузка не реализована. [Официальная интеграция с Vite](https://openfreemap.org/quick_start/), [MapLibre ESM и CSP](https://maplibre.org/maplibre-gl-js/docs/).

Девять координат взяты из прежнего проверенного snapshot Wikidata; [источники](COORDINATE_SOURCES.md). Это координаты городов/регионов, не точек съёмки. Источник доступен в раскрываемом блоке карты. Старый Leaflet-компонент для остальных разделов сохранён.

MapLibre загружается лениво; worker собирается Vite и обслуживается самим приложением. CSP разрешает только точный provider-origin `https://tiles.openfreemap.org` для запросов и изображений, `worker-src 'self'`, blob-изображения. Новые native permissions, unsafe-eval и wildcard origins не добавлялись. [BSD-3-Clause лицензия SDK](../frontend/public/licenses/maplibre-gl.txt) включена в public/dist. [Фотографии и права](../frontend/public/images/discovery/ATTRIBUTION.md) сохранены.

## Рекомендации и AI

Правая панель: горизонтальная фотолента с работающими стрелками, вкладки «Орындар», «Суреттер», «Іс-шаралар», асимметричная сетка. Поиск, регион и интерес фильтруют имеющийся редакционный каталог. Нет вымышленных оценок, цен, отзывов или заявлений о текущих API-рекомендациях. Избранное отмечено как разрабатываемое; хранилище не имитируется. Вкладка событий использует существующее подготовленное состояние без выдуманных дат.

CompactAIGuide расположен у нижнего края карты, поддерживает сворачивание с сохранением черновика и показывает настоящий `GET /api/ai/status`. `configured` означает настройки провайдера, не доказанную live-связь с Google. При отсутствии настроек, сессии или backend отображается соответствующий казахский статус и доступен повтор проверки/переход в существующий AI Guide.

Отправка использует прежний `aiRequest('ai-guide/ask', ...)`: Supabase session JWT, явное согласие перед передачей Google, вопрос 3–2000 символов, обработка ошибок/тайм-аутов/429 существующего клиента. Ключ остаётся в backend/.env. Вопрос не сохраняется в localStorage. Ответы показываются текстом, без выполнения HTML. Режим insufficient_evidence переведён через локализацию.

**Живой Gemini-вызов не выполнялся:** текущий статус сообщает, что провайдер не настроен. Полный сценарий отправки проверен с mock-сессией и mock-ответами, без расходования квоты. Для подключения используйте прежние [инструкции Gemini](GEMINI.md), Supabase Auth и backend/.env; frontend/Tauri не получают GEMINI_API_KEY.

Прежние инструменты и live-каталог FastAPI доступны в меню дополнительных инструментов, остальные функциональные страницы сохранены.

## Файлы этого этапа

Обновлены:

- `frontend/src/features/home/HomePage.tsx` — выбранная композиция, состояние поиска/выбора и Header portal.
- `frontend/src/app/Layout.tsx` — слот поиска и Home-оболочка.
- `frontend/src/shared/styles/tokens.css`, `frontend/src/styles.css` — синий акцент и motion tokens/подключение стилей.
- `frontend/src/locales/kk.json` — централизованный раздел mapFirst, все новые тексты kk-KZ.
- `frontend/src-tauri/tauri.conf.json` — точечная CSP для vector provider/worker.
- `frontend/package.json`, `package-lock.json` — MapLibre.
- `README.md` — актуальный отчёт.

Добавлены:

- `frontend/src/features/home/map-first.css`.
- `frontend/src/features/home/components/discover/DiscoverMap.tsx`.
- `.../CompactAIGuide.tsx`, `DiscoverHeader.tsx`, `DiscoverCard.tsx`, `RecommendationsPanel.tsx`, `FullScreenDiscoverMap.tsx`.
- `frontend/public/licenses/maplibre-gl.txt`.
- `plans/README.md`, три выполненных motion-плана.
- Этот отчёт и `docs/previews/map-first-*`: прототипы, итоговые экраны и integrity JSON.

SHA-256 сравнение с началом этапа: **42 защищённых файла** Python/tests и остальных frontend-разделов не изменены. [Результат](previews/map-first-integrity.json). Существующие изменения backend в git status принадлежат предыдущим этапам.

## Проверки и ограничения

- TypeScript + `npm.cmd --prefix frontend run build`: успешно.
- `npm.cmd --prefix frontend test`: **16 passed**, 5 файлов, включая проверку централизованных TSX-текстов.
- `backend/.venv/Scripts/python.exe -m pytest -q`: **71 passed**. Существующее предупреждение Starlette/httpx TestClient сохраняется.
- `git diff --check`: успешно.
- Браузер: 1440/1280/1024/390 px, белый фон, отсутствие общей desktop-прокрутки и горизонтального переполнения; карта/карточки/детали, popup, маркеры Enter/focus, фильтры, табы клавиатурой, карусель после очистки поиска, черновик/collapse AI, fullscreen, мобильное меню, прежние маршруты.
- Mock AI: без согласия нет POST; с mock JWT/согласием правильный endpoint и payload; ответ отображается; 429/Retry-After переведены. Реальных Gemini-запросов — 0.
- Production bundle под фактической CSP Tauri: локальный worker, настоящие vector tiles, прямые GET FastAPI /api/ai/status и /api/places, desktop HashRouter marker, переход/reload Explore/Events/Saved и возврат Home. Ошибок JavaScript нет.

Vite предупреждает о размере SDK chunk: MapLibre около 1.08 MB raw / 298 kB gzip, worker около 517 kB raw. Модуль и worker уже отделены от начального UI и загружаются по необходимости. Предупреждение не скрывалось настройкой лимита.

Нативная Windows-сборка и реальное GPU-профилирование не выполнялись. Браузерная проверка CSP/HashRouter не заменяет WebView2 QA. Для карты нужен интернет; при ошибке есть повторная загрузка, рекомендации остаются доступны.

## Просмотр и запуск

**http://127.0.0.1:5173/** — запущенный Home/Discover.

[Desktop](previews/map-first-home-desktop.png) · [1280 px](previews/map-first-1280.png) · [Mobile](previews/map-first-390.png) · [Fullscreen](previews/map-first-fullscreen.png) · [Мобильная навигация](previews/map-first-mobile-menu.png).

Из корня проекта, в двух терминалах:

```powershell
cd backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

```powershell
npm.cmd --prefix frontend run dev
```

Для Tauri вместо отдельного Vite: `npm.cmd --prefix frontend run desktop:dev` при настроенной Windows/Rust toolchain. FastAPI по-прежнему отдельный локальный процесс; sidecar здесь не упаковывался.
