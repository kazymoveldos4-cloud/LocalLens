const { chromium } = require(
  process.env.LOCALLENS_PLAYWRIGHT_PATH || "playwright",
);
const fs = require("fs"),
  assert = require("assert/strict");
const k = JSON.parse(fs.readFileSync("frontend/src/locales/kk.json"));
const data = JSON.parse(fs.readFileSync("backend/data/places.v1.json"));
const A = "00000000-0000-4000-8000-000000000001",
  B = "00000000-0000-4000-8000-000000000002";
const emailA = "stage4-a@example.test",
  emailB = "stage4-b@example.test";
const tripUUID = "30000000-0000-4000-8000-000000000001";
function user(id) {
  return {
    id,
    aud: "authenticated",
    role: "authenticated",
    email: id === A ? emailA : emailB,
    email_confirmed_at: "2026-01-01T00:00:00Z",
    created_at: "2026-01-01T00:00:00Z",
    app_metadata: { provider: "email", providers: ["email"] },
    user_metadata: { display_name: id === A ? "Test A" : "Test B" },
    identities: [],
  };
}
function token(id) {
  const b = (x) => Buffer.from(JSON.stringify(x)).toString("base64url");
  return (
    b({ alg: "HS256", typ: "JWT" }) +
    "." +
    b({
      sub: id,
      aud: "authenticated",
      role: "authenticated",
      exp: Math.floor(Date.now() / 1000) + 3600,
      iat: Math.floor(Date.now() / 1000),
    }) +
    ".dGVzdC1zaWduYXR1cmU"
  );
}
function session(id) {
  return {
    access_token: token(id),
    refresh_token: "test-refresh-" + id,
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    token_type: "bearer",
    user: user(id),
  };
}
function owner(r) {
  try {
    return JSON.parse(
      Buffer.from(
        r.headers()["authorization"].split(" ")[1].split(".")[1],
        "base64url",
      ),
    ).sub;
  } catch {
    return null;
  }
}

const desktop = process.env.LOCALLENS_E2E_DESKTOP === "1";
const http = require("http"),
  path = require("path");
const uid = "50000000-0000-4000-8000-000000000001";
const checked = data.places[0];
let chats = {},
  saved = [],
  trips = [],
  saveCalls = 0,
  streams = 0,
  release = null,
  hold = true,
  aborts = 0,
  mode = "normal";
