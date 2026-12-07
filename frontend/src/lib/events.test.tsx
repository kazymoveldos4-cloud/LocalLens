import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import fixture from "../../tests/fixtures/event.json";
import { kk } from "../shared/i18n";
const mock = vi.hoisted(() => ({
  owner: "00000000-0000-4000-8000-000000000001",
  session: vi.fn(),
  logout: vi.fn(),
}));
vi.mock("./auth", () => ({
  getAuth: () => ({
    session: mock.owner ? { user: { id: mock.owner } } : null,
  }),
  logout: mock.logout,
}));
vi.mock("./supabase", () => ({
  supabase: { auth: { getSession: mock.session } },
}));
import {
  safeTicket,
  parseEvent,
  parseEvents,
  eventQuery,
  searchEvents,
  savedEvents,
  saveEvent,
  type EventFilters,
  type TravelEvent,
} from "./events";
import {
  eventPrice,
  eventDate,
  eventPoint,
  tripWarnings,
} from "../features/events/presentation";
import { EventCard } from "../features/events/EventCard";
import { TicketLink } from "../features/events/TicketLink";
import { parseTrip, saveTrip } from "./account";
const event = fixture as TravelEvent;
const filters: EventFilters = {
  q: "",
  country: "",
  city: "",
  start: "",
  end: "",
  category: "",
  currency: "",
  max_price: "",
  free_only: false,
  sort: "date",
  page: 0,
};
const page = {
  events: [event],
  page: 0,
  total_pages: 2,
  provider_total: 20,
  cached: false,
  filtered_on_page: false,
  fetched_at: event.updated_at,
};
const A = "00000000-0000-4000-8000-000000000001",
  B = "00000000-0000-4000-8000-000000000002";
beforeEach(() => {
  mock.owner = A;
  mock.logout.mockReset();
  mock.session.mockResolvedValue({
    data: { session: { user: { id: A }, access_token: "TEST_ONLY" } },
    error: null,
  });
});
afterEach(() => vi.unstubAllGlobals());
it("parses typed source data and pagination", () => {
  expect(parseEvent(event).id).toBe(event.id);
  expect(parseEvents(page).events).toHaveLength(1);
});
it.each([
  "http://www.ticketmaster.com/event/x",
  "https://ticketmaster.com.evil.test/event/x",
  "file:///C:/test",
  "https://user@ticketmaster.com/event/x",
  "https://ticketmaster.com:444/event/x",
  "https://ticketmaster.com/event/x?redirect=evil",
])("rejects unsafe official link %s", (url) =>
  expect(safeTicket(url)).toBe(false),
);
it.each([
  { id: "fake" },
  { latitude: 100 },
  { longitude: null },
  { ticket_url: "https://evil.test/" },
  { prices: [{ minimum: "NaN", maximum: "20", currency: "EUR" }] },
])("rejects invalid event %j", (patch) =>
  expect(() => parseEvent({ ...event, ...patch })).toThrow(),
);
it("does not convert missing or zero prices to free admission", () => {
  expect(eventPrice({ ...event, prices: [] })).toBe(kk.events6.unknownPrice);
  expect(
    parseEvent({
      ...event,
      prices: [{ minimum: "0", maximum: "0", currency: "EUR" }],
    }).free_confirmed,
  ).toBe(false);
  expect(
    eventPrice({
      ...event,
      prices: [{ minimum: "20", maximum: "40", currency: null }],
    }),
  ).toBe(kk.events6.unknownPrice);
});
it("shows every currency separately", () => {
  const s = eventPrice({
    ...event,
    prices: [
      ...event.prices,
      { minimum: "30", maximum: "40", currency: "USD" },
    ],
  });
  expect(s).toContain(" · ");
});
it("keeps venue wall time and unknown time explicit", () => {
  expect(eventDate(event)).toContain("Europe/Paris");
  expect(eventDate({ ...event, local_date: null })).toBe(
    kk.events6.unknownDate,
  );
});
it("events without coordinates have no map marker", () => {
  expect(eventPoint({ ...event, latitude: null, longitude: null })).toBeNull();
  expect(eventPoint(event)?.id).toBe("event:" + event.id);
});
it("shows warnings without changing trip dates", () => {
  const t = { start_date: "2026-12-21", end_date: "2026-12-22" };
  expect(tripWarnings(event, t, 0)).toContain(kk.events6.outsideDates);
  expect(tripWarnings(event, t, 0)).toContain(kk.events6.wrongDay);
  expect(t.start_date).toBe("2026-12-21");
  expect(tripWarnings({ ...event, phase: "ended" }, t, 0)).toContain(
    kk.events6.pastWarning,
  );
});
it("renders event card escaped with source price and save action", () => {
  const html = renderToStaticMarkup(
    <EventCard
      event={{ ...event, name: "<b>test</b>" }}
      onOpen={() => {}}
      onSave={() => {}}
    />,
  );
  expect(html).toContain("&lt;b&gt;test&lt;/b&gt;");
  expect(html).toContain(kk.events6.save);
});
it("ticket link is noopener and cancelled event has none", () => {
  const html = renderToStaticMarkup(<TicketLink event={event} />);
  expect(html).toContain('rel="noopener noreferrer"');
  expect(
    renderToStaticMarkup(
      <TicketLink event={{ ...event, status: "cancelled" }} />,
    ),
  ).not.toContain("<a ");
});
it("encodes filters and uses /api/top-events, not provider credentials", async () => {
  const f = vi
    .fn()
    .mockImplementation(async () => new Response(JSON.stringify(page)));
  vi.stubGlobal("fetch", f);
  const q = {
    ...filters,
    q: "artist&apikey=evil",
    country: "FR",
    page: 1,
    currency: "EUR",
    max_price: "30",
  };
  await searchEvents(q, new AbortController().signal);
  const url = new URL(f.mock.calls[0][0], "http://local.test");
  expect(url.pathname).toBe("/api/top-events");
  expect(url.searchParams.get("q")).toBe(q.q);
  expect(url.searchParams.get("page")).toBe("1");
  expect(url.searchParams.has("apikey")).toBe(false);
  expect(eventQuery(q)).toContain("currency=EUR");
});
it("keeps missing-key/provider failures localized", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockImplementation(
        async () => new Response("SECRET-provider-body", { status: 503 }),
      ),
  );
  await expect(
    searchEvents(filters, new AbortController().signal),
  ).rejects.toThrow(kk.events6.unavailable);
});
it("rejects data from an old account", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockImplementation(async () => {
      mock.owner = B;
      return new Response(JSON.stringify(page));
    }),
  );
  await expect(
    searchEvents(filters, new AbortController().signal),
  ).rejects.toThrow(kk.account.accountChanged);
});
it("supports cancel without retry", async () => {
  const c = new AbortController();
  const f = vi.fn().mockImplementation(async () => {
    c.abort();
    throw new DOMException("", "AbortError");
  });
  vi.stubGlobal("fetch", f);
  await expect(searchEvents(filters, c.signal)).rejects.toMatchObject({
    name: "AbortError",
  });
  expect(f).toHaveBeenCalledTimes(1);
});
it("loads and toggles private saved_events", async () => {
  const f = vi
    .fn()
    .mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          events: [
            { id: A, event_id: event.id, created_at: event.updated_at, event },
          ],
        }),
      ),
    )
    .mockResolvedValueOnce(new Response("{}", { status: 201 }))
    .mockResolvedValueOnce(new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", f);
  expect(await savedEvents(new AbortController().signal)).toHaveLength(1);
  await saveEvent(event, false, new AbortController().signal);
  expect(JSON.parse(f.mock.calls[1][1].body)).toEqual({
    type: "event",
    item_id: event.id,
  });
  await saveEvent(event, true, new AbortController().signal);
  expect(f.mock.calls[2][0]).toContain("/saved/events/");
});
it("never saves unregistered provider events", async () => {
  const f = vi.fn();
  vi.stubGlobal("fetch", f);
  await expect(
    saveEvent(
      { ...event, catalogued: false },
      false,
      new AbortController().signal,
    ),
  ).rejects.toThrow(kk.events6.notCatalogued);
  expect(f).not.toHaveBeenCalled();
});
it("retains event stops when legacy place-editor saves a trip", async () => {
  const trip = {
    id: A,
    title: "Trip",
    days: [{ stops: [{ place_id: B }], event_stops: [{ event_id: event.id }] }],
    version: 2,
  };
  const f = vi
    .fn()
    .mockImplementation(async () => new Response(JSON.stringify(trip)));
  vi.stubGlobal("fetch", f);
  expect(parseTrip(trip).days[0].event_stops?.[0].event_id).toBe(event.id);
  await saveTrip({ title: "Trip", days: trip.days }, A, 2);
  expect(JSON.parse(f.mock.calls[0][1].body).days[0].event_stops).toEqual([
    { event_id: event.id },
  ]);
});


