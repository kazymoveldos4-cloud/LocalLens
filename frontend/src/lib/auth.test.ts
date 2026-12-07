import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import type { Session } from "@supabase/supabase-js";
const A = "00000000-0000-4000-8000-000000000001",
  B = "00000000-0000-4000-8000-000000000002";
const session = (id = A) =>
  ({
    access_token: "test-token-" + id,
    refresh_token: "test-refresh",
    user: { id, email: "test@example.test" },
  }) as Session;
async function setup(initial: Session | null = null) {
  vi.resetModules();
  let current = initial;
  let callback: ((event: string, s: Session | null) => void) | undefined;
  const emit = (event: string, s: Session | null) => {
    current = s;
    callback?.(event, s);
  };
  const client = {
    auth: {
      getSession: vi.fn(async () => ({
        data: { session: current },
        error: null,
      })),
      onAuthStateChange: vi.fn((fn: typeof callback) => {
        callback = fn;
        return { data: { subscription: { unsubscribe: vi.fn() } } };
      }),
      signInWithPassword: vi.fn(async () => {
        emit("SIGNED_IN", session());
        return { data: { session: current }, error: null };
      }),
      signUp: vi.fn(async () => ({ data: { session: null }, error: null })),
      resetPasswordForEmail: vi.fn(async () => ({ error: null })),
      verifyOtp: vi.fn(async (args: { type: string }) => {
        emit(
          args.type === "recovery" ? "PASSWORD_RECOVERY" : "SIGNED_IN",
          session(),
        );
        return { error: null };
      }),
      updateUser: vi.fn(async () => ({ error: null })),
      signOut: vi.fn(async () => {
        emit("SIGNED_OUT", null);
        return { error: null };
      }),
    },
  };
  vi.doMock("./supabase", () => ({
    supabase: client,
    isSupabaseConfigured: true,
  }));
  const auth = await import("./auth");
  await vi.waitFor(() => expect(auth.getAuth().ready).toBe(true));
  return { client, auth, emit };
}
afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});
beforeEach(() => vi.clearAllMocks());
describe("Supabase account flow with mock SDK", () => {
  it("restores an SDK session, signs in and signs out", async () => {
    const { client, auth } = await setup(session());
    expect(auth.getAuth().session?.user.id).toBe(A);
    await auth.login(" user@example.test ", "test-only-password");
    expect(client.auth.signInWithPassword).toHaveBeenCalledWith({
      email: "user@example.test",
      password: "test-only-password",
    });
    await auth.logout();
    expect(auth.getAuth().session).toBeNull();
    expect(client.auth.signOut).toHaveBeenCalledWith({ scope: "local" });
  });
  it("supports registration confirmation and recovery OTP without deep links", async () => {
    const { client, auth } = await setup();
    expect(
      await auth.register("user@example.test", "test-only-password", " Test "),
    ).toBe(false);
    expect(client.auth.signUp).toHaveBeenCalledWith({
      email: "user@example.test",
      password: "test-only-password",
      options: { data: { display_name: "Test" } },
    });
    await auth.verifyEmail("user@example.test", "123456", false);
    expect(client.auth.verifyOtp).toHaveBeenLastCalledWith({
      email: "user@example.test",
      token: "123456",
      type: "email",
    });
    await auth.sendRecovery("user@example.test");
    await auth.verifyEmail("user@example.test", "654321", true);
    expect(auth.getAuth().recovering).toBe(true);
    await auth.changePassword("new-test-only-password");
    expect(auth.getAuth().recovering).toBe(false);
  });
  it("sanitizes SDK credential errors", async () => {
    const { client, auth } = await setup();
    client.auth.signInWithPassword.mockImplementationOnce(
      async () =>
        ({
          data: { session: null },
          error: {
            code: "invalid_credentials",
            message: "provider private detail",
          },
        }) as never,
    );
    await expect(
      auth.login("user@example.test", "wrong-test"),
    ).rejects.not.toThrow("provider private detail");
    expect(auth.getAuth().session).toBeNull();
  });
  it("sends a current JWT, scopes identity and drops session after 401", async () => {
    const { auth, emit } = await setup(session());
    const api = await import("./account");
    const fetch = vi.fn().mockResolvedValue(new Response("{}"));
    vi.stubGlobal("fetch", fetch);
    await api.privateRequest("profile");
    expect(fetch.mock.calls[0][1].headers.Authorization).toBe(
      "Bearer " + session().access_token,
    );
    expect(fetch.mock.calls[0][1].cache).toBe("no-store");
    emit("SIGNED_IN", session(B));
    await expect(
      api.privateRequest("profile", "GET", undefined, A),
    ).rejects.toThrow();
    fetch.mockResolvedValueOnce(new Response("{}", { status: 401 }));
    await expect(api.privateRequest("profile")).rejects.toThrow();
    expect(auth.getAuth().session).toBeNull();
  });
  it("clears cloud records across account switches and ignores late old-owner responses", async () => {
    const { auth, emit } = await setup(session());
    let release: ((r: Response) => void) | undefined;
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) =>
        url.includes("saved?")
          ? new Promise<Response>((r) => {
              release = r;
            })
          : Promise.resolve(new Response(JSON.stringify({ trips: [] }))),
      ),
    );
    const cloud = await import("./cloud");
    await vi.waitFor(() => expect(release).toBeDefined());
    emit("SIGNED_OUT", null);
    expect(cloud.getCloud().places).toEqual([]);
    release!(new Response(JSON.stringify({ places: [] })));
    await new Promise((r) => setTimeout(r, 0));
    expect(cloud.getCloud().owner).toBeNull();
    emit("SIGNED_IN", session(B));
    expect(auth.getAuth().session?.user.id).toBe(B);
    expect(cloud.getCloud().places).toEqual([]);
  });
});
