import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { SafeMarkdown } from "../features/ai-guide/SafeMarkdown";
import { kk } from "../shared/i18n";
const A = "00000000-0000-4000-8000-000000000001",
  B = "00000000-0000-4000-8000-000000000002";
const mock = vi.hoisted(() => ({
  owner: "00000000-0000-4000-8000-000000000001",
  logout: vi.fn(),
  session: vi.fn(),
}));
vi.mock("./supabase", () => ({
  supabase: { auth: { getSession: mock.session } },
}));
vi.mock("./auth", () => ({
  getAuth: () => ({ session: { user: { id: mock.owner } } }),
  logout: mock.logout,
}));
import {
  parseAnswer,
  parseConversation,
  parseHistory,
  streamGuide,
  guideError,
} from "./guide";
const answer = {
  answer: "Қазақша жауап",
  conversation_id: A,
  places: [],
  general_advice: [],
  clarification: null,
  plan: null,
};
const request = {
  message: "Жапония туралы",
  external_processing_consent: true as const,
  filters: {},
};
beforeEach(() => {
  mock.owner = A;
  mock.logout.mockReset().mockResolvedValue(undefined);
  mock.session.mockResolvedValue({
    data: { session: { user: { id: A }, access_token: "test-only-token" } },
  });
});
afterEach(() => vi.unstubAllGlobals());
function stream(events: unknown[], split = 11) {
  const bytes = new TextEncoder().encode(
    events.map((e) => JSON.stringify(e) + "\n").join(""),
  );
  return new Response(
    new ReadableStream({
      start(c) {
        for (let i = 0; i < bytes.length; i += split)
          c.enqueue(bytes.slice(i, i + split));
        c.close();
      },
    }),
  );
}
it("decodes split UTF8/NDJSON and only completes validated answers", async () => {
  const fetcher = vi.fn(async (_url: unknown) =>
    stream(
      [
        { event: "conversation", id: A },
        { event: "delta", text: "Қазақша" },
        { event: "complete", result: answer },
      ],
      1,
    ),
  );
  vi.stubGlobal("fetch", fetcher);
  const events: { event: string }[] = [];
  await streamGuide(request, new AbortController().signal, (e) =>
    events.push(e),
  );
  expect(events.map((e) => e.event)).toEqual([
    "conversation",
    "delta",
    "complete",
  ]);
  expect(fetcher.mock.calls[0]?.[0]).toBeDefined();
});
it.each([429, 502, 503, 504])(
  "localizes provider error %s and does not expose details",
  async (status) => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        stream([{ event: "error", status, detail: "PRIVATE" }]),
      ),
    );
    await expect(
      streamGuide(request, new AbortController().signal, () => {}),
    ).rejects.toThrow(guideError(status).message);
  },
);
it("clears session on expired JWT", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(null, { status: 401 })),
  );
  await expect(
    streamGuide(request, new AbortController().signal, () => {}),
  ).rejects.toThrow(kk.account.expired);
  expect(mock.logout).toHaveBeenCalledOnce();
});
it("does not reveal a delayed answer to a different account", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => {
      mock.owner = B;
      return stream([{ event: "complete", result: answer }]);
    }),
  );
  const event = vi.fn();
  await expect(
    streamGuide(request, new AbortController().signal, event),
  ).rejects.toThrow(kk.account.accountChanged);
  expect(event).not.toHaveBeenCalled();
});
it("rejects truncated streams without a completed result", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => stream([{ event: "delta", text: "partial" }])),
  );
  await expect(
    streamGuide(request, new AbortController().signal, () => {}),
  ).rejects.toThrow(kk.guide4.invalid);
});
it("propagates AbortSignal without automatic retries", async () => {
  const c = new AbortController();
  const f = vi.fn(async (_url: unknown, options: RequestInit) => {
    expect(options.signal).toBeDefined();
    throw new DOMException("Aborted", "AbortError");
  });
  vi.stubGlobal("fetch", f);
  c.abort();
  await expect(streamGuide(request, c.signal, () => {})).rejects.toMatchObject({
    name: "AbortError",
  });
  expect(f).toHaveBeenCalledOnce();
});
it("rejects unverified UUIDs in structured plans", () => {
  expect(() =>
    parseAnswer({
      ...answer,
      plan: {
        title: "a",
        destination: "b",
        budget_note: "c",
        transport_note: "d",
        days: [
          {
            activities: [{ period: "morning", description: "x", place_id: B }],
          },
        ],
      },
    }),
  ).toThrow(kk.guide4.invalid);
});
it("rejects invalid output shape and oversized advice", () => {
  for (const value of [
    null,
    { ...answer, conversation_id: "invented" },
    { ...answer, general_advice: [{}] },
    { ...answer, answer: "x".repeat(12001) },
  ])
    expect(() => parseAnswer(value)).toThrow();
});
it("escapes HTML/script and never executes Markdown URLs", () => {
  const html = renderToStaticMarkup(
    <SafeMarkdown
      text={
        "**Қауіпсіз** <img src=x onerror=alert(1)> [x](javascript:alert(1)) <script>secret</script>"
      }
    />,
  );
  expect(html).toContain("<strong>Қауіпсіз</strong>");
  expect(html).toContain("&lt;script&gt;");
  expect(html).not.toContain("<img");
  expect(html).not.toContain("<a ");
  expect(html).not.toContain("<script>");
});

it("stops a blocked reader without waiting for server EOF", async () => {
  const cancel = vi.fn();
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(new ReadableStream({ cancel }))),
  );
  const c = new AbortController();
  const work = streamGuide(request, c.signal, () => {});
  await new Promise((resolve) => setTimeout(resolve, 0));
  c.abort();
  await expect(work).rejects.toMatchObject({ name: "AbortError" });
  expect(cancel).toHaveBeenCalledOnce();
});

it("restores only validated cloud conversation history", () => {
  expect(
    parseHistory({
      storage: "supabase",
      conversations: [{ id: A, title: "Saved chat" }],
    }),
  ).toEqual([{ id: A, title: "Saved chat" }]);
  expect(() =>
    parseHistory({ storage: "local_process_memory", conversations: [] }),
  ).toThrow();
  const c = parseConversation({
    id: A,
    title: "Saved chat",
    messages: [
      { role: "user", text: "Question" },
      { role: "assistant", text: answer.answer, result: answer },
    ],
  });
  expect(c.messages[1].result?.answer).toBe(answer.answer);
  expect(() =>
    parseConversation({
      ...c,
      messages: [
        {
          role: "assistant",
          text: answer.answer,
          result: { ...answer, conversation_id: B },
        },
      ],
    }),
  ).toThrow();
});
it("rejects forged roles and unfinished assistant turns in restored history", () => {
  for (const m of [
    { role: "system", text: "x" },
    { role: "user", text: "x", result: answer },
    { role: "assistant", text: "unfinished" },
  ])
    expect(() =>
      parseConversation({ id: A, title: "Chat", messages: [m] }),
    ).toThrow();
});
it("restores structured plans from stored answers", () => {
  const a = {
    ...answer,
    plan: {
      title: "Plan",
      destination: "Japan",
      budget_note: "Unverified",
      transport_note: "Check transit",
      days: [
        {
          activities: [
            {
              period: "morning",
              description: "General activity",
              place_id: null,
            },
          ],
        },
      ],
    },
  };
  const c = parseConversation({
    id: A,
    title: "Chat",
    messages: [{ role: "assistant", text: a.answer, result: a }],
  });
  expect(c.messages[0].result?.plan?.days).toHaveLength(1);
});
