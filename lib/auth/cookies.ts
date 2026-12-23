import "server-only";
import type { NextRequest, NextResponse } from "next/server";
import {
  DEVICE_MAX_AGE_SECONDS,
  deviceCookieFor,
  SESSION_MAX_AGE_SECONDS,
  sessionCookieFor,
  type CookieRequest,
} from "./cookie-names";

function describe(req: NextRequest): CookieRequest {
  return {
    forwardedProto: req.headers.get("x-forwarded-proto"),
    urlProtocol: req.nextUrl.protocol,
    host: req.headers.get("host"),
  };
}

export function readSessionToken(req: NextRequest): string | null {
  return req.cookies.get(sessionCookieFor(describe(req)).name)?.value ?? null;
}

export function readDeviceToken(req: NextRequest): string | null {
  return req.cookies.get(deviceCookieFor(describe(req)).name)?.value ?? null;
}

function writeCookie(
  res: NextResponse,
  { name, secure }: { name: string; secure: boolean },
  value: string,
  maxAge: number,
): void {
  res.cookies.set({
    name,
    value,
    maxAge,
    secure,
    httpOnly: true,
    sameSite: "strict",
    path: "/",
  });
}

export function setSessionCookie(
  req: NextRequest,
  res: NextResponse,
  token: string,
  /** Given when the session ends sooner than a new one would. */
  expiresAt?: Date,
): void {
  const maxAge = expiresAt
    ? Math.max(0, Math.round((expiresAt.getTime() - Date.now()) / 1000))
    : SESSION_MAX_AGE_SECONDS;
  writeCookie(res, sessionCookieFor(describe(req)), token, maxAge);
}

export function clearSessionCookie(req: NextRequest, res: NextResponse): void {
  writeCookie(res, sessionCookieFor(describe(req)), "", 0);
}

export function setDeviceCookie(req: NextRequest, res: NextResponse, token: string): void {
  writeCookie(res, deviceCookieFor(describe(req)), token, DEVICE_MAX_AGE_SECONDS);
}
