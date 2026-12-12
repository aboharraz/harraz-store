import { useState } from "react";
import type * as React from "react";
import { Clock3, Store, XCircle, BadgeCheck } from "lucide-react";
import { useLocale } from "../../context/LocaleContext.tsx";
import { useAuth } from "../../context/AuthContext.tsx";
import { Input } from "../../components/ui/Input.tsx";
import { Button } from "../../components/ui/Button.jsx";
import { errorMessageKey, fieldErrorLists } from "../../services/api/client.ts";
import { mapAuthErrors } from "../../utils/authErrors.ts";
import { normalizeEgyptianPhone } from "../../utils/phone.ts";
import "./AuthSteps.css";

// Wholesale status + apply/reapply (Ahmed, 2026-12-12): wholesale is
// approved by the store administration, never instant. Any signed-in
// account — customer, staff, even the OWNER — can apply on the SAME
// account («قدّم طلب جملة»: اسم المتجر + phone). Pending/rejected see a
// clear status and NO wholesale prices; approved unlocks prices.
// Shared by /wholesale and /account so both always agree.
export function WholesaleApply({ idPrefix = "ws-apply" }: { idPrefix?: string }) {
  const { t } = useLocale();
  const { user, wholesaleStatus, applyWholesale, reapplyWholesale } = useAuth();
  const [business, setBusiness] = useState(user?.business_name ?? "");
  const [phone, setPhone] = useState(user?.phone ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  if (!user) return null;

  if (wholesaleStatus === "approved") {
    return (
      <div className="ws-apply">
        <div className="ws-status" role="status">
          <BadgeCheck size={22} aria-hidden="true" />
          <strong>{t("shop.wholesaleApprovedTitle")}</strong>
          <p className="text-muted">{t("shop.wholesaleApprovedBody")}</p>
        </div>
      </div>
    );
  }

  if (wholesaleStatus === "pending" || submitted) {
    return (
      <div className="ws-apply">
        <div className="ws-status" role="status">
          <Clock3 size={22} aria-hidden="true" />
          <strong>{t("shop.wholesalePendingTitle")}</strong>
          <p className="text-muted">{t("shop.wholesalePendingBody")}</p>
        </div>
      </div>
    );
  }

  const rejected = wholesaleStatus === "rejected";
  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!business.trim()) errs.business = t("shop.required");
    if (!normalizeEgyptianPhone(phone)) errs.phone = t("shop.phoneError");
    setErrors(errs);
    setFormError(null);
    if (Object.keys(errs).length > 0) return;
    setBusy(true);
    try {
      const input = {
        business_name: business.trim(),
        phone: normalizeEgyptianPhone(phone) ?? phone.trim(),
      };
      if (rejected) await reapplyWholesale(input);
      else await applyWholesale(input);
      setSubmitted(true);
    } catch (err) {
      const { mapped } = mapAuthErrors(fieldErrorLists(err), {
        business_name: "business", phone: "phone",
      }, t);
      setErrors(mapped);
      if (Object.keys(mapped).length === 0) {
        setFormError(t(errorMessageKey(err)) === t("shop.orderErrorGeneric")
          ? t("shop.wholesaleApplyError") : t(errorMessageKey(err)));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="ws-apply">
      {rejected && (
        <div className="ws-status ws-status-rejected" role="status">
          <XCircle size={22} aria-hidden="true" />
          <strong>{t("shop.wholesaleRejectedTitle")}</strong>
          <p className="text-muted">{t("shop.wholesaleRejectedBody")}</p>
        </div>
      )}
      <form onSubmit={submit} noValidate className="ws-apply-form">
        <h2>{rejected ? t("shop.wholesaleReapply") : t("shop.wholesaleApplyTitle")}</h2>
        <p className="text-muted">{t("shop.wholesaleApplyBody")}</p>
        <Input id={`${idPrefix}-business`} label={t("shop.shopName")} required
          autoComplete="organization" value={business}
          onChange={(e: { target: { value: string } }) => setBusiness(e.target.value)}
          error={errors.business} />
        <Input id={`${idPrefix}-phone`} label={t("shop.phone")} required
          inputMode="tel" autoComplete="tel" dir="ltr"
          placeholder="01xxxxxxxxx" value={phone}
          onChange={(e: { target: { value: string } }) => setPhone(e.target.value)}
          error={errors.phone} />
        {formError && <p role="alert" className="ws-apply-error">{formError}</p>}
        <Button type="submit" size="lg" loading={busy}>
          <Store size={16} aria-hidden="true" />
          {rejected ? t("shop.wholesaleReapply") : t("shop.wholesaleApplyTitle")}
        </Button>
      </form>
    </div>
  );
}
