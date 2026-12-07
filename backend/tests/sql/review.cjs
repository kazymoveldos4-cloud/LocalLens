// Extended checks run against the same disposable PostgreSQL, never a remote database.
const assert = require("node:assert/strict");
module.exports = async function review(db) {
  let checks = 0;
  async function check(sql, params = []) {
    const r = await db.query(sql, params);
    assert.equal(r.rows[0].ok, true, sql);
    checks++;
  }
  async function counts() {
    return (
      await db.query(`select (select count(*) from public.trips) as trips,
 (select count(*) from public.trip_days) as days,(select count(*) from public.trip_stops) as stops`)
    ).rows[0];
  }
  const tables = [
    "profiles",
    "categories",
    "places",
    "events",
    "saved_places",
    "trips",
    "trip_days",
    "trip_stops",
    "saved_events",
    "wildlens_searches",
  ];
  const publicTables = ["categories", "places", "events"];
  for (const t of tables) {
    for (const privilege of [
      "SELECT",
      "INSERT",
      "UPDATE",
      "DELETE",
      "TRUNCATE",
      "REFERENCES",
      "TRIGGER",
    ]) {
      const anonAllowed = publicTables.includes(t) && privilege === "SELECT";
      await check("select has_table_privilege($1,$2,$3) = $4 as ok", [
        "anon",
        "public." + t,
        privilege,
        anonAllowed,
      ]);
      const authAllowed =
        publicTables.includes(t) || t === "wildlens_searches"
          ? privilege === "SELECT"
          : ["SELECT", "INSERT", "UPDATE", "DELETE"].includes(privilege);
      await check("select has_table_privilege($1,$2,$3) = $4 as ok", [
        "authenticated",
        "public." + t,
        privilege,
        authAllowed,
      ]);
    }
  }
  for (const f of ["public.create_trip(jsonb)", "public.trip_document(uuid)"]) {
    await check("select not has_function_privilege($1,$2,'EXECUTE') as ok", [
      "anon",
      f,
    ]);
    await check("select has_function_privilege($1,$2,'EXECUTE') as ok", [
      "authenticated",
      f,
    ]);
    await check(
      `select not prosecdef and array_to_string(proconfig,',')='search_path=""' as ok from pg_proc where oid=$1::regprocedure`,
      [f],
    );
  }
  await db.exec(
    `set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',false);`,
  );
  const good = {
    title: "Test",
    days: [{ stops: [{ place_id: "10000000-0000-4000-8000-000000000001" }] }],
  };
  const tests = [
    ["SQL NULL", null, "22023"],
    ["JSON null", "null", "22023"],
    ["array", "[]", "22023"],
    ["string", '"trip"', "22023"],
    ["boolean", "true", "22023"],
    ["number", "1", "22023"],
    ["missing fields", {}, "22023"],
    ["missing title", { days: good.days }, "22023"],
    ["null title", { ...good, title: null }, "22023"],
    ["numeric title", { ...good, title: 1 }, "22023"],
    ["blank title", { ...good, title: "   " }, "22023"],
    ["81 char title", { ...good, title: "a".repeat(81) }, "22023"],
    ["missing days", { title: "Test" }, "22023"],
    ["null days", { ...good, days: null }, "22023"],
    ["object days", { ...good, days: {} }, "22023"],
    ["empty days", { ...good, days: [] }, "22023"],
    [
      "15 days",
      { ...good, days: Array.from({ length: 15 }, () => good.days[0]) },
      "22023",
    ],
    ["scalar day", { ...good, days: [1] }, "22023"],
    ["null day", { ...good, days: [null] }, "22023"],
    ["array day", { ...good, days: [[]] }, "22023"],
    ["missing stops", { ...good, days: [{}] }, "22023"],
    ["null stops", { ...good, days: [{ stops: null }] }, "22023"],
    ["object stops", { ...good, days: [{ stops: {} }] }, "22023"],
    [
      "51 stops",
      {
        ...good,
        days: [
          { stops: Array.from({ length: 51 }, () => good.days[0].stops[0]) },
        ],
      },
      "22023",
    ],
    ["zero stops", { ...good, days: [{ stops: [] }] }, "22023"],
    ["scalar stop", { ...good, days: [{ stops: [1] }] }, "22023"],
    ["null stop", { ...good, days: [{ stops: [null] }] }, "22023"],
    ["array stop", { ...good, days: [{ stops: [[]] }] }, "22023"],
    ["missing place_id", { ...good, days: [{ stops: [{}] }] }, "22023"],
    [
      "null place_id",
      { ...good, days: [{ stops: [{ place_id: null }] }] },
      "22023",
    ],
    [
      "numeric place_id",
      { ...good, days: [{ stops: [{ place_id: 1 }] }] },
      "22023",
    ],
    [
      "invalid UUID",
      { ...good, days: [{ stops: [{ place_id: "not-uuid" }] }] },
      "22P02",
    ],
    [
      "foreign top owner",
      { ...good, user_id: "00000000-0000-4000-8000-000000000002" },
      "22023",
    ],
    [
      "foreign day owner",
      {
        ...good,
        days: [
          { ...good.days[0], user_id: "00000000-0000-4000-8000-000000000002" },
        ],
      },
      "22023",
    ],
    [
      "foreign stop owner",
      {
        ...good,
        days: [
          {
            stops: [
              {
                ...good.days[0].stops[0],
                user_id: "00000000-0000-4000-8000-000000000002",
              },
            ],
          },
        ],
      },
      "22023",
    ],
    [
      "unknown place",
      {
        ...good,
        days: [
          { stops: [{ place_id: "99999999-0000-4000-8000-000000000001" }] },
        ],
      },
      "23503",
    ],
    [
      "unpublished place",
      {
        ...good,
        days: [
          { stops: [{ place_id: "10000000-0000-4000-8000-000000000002" }] },
        ],
      },
      "23503",
    ],
    [
      "duplicate places",
      {
        ...good,
        days: [{ stops: [...good.days[0].stops, ...good.days[0].stops] }],
      },
      "23505",
    ],
    [
      "late second day failure",
      { ...good, days: [good.days[0], { stops: [{ place_id: "not-uuid" }] }] },
      "22P02",
    ],
  ];
  for (const [name, input, code] of tests) {
    const before = await counts();
    let caught;
    try {
      await db.query("select public.create_trip($1::jsonb)", [
        input === null
          ? null
          : typeof input === "string"
            ? input
            : JSON.stringify(input),
      ]);
    } catch (e) {
      caught = e;
    }
    assert.equal(caught?.code, code, name);
    assert.deepEqual(
      await counts(),
      before,
      name + " must rollback trips/days/stops",
    );
    checks++;
  }
  // Authentication is still required when the SQL role is authenticated but JWT subject is absent.
  await db.exec(`select set_config('request.jwt.claim.sub','',false);`);
  await assert.rejects(
    () =>
      db.query("select public.create_trip($1::jsonb)", [JSON.stringify(good)]),
    (e) => e.code === "42501",
  );
  checks++;
  await check("select count(*)=0 as ok from public.trips");
  await db.exec(
    `select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',false);`,
  );
  // Boundary success: 14 days and an 80-character title are valid.
  const valid = {
    title: "a".repeat(80),
    days: [good.days[0], ...Array.from({ length: 13 }, () => ({ stops: [] }))],
  };
  const result = (
    await db.query("select public.create_trip($1::jsonb) as trip", [
      JSON.stringify(valid),
    ])
  ).rows[0].trip;
  assert.equal(result.days.length, 14);
  assert.equal(result.title.length, 80);
  assert.equal(result.days[0].stops.length, 1);
  checks++;
  await db.exec("reset role");
  console.log(
    `PASS: ${checks} extended assertions (privilege matrix, invoker/search_path, ${tests.length} invalid JSONB cases with full rollback, null identity, valid bounds).`,
  );
};
