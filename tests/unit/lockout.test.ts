import { describe, expect, it } from "vitest";
import {
  decideLockout,
  LOCKOUT_WINDOW_SECONDS,
  type AttemptContext,
  type PriorAttempt,
} from "@/lib/auth/rate-limit";

const IP = "10.0.0.1";
const me: AttemptContext = { ip: IP, kind: "login", deviceId: null };
const trusted: AttemptContext = { ...me, deviceId: "device-a" };
const setup: AttemptContext = { ...me, kind: "setup" };

let nextId = 0;
const row = (over: Partial<PriorAttempt> = {}): PriorAttempt => ({
  id: ++nextId,
  ip: IP,
  kind: "login",
  deviceId: null,
  success: false,
  ageSeconds: 10,
  ...over,
});
const rows = (count: number, over: Partial<PriorAttempt> = {}) =>
  Array.from({ length: count }, () => row(over));
/** 20 failures from addresses other than `IP`: enough for the global lock. */
const globalAttack = () =>
  Array.from({ length: 20 }, (_, i) => row({ ip: `198.51.100.${i % 4}`, ageSeconds: 100 }));

const locked = (retryAfterSeconds: number) => ({ locked: true, retryAfterSeconds });
const open = (attemptsRemaining: number) => ({ locked: false, attemptsRemaining });

describe("decideLockout for unknown browsers", () => {
  it("counts down the remaining attempts per IP across login and change-pin", () => {
    for (let prior = 0; prior < 5; prior++) {
      expect(decideLockout(me, rows(prior))).toEqual(open(4 - prior));
    }
    const mixed = [...rows(3), ...rows(2, { kind: "change-pin" })];
    expect(decideLockout(me, mixed)).toEqual(locked(LOCKOUT_WINDOW_SECONDS - 10));
  });

  it("waits until enough of the oldest failures leave the window", () => {
    const list = [1, 2, 3, 4, 5, 800, 850].map((ageSeconds) => row({ ageSeconds }));
    expect(decideLockout(me, list)).toEqual(locked(LOCKOUT_WINDOW_SECONDS - 5));
  });

  it("locks everyone after 20 failures across IPs", () => {
    expect(decideLockout(me, globalAttack())).toEqual(locked(LOCKOUT_WINDOW_SECONDS - 100));
    expect(decideLockout(me, globalAttack().slice(1))).toEqual(open(0));
  });

  it("clears an IP's count on success but not the global one", () => {
    const after = [...rows(5), row({ success: true }), ...rows(1)];
    expect(decideLockout(me, after)).toEqual(open(3));
    const stillGlobal = [...globalAttack(), row({ success: true })];
    expect(decideLockout(me, stillGlobal).locked).toBe(true);
  });

  it("never reports a retry below one second", () => {
    const old = rows(5, { ageSeconds: LOCKOUT_WINDOW_SECONDS });
    expect(decideLockout(me, old)).toEqual(locked(1));
  });
});

describe("decideLockout for trusted devices", () => {
  it("is not blocked by a global lock or by its IP's lock", () => {
    expect(decideLockout(trusted, [...globalAttack(), ...rows(5)])).toEqual(open(4));
    expect(decideLockout({ ...trusted, kind: "change-pin" }, globalAttack())).toEqual(open(4));
  });

  it("locks after its own 5 failures, and a success clears them", () => {
    const own = rows(5, { deviceId: "device-a", ip: "192.0.2.9" });
    expect(decideLockout(trusted, own)).toEqual(locked(LOCKOUT_WINDOW_SECONDS - 10));
    const cleared = [...own, row({ deviceId: "device-a", success: true })];
    expect(decideLockout(trusted, cleared)).toEqual(open(4));
  });

  it("still counts its failures against others", () => {
    const own = rows(5, { deviceId: "device-a" });
    expect(decideLockout(me, own).locked).toBe(true);
  });

  it("gives no exemption without a recognised device", () => {
    // An unknown or forged cookie never resolves to an id, so it arrives as deviceId: null.
    expect(decideLockout(me, globalAttack()).locked).toBe(true);
  });
});

describe("decideLockout for setup", () => {
  it("is not blocked by a global login lock or a login lock on the same IP", () => {
    expect(decideLockout(setup, [...globalAttack(), ...rows(5)])).toEqual(open(4));
  });

  it("has its own per-IP limit, cleared by a setup success", () => {
    const own = rows(5, { kind: "setup" });
    expect(decideLockout(setup, own).locked).toBe(true);
    expect(decideLockout(setup, [...own, row({ kind: "setup", success: true })])).toEqual(open(4));
    expect(decideLockout(setup, [...own, row({ success: true })]).locked).toBe(true);
    expect(decideLockout({ ...setup, ip: "192.0.2.1" }, own)).toEqual(open(4));
  });

  it("never contributes to the login or global locks", () => {
    const many = [...rows(30, { kind: "setup" }), ...rows(30, { kind: "setup", ip: "192.0.2.2" })];
    expect(decideLockout(me, many)).toEqual(open(4));
  });
});

describe("when the address is not known", () => {
  const anyone: AttemptContext = { ip: "unknown", kind: "login", deviceId: null };
  const failures = (count: number, over: Partial<PriorAttempt> = {}) =>
    rows(count, { ip: "unknown", ...over });

  it("does not let five wrong codes lock every new browser", () => {
    expect(decideLockout(anyone, failures(5))).toEqual({ locked: false, attemptsRemaining: 14 });
    expect(decideLockout(anyone, failures(20)).locked).toBe(true);
  });

  it("still limits a known device by itself", () => {
    const device = { ...anyone, deviceId: "device-a" };
    expect(decideLockout(device, failures(5, { deviceId: "device-a" })).locked).toBe(true);
    expect(decideLockout(device, failures(30)).locked).toBe(false);
  });

  it("caps setup across everyone instead of per address", () => {
    const setup: AttemptContext = { ...anyone, kind: "setup" };
    expect(decideLockout(setup, failures(5, { kind: "setup" })).locked).toBe(false);
    expect(decideLockout(setup, failures(20, { kind: "setup" })).locked).toBe(true);
  });
});
