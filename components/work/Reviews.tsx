"use client";

import { useEffect, useRef, useState } from "react";
import { useLang } from "@/providers/LangProvider";
import type { I18nKey } from "@/lib/i18n";
import {
  MAX_AUTHOR,
  MAX_COMMENT,
  countText,
  loadReviews,
  readOwnReview,
  relativeDate,
  rememberOwnReview,
  sendReview,
  type Field,
  type OwnReview,
  type Reviews as Data,
} from "@/lib/reviews";
import { Star, Stars } from "./Stars";

const EMPTY: OwnReview = { rating: 0, comment: "", authorName: "" };
// What was typed and not sent, per cut, until the page is left. Memory only.
const drafts = new Map<string, OwnReview>();

function Form({
  slug,
  initial,
  onSent,
}: {
  slug: string;
  initial: OwnReview;
  onSent: (review: OwnReview, status: "approved" | "pending") => void;
}) {
  const { t, lang } = useLang();
  const [review, setReview] = useState(() => drafts.get(slug) ?? initial);
  const unsent =
    Boolean(review.comment || review.authorName) &&
    (review.comment !== initial.comment || review.authorName !== initial.authorName);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<I18nKey | { text: string } | null>(null);
  const [fault, setFault] = useState<{ field: Field } | null>(null);
  const formRef = useRef<HTMLFormElement | null>(null);
  const websiteRef = useRef<HTMLInputElement | null>(null);
  const busy = useRef(false);
  const set = (part: Partial<OwnReview>) => {
    const next = { ...review, ...part };
    drafts.set(slug, next);
    setReview(next);
    setFault((was) => (was && was.field in part ? null : was));
  };
  const faultProps = (field: Field, also?: string) =>
    fault?.field === field
      ? { "aria-invalid": true, "aria-describedby": [also, "rev-fault"].filter(Boolean).join(" ") }
      : { "aria-describedby": also };
  const faultText = (field: Field) =>
    fault?.field === field ? (
      <p id="rev-fault" data-rev-error role="alert">
        {t(`rev_err_${field}`)}
      </p>
    ) : null;

  useEffect(() => {
    if (fault) formRef.current?.querySelector<HTMLElement>(`[name=${fault.field}]`)?.focus();
  }, [fault]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy.current) return;
    if (!review.rating) return setError("rev_err_pick");
    busy.current = true;
    setSending(true);
    setError(null);
    setFault(null);
    const sentDraft = drafts.get(slug);
    const result = await sendReview(slug, review, lang, websiteRef.current?.value ?? "");
    busy.current = false;
    setSending(false);
    if ("field" in result) setFault(result);
    else if ("error" in result) setError(result.error);
    else {
      // Anything typed while it was on its way is still unsent.
      if (drafts.get(slug) === sentDraft) drafts.delete(slug);
      onSent(review, result.status);
    }
  };

  return (
    <form ref={formRef} data-rev-form data-rev-unsent={unsent || undefined} onSubmit={submit} noValidate>
      <fieldset aria-describedby={fault?.field === "rating" ? "rev-fault" : error ? "rev-error" : undefined}>
        <legend>{t("rev_yours")}</legend>
        <div data-rev-pick>
          {[1, 2, 3, 4, 5].map((n) => (
            <label key={n}>
              <input
                type="radio"
                name="rating"
                value={n}
                checked={review.rating === n}
                onChange={() => {
                  set({ rating: n });
                  setError(null);
                }}
                aria-label={countText(t, lang, "rev_stars", n)}
              />
              <Star lit={n <= review.rating} />
            </label>
          ))}
        </div>
        {faultText("rating")}
      </fieldset>
      <label data-rev-field>
        <span>{t("rev_name")}</span>
        <input
          type="text"
          name="authorName"
          dir="auto"
          autoComplete="nickname"
          maxLength={MAX_AUTHOR}
          value={review.authorName}
          onChange={(e) => set({ authorName: e.target.value })}
          {...faultProps("authorName")}
        />
      </label>
      {faultText("authorName")}
      <label data-rev-field>
        <span>{t("rev_comment")}</span>
        <textarea
          name="comment"
          dir="auto"
          rows={3}
          maxLength={MAX_COMMENT}
          value={review.comment}
          onChange={(e) => set({ comment: e.target.value })}
          {...faultProps("comment", "rev-length")}
        />
      </label>
      {faultText("comment")}
      <span id="rev-length" data-rev-length dir="ltr">
        {review.comment.length} / {MAX_COMMENT}
      </span>
      {/* for bots only: people and assistive technology never meet it */}
      <div data-rev-website aria-hidden="true">
        <input ref={websiteRef} type="text" name="website" tabIndex={-1} autoComplete="off" />
      </div>
      {/* not `disabled`: that would drop the keyboard's focus */}
      <button type="submit" data-rev-send aria-disabled={sending || undefined}>
        {t(sending ? "rev_sending" : "rev_send")}
      </button>
      <p id="rev-error" data-rev-error role="alert">
        {error ? (typeof error === "string" ? t(error) : <bdi>{error.text}</bdi>) : ""}
      </p>
    </form>
  );
}

