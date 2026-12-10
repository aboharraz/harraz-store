import { Link, useParams } from "react-router-dom";
import { useLocale } from "../../context/LocaleContext.tsx";
import { getOrder } from "../../domain/orders/orders.ts";
import { SuccessState } from "../../components/ui/States.tsx";
import { formatEGP } from "../../i18n/formatters.js";
import { Steps } from "../../components/ui/Steps.tsx";
export function OrderSuccessPage() {
  const { orderRef } = useParams();
  const { t, locale } = useLocale();
  const order = orderRef ? getOrder(orderRef) : undefined;
  const isWhatsApp = order?.method === "whatsapp";
  return (
    <section className="container page-shell">
      <Steps ariaLabel={t("pages.checkout")} current={3} steps={[t("pages.cart"), t("shop.stepsDetails"), t("shop.stepsConfirm")]} />
      <SuccessState
        title={t("shop.orderPlaced")}
        body={`${isWhatsApp ? t("shop.orderPlacedWhatsappBody") : t("shop.orderPlacedBody")} ${orderRef}`}
      />
      {order && (
        <div style={{ textAlign: "center", marginTop: "12px" }}>
          <p>{t("shop.total")}: <strong>{formatEGP(order.totalMinor, locale)}</strong></p>
          {isWhatsApp && order.depositMinor != null && order.remainingMinor != null && (
            <>
              <p>{t("shop.awaitingDeposit")}</p>
              <p>{t("shop.depositAmount")}: <strong>{formatEGP(order.depositMinor, locale)}</strong>
                {" · "}{t("shop.remainingAmount")}: <strong>{formatEGP(order.remainingMinor, locale)}</strong></p>
              <p className="text-muted">{t("shop.depositChannelNote")}</p>
            </>
          )}
        </div>
      )}
      <p style={{ textAlign: "center", marginTop: "16px" }}><Link to="/" className="btn btn-primary btn-md">{t("shop.backHome")}</Link></p>
    </section>
  );
}