it("accepts SeatGeek metadata but rejects fabricated Public Catalog prices", () => {
  const seatgeek = { ...fixture, source: "seatgeek", ticket_url: "https://seatgeek.com/test/concert/123", prices: [], free_confirmed: false };
  expect(parseEvent(seatgeek).source).toBe("seatgeek");
  expect(() => parseEvent({ ...seatgeek, prices: fixture.prices })).toThrow();
  expect(() => parseEvent({ ...seatgeek, free_confirmed: true })).toThrow();
  expect(safeTicket("https://seatgeek.com/test/concert/123")).toBe(true);
  expect(safeTicket("https://seatgeek.com.evil.test/test")).toBe(false);
});


it("accepts catalog provenance and uses the existing official-link control", () => {
  const official = "https://www.kew.org/kew-gardens/whats-on/orchids";
  const catalog = { ...fixture, source: "catalog", ticket_url: official, local_end_date: "2027-03-14",
    evidence: { event_url: official, coordinate_source_url: "https://www.wikidata.org/wiki/Q188617",
      checked_at: fixture.updated_at, coordinate_precision: "venue_complex", price_source_url: official,
      price_note: "Fixture evidence", schedule_note: "Fixture schedule" } };
  expect(parseEvent(catalog).source).toBe("catalog");
  expect(safeTicket(official)).toBe(true);
  expect(safeTicket("https://www.kew.org.evil.test/")).toBe(false);
  expect(() => parseEvent({ ...catalog, evidence: null })).toThrow();
  expect(eventDate(catalog as TravelEvent)).toContain("2027");
});

it("warns to verify individual sessions inside a catalog series", () => {
  const event = { ...fixture, local_date: "2027-02-01", local_end_date: "2027-02-28" } as TravelEvent;
  const warnings = tripWarnings(event, { start_date: "2027-02-10", end_date: "2027-02-12" }, 0);
  expect(warnings).toContain(kk.events6.seriesWarning);
  expect(warnings).not.toContain(kk.events6.outsideDates);
  expect(warnings).not.toContain(kk.events6.wrongDay);
});