/** Ratings of one cut: asked for when the viewer shows it. Give it `key={slug}`. */
export function Reviews({ slug, onData }: { slug: string; onData: (data: Data) => void }) {
  const { t, lang } = useLang();
  const [data, setData] = useState<Data | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [own, setOwn] = useState(() => readOwnReview(slug));
  // A draft left behind over an earlier rating opens where it was left.
  const [editing, setEditing] = useState(() => drafts.has(slug));
  const toForm = useRef(false);
  const [sent, setSent] = useState<"approved" | "pending" | null>(null);
  const doneRef = useRef<HTMLDivElement | null>(null);
  const rootRef = useRef<HTMLElement | null>(null);

  const report = useRef(onData);
  report.current = onData;

  useEffect(() => {
    const stop = new AbortController();
    setFailed(false);
    const take = (fresh: Data) => {
      setData(fresh);
      report.current(fresh);
    };
    loadReviews(slug, stop.signal).then(take, () => {
      if (!stop.signal.aborted) setFailed(true);
    });
    return () => stop.abort();
  }, [slug, attempt]);

  // The button that had the focus is gone: hand it to what replaced it.
  useEffect(() => {
    if (sent) doneRef.current?.focus({ preventScroll: true });
  }, [sent]);
  useEffect(() => {
    if (editing && toForm.current) rootRef.current?.querySelector<HTMLInputElement>("input[type=radio]:checked")?.focus();
  }, [editing]);

  if (data && !data.enabled) return null;

  const form = !own || editing;
  const comments = data?.reviews.filter((r) => r.comment) ?? [];

  return (
    <section ref={rootRef} data-rev aria-labelledby="rev-title" aria-busy={!data && !failed}>
      <div>
        <h3 id="rev-title">{t("rev_title")}</h3>
        {failed && !data ? (
          <p data-rev-quiet>
            {t("rev_load_err")}{" "}
            <button type="button" data-rev-text onClick={() => setAttempt((n) => n + 1)}>
              {t("rev_retry")}
            </button>
          </p>
        ) : !data ? (
          <div data-rev-skeleton aria-hidden="true">
            <i />
            <i />
            <i />
          </div>
        ) : (
          <>
            {data.count && data.average !== null ? (
              <p data-rev-average>
                <b>{data.average.toFixed(1)}</b>
                <Stars value={data.average} />
                <span>{countText(t, lang, "rev_count", data.count)}</span>
              </p>
            ) : (
              <p data-rev-quiet>{t("rev_empty")}</p>
            )}
            {form ? (
              <Form
                slug={slug}
                initial={own ?? EMPTY}
                onSent={(review, status) => {
                  rememberOwnReview(slug, review);
                  setOwn(review);
                  setEditing(false);
                  setSent(status);
                  setAttempt((n) => n + 1);
                }}
              />
            ) : (
              <div data-rev-done ref={doneRef} tabIndex={-1}>
                {sent ? <p data-rev-thanks>{t(sent === "approved" ? "rev_ok" : "rev_pending")}</p> : null}
                <p>
                  {countText(t, lang, "rev_rated", own.rating)}{" "}
                  <button
                    type="button"
                    data-rev-text
                    onClick={() => {
                      setSent(null);
                      toForm.current = true;
                      setEditing(true);
                    }}
                  >
                    {t("rev_edit")}
                  </button>
                </p>
              </div>
            )}
          </>
        )}
      </div>
      {comments.length ? (
        <ul data-rev-list aria-label={t("rev_list")}>
          {comments.map((r) => (
            <li key={r.id}>
              <div>
                <Stars value={r.rating} />
                <span data-sr>{countText(t, lang, "rev_stars", r.rating)}</span>
                <b dir="auto">{r.authorName || t("rev_guest")}</b>
                <time dateTime={r.createdAt}>{relativeDate(r.createdAt, lang)}</time>
              </div>
              <p dir="auto">{r.comment}</p>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