const result = {
  answer: "**Саяхат жоспары**\nЖоспарды қалауыңызға қарай өзгерте аламыз.",
  conversation_id: uid,
  place_ids: [checked.id],
  places: [checked],
  general_advice: ["Жалпы кеңес: сапар алдында ресми ақпаратты тексеріңіз."],
  clarification: null,
  plan: {
    title: "Жапонияға саяхат",
    destination: "Жапония",
    budget_note: "Нақты бағалар тексерілмеген. Бюджетіңізді нақтылаңыз.",
    transport_note: "Қоғамдық көлік мүмкіндігін тексеріңіз.",
    days: [
      {
        activities: [
          {
            period: "morning",
            description: "Каталогтағы қоғамдық орынға бару",
            place_id: checked.id,
          },
        ],
      },
    ],
  },
};
const server = http.createServer(async (req, res) => {
  try {
    res.setHeader("access-control-allow-origin", "http://127.0.0.1:18041");
    res.setHeader("access-control-allow-headers", "authorization,content-type");
    res.setHeader(
      "access-control-allow-methods",
      "GET,POST,PUT,DELETE,OPTIONS",
    );
    if (req.method === "OPTIONS") {
      res.writeHead(204);
      return res.end();
    }
    const u = new URL(req.url, "http://127.0.0.1"),
      method = req.method,
      route = u.pathname;
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const body = raw ? JSON.parse(raw) : {};
    const send = (x, status = 200) => {
      res.writeHead(status, {
        "content-type": "application/json",
        "cache-control": "no-store",
      });
      res.end(JSON.stringify(x));
    };
    const currentOwner = (() => {
      try {
        return JSON.parse(
          Buffer.from(
            req.headers.authorization.split(" ")[1].split(".")[1],
            "base64url",
          ),
        ).sub;
      } catch {
        return null;
      }
    })();
    if (route.startsWith("/api/")) {
      if (currentOwner === B) {
        if (route === "/api/ai-guide/conversations")
          return send({ storage: "supabase", conversations: [] });
        if (route.startsWith("/api/ai-guide/conversations/"))
          return send({}, 404);
        if (route === "/api/saved") return send({ places: [], events: [] });
        if (route === "/api/trips") return send({ trips: [] });
        if (route === "/api/profile")
          return send({
            id: B,
            email: emailB,
            display_name: "Test B",
            saved_places_count: 0,
            trips_count: 0,
          });
      }
      if (route === "/api/profile")
        return send({
          id: A,
          email: emailA,
          display_name: "Test A",
          saved_places_count: saved.length,
          trips_count: trips.length,
        });
      if (route === "/api/health")
        return send({
          status: "ok",
          service: "locallens-api",
          version: "0.1.0",
          supabase_configured: true,
        });
      if (route === "/api/ai/status")
        return send({
          configured: mode !== "missing",
          provider: "gemini",
          model: "gemini-3.8-flash",
        });
      if (route === "/api/catalog/places") return send({ places: [] });
      if (route === "/api/categories") return send(data.categories);
      if (route === "/api/saved") {
        if (method === "GET") return send({ places: saved, events: [] });
        assert.equal(body.item_id, checked.id);
        saved = [
          {
            id: uid,
            place_id: checked.id,
            place: checked,
            created_at: "2026-11-24T00:00:00Z",
          },
        ];
        return send(saved[0], 201);
      }
      if (route === "/api/trips") {
        if (method === "GET") return send({ trips });
        ++saveCalls;
        assert(body.days[0].stops.some((x) => x.place_id === checked.id));
        assert(!("user_id" in body));
        const t = {
          ...body,
          id: tripUUID,
          created_at: "2026-11-24T00:00:00Z",
          destination_country: null,
          destination_city: null,
          start_date: null,
          end_date: null,
          version: 1,
        };
        trips.push(t);
        return send(t, 201);
      }
      if (route.startsWith("/api/trips/")) {
        const t = trips[0];
        if (method === "GET") return send(t);
        ++saveCalls;
        assert.equal(body.expected_version, t.version);
        Object.assign(t, body, { version: t.version + 1 });
        return send(t);
      }
      if (mode === "missingHistory" && route.startsWith("/api/ai-guide/"))
        return send({}, 503);
      if (route === "/api/ai-guide/conversations")
        return send({
          storage: "supabase",
          conversations: Object.values(chats).map((x) => ({
            id: x.id,
            title: x.title,
          })),
        });
      if (route.startsWith("/api/ai-guide/conversations/")) {
        if (method === "GET")
          return chats[uid] ? send(chats[uid]) : send({}, 404);
        if (method === "PUT") {
          chats[uid].title = body.title;
          res.writeHead(204);
          return res.end();
        }
        if (method === "DELETE") {
          delete chats[uid];
          res.writeHead(204);
          return res.end();
        }
      }
      if (route === "/api/ai-guide/stream") {
        streams++;
        assert.equal(body.external_processing_consent, true);
        assert(req.headers.authorization);
        res.writeHead(200, {
          "content-type": "application/x-ndjson",
          "cache-control": "no-store",
        });
        const event = (e) => res.write(JSON.stringify(e) + "\n");
        event({ event: "conversation", id: uid });
        if (mode === "quota") {
          event({ event: "error", status: 429, retry_after: "60" });
          return res.end();
        }
        event({ event: "delta", text: "**Саяхат жоспары**" });
        if (hold) {
          let resolve;
          const gate = new Promise((r) => (resolve = r));
          release = resolve;
          res.on("close", () => {
            aborts++;
            resolve();
          });
          await gate;
          if (res.destroyed) return;
        }
        event({
          event: "delta",
          text: "\nЖоспарды қалауыңызға қарай өзгерте аламыз.",
        });
        event({ event: "complete", result });
        res.end();
        const old = chats[uid]?.messages ?? [];
        chats[uid] = {
          id: uid,
          title: chats[uid]?.title ?? body.message,
          messages: [
            ...(body.regenerate ? old.slice(0, -2) : old),
            { role: "user", text: body.message },
            { role: "assistant", text: result.answer, result },
          ],
        };
        return;
      }
      return send({}, 404);
    }
    const target = path.resolve(
      "frontend/dist",
      "." + (route === "/" ? "/index.html" : route),
    );
    let file =
      target.startsWith(path.resolve("frontend/dist")) &&
      fs.existsSync(target) &&
      fs.statSync(target).isFile()
        ? target
        : path.resolve("frontend/dist/index.html");
    const ext = path.extname(file);
    const csp = JSON.parse(
      fs.readFileSync("frontend/src-tauri/tauri.conf.json"),
    ).app.security.csp;
    res.writeHead(200, {
      "content-type":
        ext === ".js"
          ? "text/javascript"
          : ext === ".css"
            ? "text/css"
            : ext === ".png"
              ? "image/png"
              : ext === ".jpg"
                ? "image/jpeg"
                : "text/html",
      "content-security-policy": csp,
    });
    res.end(fs.readFileSync(file));
  } catch (e) {
    console.error(e);
    res.writeHead(500);
    res.end();
  }
});
(async () => {
  await new Promise((r) => server.listen(18041, "127.0.0.1", r));
  const b = await chromium.launch({ channel: "msedge", headless: true });
  try {
    const context = await b.newContext({
        viewport: { width: 1440, height: 1000 },
        reducedMotion: "reduce",
      }),
      p = await context.newPage(),
      errors = [],
      violations = [];
    p.setDefaultTimeout(20000);
    await p.route("http://127.0.0.1:8001/api/**", (route) =>
      route.continue({
        url:
          "http://127.0.0.1:18041" +
          new URL(route.request().url()).pathname +
          new URL(route.request().url()).search,
      }),
    );
    if (desktop)
      await context.addInitScript(() => {
        window.__TAURI_INTERNALS__ = {};
      });
    p.on("pageerror", (e) => errors.push(e.message));
    await p.route(/kaspersky-labs\.com/, (r) => r.abort());
    await p.exposeFunction("violation", (x) => violations.push(x));
    await p.addInitScript(() =>
      document.addEventListener("securitypolicyviolation", (e) =>
        window.violation(e.blockedURI),
      ),
    );
    await p.route("**/auth/v1/**", async (route) => {
      const req = route.request(),
        u = new URL(req.url());
      const h = {
        "access-control-allow-origin": "*",
        "access-control-allow-headers":
          "authorization,apikey,content-type,x-client-info,x-supabase-api-version",
        "access-control-allow-methods": "GET,POST,PUT,DELETE,OPTIONS",
      };
      if (req.method() === "OPTIONS")
        return route.fulfill({ status: 204, headers: h });
      if (u.pathname.endsWith("/token"))
        return route.fulfill({
          headers: h,
          json: session(req.postDataJSON()?.email === emailB ? B : A),
        });
      if (u.pathname.endsWith("/user"))
        return route.fulfill({ headers: h, json: user(owner(req) ?? A) });
      if (u.pathname.endsWith("/logout"))
        return route.fulfill({ headers: h, json: {} });
      throw Error("Unexpected Auth call");
    });
    await p.goto(`http://127.0.0.1:18041/${desktop ? "#/" : ""}login`);
    await p.getByLabel(k.account.email, { exact: true }).fill(emailA);
    await p
      .getByLabel(k.account.password, { exact: true })
      .fill("test-only-password");
    await p
      .locator("form")
      .getByRole("button", { name: k.account.login, exact: true })
      .click();
    await p.waitForURL("**/profile");
    console.log("login complete");
    await p.goto(`http://127.0.0.1:18041/${desktop ? "#/" : ""}ai-guide`);
    await p.getByRole("heading", { name: k.guide4.welcome }).waitFor();
    console.log("guide ready");
    await p.locator(".feature-chat-composer input[type=checkbox]").check();
    await p
      .getByRole("textbox", { name: k.guide.question, exact: true })
      .fill("Жапонияға сапар жоспарын құр");
    await p.getByRole("button", { name: k.guide4.send, exact: true }).click();
    await p.getByText(k.guide4.draft, { exact: true }).waitFor();
    assert.equal(saveCalls, 0);
    assert.equal(await p.locator(".guide-results").count(), 0);
    release();
    await p.getByText(k.guide4.verified, { exact: true }).waitFor();
    assert.equal(saveCalls, 0);
    await p
      .locator(".guide-results")
      .getByRole("button", { name: k.guide4.map, exact: true })
      .click();
    await p.waitForFunction(
      () => document.querySelector(".guide-map .maplibregl-canvas")?.width > 0,
    );
    await p
      .locator(".guide-results .feature-save")
      .first()
      .click()
      .catch(async () => {
        await p
          .locator(".guide-results button")
          .filter({ has: p.locator("svg.lucide-heart") })
          .first()
          .click();
      });
    await p.waitForFunction(() =>
      document.querySelector('.guide-results [aria-pressed="true"]'),
    );
    const save = p.getByRole("button", {
      name: k.guide4.savePlan,
      exact: true,
    });
    assert(await save.isDisabled());
    await p.getByLabel(k.guide4.confirmPlan, { exact: true }).check();
    await save.click();
    await p.getByRole("status").filter({ hasText: k.guide4.saved }).waitFor();
    assert.equal(saveCalls, 1);
    assert.equal(trips.length, 1);
    await p
      .locator(".feature-chat-messages")
      .evaluate((e) => (e.scrollTop = 0));
    await p.screenshot({
      path: "docs/previews/stage4-guide-desktop.png",
      fullPage: true,
    });
    await p
      .getByRole("button", { name: k.guide4.addTrip, exact: true })
      .click();
    await p
      .getByLabel(k.guide4.chooseTrip, { exact: true })
      .selectOption(tripUUID);
    trips[0].days.push({ stops: [] });
    await p.reload();
    await p.getByLabel(k.guide4.history, { exact: true }).selectOption(uid);
    await p
      .getByRole("button", { name: k.guide4.addTrip, exact: true })
      .click();
    await p
      .getByLabel(k.guide4.chooseTrip, { exact: true })
      .selectOption(tripUUID);
    await p.getByLabel(k.guide4.chooseDay, { exact: true }).selectOption("1");
    await p
      .getByRole("button", { name: k.guide4.confirmAdd, exact: true })
      .click();
    await p.getByRole("status").filter({ hasText: k.guide4.saved }).waitFor();
    assert.equal(saveCalls, 2);
    await p.getByLabel(k.guide4.title, { exact: true }).fill("Жеке саяхат");
    await p.getByRole("button", { name: k.guide4.rename, exact: true }).click();
    await p.waitForFunction(() =>
      [...document.querySelectorAll("option")].some(
        (x) => x.text === "Жеке саяхат",
      ),
    );
    await p.locator(".feature-chat-composer input[type=checkbox]").check();
    hold = false;
    await p
      .getByRole("button", { name: k.guide4.regenerate, exact: true })
      .click();
    await p.getByText(k.guide4.verified, { exact: true }).waitFor();
    await p
      .getByRole("button", { name: k.guide4.newChat, exact: true })
      .click();
    const beforeStop = streams;
    hold = true;
    await p
      .getByRole("textbox", { name: k.guide.question, exact: true })
      .fill("Қосымша кеңес бер");
    await p.getByRole("button", { name: k.guide4.send, exact: true }).click();
    await p.getByText(k.guide4.draft, { exact: true }).waitFor();
    await p.getByRole("button", { name: k.guide4.stop, exact: true }).click();
    await p.getByText(k.guide4.stopped, { exact: true }).waitFor();
    assert.equal(await p.locator(".guide-results").count(), 0);
    assert.equal(streams, beforeStop + 1);
    hold = false;
    mode = "quota";
    await p.getByRole("button", { name: k.guide4.send, exact: true }).click();
    await p.getByText(k.guide4.quota, { exact: true }).waitFor();
    await p.getByLabel(k.guide4.history, { exact: true }).selectOption(uid);
    await p.getByRole("button", { name: k.guide4.delete, exact: true }).click();
    await p.getByRole("heading", { name: k.guide4.welcome }).waitFor();
    assert.equal(Object.keys(chats).length, 0);
    // Cloud history unavailable before a migration: clear error, no fake answer/request.
    mode = "missingHistory";
    await p.reload();
    await p.getByText(k.guide4.historyError, { exact: true }).waitFor();
    assert(
      await p
        .getByRole("button", { name: k.guide4.send, exact: true })
        .isDisabled(),
    );
    mode = "normal";
    await p.getByRole("button", { name: k.guide4.sync, exact: true }).click();
    await p.getByText(k.guide4.cloudHistory, { exact: true }).waitFor();
    // Account switch must unmount all prior messages/cards.
    await p.locator(".feature-chat-composer input[type=checkbox]").check();
    await p
      .getByRole("textbox", { name: k.guide.question, exact: true })
      .fill("Жапония туралы сақталатын диалог");
    await p.getByRole("button", { name: k.guide4.send, exact: true }).click();
    await p.getByText(k.guide4.verified, { exact: true }).waitFor();
    const backup = chats[uid];
    delete chats[uid];
    await p.evaluate(() => window.dispatchEvent(new Event("focus")));
    await p.getByRole("heading", { name: k.guide4.welcome }).waitFor();
    assert.equal(await p.locator(".guide-results").count(), 0);
    chats[uid] = backup;
    await p.getByRole("button", { name: k.guide4.sync, exact: true }).click();
    await p.getByLabel(k.guide4.history, { exact: true }).selectOption(uid);
    await p.getByText(k.guide4.verified, { exact: true }).waitFor();
    await p.goto(`http://127.0.0.1:18041/${desktop ? "#/" : ""}profile`);
    await p
      .getByRole("button", { name: k.account.logout, exact: true })
      .click();
    await p.getByText(k.account.authRequired, { exact: true }).waitFor();
    await p.goto(`http://127.0.0.1:18041/${desktop ? "#/" : ""}login`);
    await p.getByLabel(k.account.email, { exact: true }).fill(emailB);
    await p
      .getByLabel(k.account.password, { exact: true })
      .fill("test-only-password");
    await p
      .locator("form")
      .getByRole("button", { name: k.account.login, exact: true })
      .click();
    await p.waitForURL("**/profile");
    await p.goto(`http://127.0.0.1:18041/${desktop ? "#/" : ""}ai-guide`);
    await p.getByRole("heading", { name: k.guide4.welcome }).waitFor();
    await p.getByText(k.guide4.cloudHistory, { exact: true }).waitFor();
    assert.equal(await p.locator(".guide-results").count(), 0);
    assert.equal(
      await p
        .getByText("Жапония туралы сақталатын диалог", { exact: true })
        .count(),
      0,
    );
    for (const width of [1024, 390]) {
      await p.setViewportSize({ width, height: 950 });
      assert.equal(
        await p.evaluate(
          () => document.documentElement.scrollWidth > innerWidth,
        ),
        false,
      );
      await p.screenshot({
        path: "docs/previews/stage4-guide-" + width + ".png",
        fullPage: true,
      });
    }
    assert.deepEqual(errors, []);
    assert.deepEqual(
      violations.filter((x) => !x.includes("kaspersky")),
      [],
    );
    assert(streams >= 4);
    console.log(
      "PASS: production bundle + existing CSP; real progressive NDJSON, verified card/map, cloud favorite, NO trip writes before explicit confirmation, plan create, append stop+version, cloud history reload/rename/delete, missing migration disables generation, A/B account isolation, regenerate, stop, quota, responsive 1024/390. All Auth/AI/data mocked, no real accounts/quota/data changes.",
    );
  } catch (e) {
    console.error(e);
    for (const page of b.contexts().flatMap((c) => c.pages())) {
      console.error((await page.locator("body").innerText()).slice(-5000));
      await page.screenshot({
        path: ".tools/stage4-debug.png",
        fullPage: true,
      });
    }
    throw e;
  } finally {
    await b.close();
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
  }
})().catch((e) => {
  console.error(e);
  server.close();
  process.exitCode = 1;
});
