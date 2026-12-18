import { useState } from "react";
import { useLocale } from "../../context/LocaleContext.tsx";
import { apiFetch, apiEnabled, errorMessageKey } from "../../services/api/client.ts";
import "./FeedbackPage.css";

// اقتراحات وفيدباك (2026-12-18): opinions, error reports and
// improvement suggestions. Linked from the footer (support) and the
// account page. Guests can send; contact is optional. A hidden
// honeypot field traps bots; the backend throttles per visitor.
type Kind = "opinion" | "error" | "improvement";

export function FeedbackPage() {
  const { t } = useLocale();
  const [kind, setKind] = useState<Kind>("improvement");
  const [message, setMessage] = useState("");
  const [name, setName] = useState("");
  const [contact, setContact] = useState("");
  const [website, setWebsite] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [errorKey, setErrorKey] = useState("");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!apiEnabled || message.trim().length < 5) return;
    setState("sending");
    try {
      await apiFetch("/feedback/", {
        method: "POST",
        body: JSON.stringify({
          kind, message: message.trim(), name: name.trim(),
          contact: contact.trim(), website,
          page_path: window.location.pathname,
        }),
      });
      setState("sent");
      setMessage("");
    } catch (err) {
      setErrorKey(errorMessageKey(err));
      setState("error");
    }
  };

  return (
    <section className="container page-shell feedback-page">
      <h1>{t("feedback.title")}</h1>
      <p className="text-muted">{t("feedback.intro")}</p>
      {state === "sent" ? (
        <p role="status" className="feedback-sent">{t("feedback.sent")}</p>
      ) : (
        <form className="feedback-form" onSubmit={submit}>
          <fieldset>
            <legend>{t("feedback.kindLabel")}</legend>
            {(["opinion", "error", "improvement"] as Kind[]).map((k) => (
              <label key={k} className="feedback-kind">
                <input type="radio" name="kind" value={k}
                  checked={kind === k} onChange={() => setKind(k)} />
                {t(`feedback.kind.${k}`)}
              </label>
            ))}
          </fieldset>
          <label>
            {t("feedback.messageLabel")}
            <textarea required minLength={5} maxLength={2000} rows={5}
              value={message} onChange={(e) => setMessage(e.target.value)}
              placeholder={t("feedback.messagePlaceholder")} />
          </label>
          <label>
            {t("feedback.nameLabel")}
            <input type="text" maxLength={80} value={name}
              onChange={(e) => setName(e.target.value)} autoComplete="name" />
          </label>
          <label>
            {t("feedback.contactLabel")}
            <input type="text" maxLength={120} value={contact}
              onChange={(e) => setContact(e.target.value)} autoComplete="tel" />
          </label>
          {/* Honeypot: hidden from humans, bots fill it. */}
          <label className="feedback-hp" aria-hidden="true">
            Website
            <input type="text" tabIndex={-1} autoComplete="off"
              value={website} onChange={(e) => setWebsite(e.target.value)} />
          </label>
          {state === "error" && <p role="alert">{t(errorKey)}</p>}
          <button type="submit" className="btn btn-primary btn-lg"
            disabled={state === "sending" || !apiEnabled}>
            {state === "sending" ? t("feedback.sending") : t("feedback.submit")}
          </button>
        </form>
      )}
    </section>
  );
}
