import { Link, useParams } from "react-router-dom";
import { useLocale } from "../../context/LocaleContext.tsx";
import { getOrder, getOrderRef } from "../../domain/orders/orders.ts";
import { SuccessState, EmptyState } from "../../components/ui/States.tsx";
import { formatEGP } from "../../i18n/formatters.js";
import { Steps } from "../../components/ui/Steps.tsx";
// FE-30: success is claimed only for an order this session actually
// placed (in-memory detail or persisted ref+status). An unknown ref
// gets an honest not-found state with a tracking link.
export function OrderSuccessPage() {
  const { orderRef } = useParams();
  const { t, locale } = useLocale();
  const order = orderRef ? getOrder(orderRef) : undefined;
  const storedRef = orderRef ? getOrderRef(orderRef) : undefined;
  if (!order && !storedRef) {
    return (
      <section className="container page-shell">
        <EmptyState title={t("shop.trackNotFound")} body={t("shop.trackBody")}
          actionLabel={t("pages.trackOrder")} onAction={() => { window.location.href = "/track-order"; }} />
        <p style={{ textAlign: "center", marginTop: "16px" }}><Link to="/" className="btn btn-primary btn-md">{t("shop.backHome")}</Link></p>
      </section>
    );
  }
  const isWhatsApp = (order?.method ?? storedRef?.method) === "whatsapp";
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
      <p style={{ textAlign: "center", marginTop: "16px" }}>
        {order?.invoicePath && (<><Link to={order.invoicePath} className="btn btn-secondary btn-md">{t("invoice.view")}</Link>{" "}</>)}
        <Link to="/track-order" className="btn btn-secondary btn-md">{t("pages.trackOrder")}</Link>{" "}
        <Link to="/" className="btn btn-primary btn-md">{t("shop.backHome")}</Link>
      </p>
    </section>
  );
}
