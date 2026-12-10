import { useState } from "react";
import { useLocale } from "../context/LocaleContext.tsx";
import { useToast } from "../components/feedback/Toast.tsx";
import { Button } from "../components/ui/Button.jsx";
import { Input } from "../components/ui/Input.tsx";
import { Textarea } from "../components/ui/Textarea.tsx";
import { Select } from "../components/ui/Select.tsx";
import { Checkbox } from "../components/ui/Checkbox.jsx";
import { Radio } from "../components/ui/Radio.jsx";
import { QuantitySelector } from "../components/ui/QuantitySelector.tsx";
import { Badge } from "../components/ui/Badge.jsx";
import { Chip } from "../components/ui/Chip.jsx";
import { Tabs } from "../components/ui/Tabs.jsx";
import { Accordion } from "../components/ui/Accordion.jsx";
import { Pagination } from "../components/ui/Pagination.jsx";
import { Breadcrumb } from "../components/ui/Breadcrumb.jsx";
import { Modal } from "../components/ui/Modal.jsx";
import { Drawer } from "../components/ui/Drawer.jsx";
import { BottomSheet } from "../components/ui/BottomSheet.jsx";
import { Skeleton, ProductCardSkeleton } from "../components/ui/Skeleton.jsx";
import { Spinner } from "../components/ui/Spinner.jsx";
import { EmptyState, ErrorState, SuccessState } from "../components/ui/States.tsx";
import { ImageGallery } from "../components/ui/ImageGallery.jsx";
import { SearchBar } from "../components/layout/SearchBar.tsx";
import { formatEGP } from "../i18n/formatters.js";
import "./UiKitPage.css";

// Phase 1b showcase: every UI-kit component in realistic layouts, bilingual.
// Demo data only — no catalog, pricing, or checkout logic lives here.
export function UiKitPage() {
  const { t, locale } = useLocale();
  const toast = useToast();
  const [qty, setQty] = useState(2);
  const [page, setPage] = useState(3);
  const [chipSel, setChipSel] = useState(true);
  const [modal, setModal] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [search, setSearch] = useState("");
  const [phone, setPhone] = useState("123");
  const phoneError = phone.length > 0 && !/^01\d{9}$/.test(phone) ? t("uikit.phoneError") : undefined;
  const images = [1, 2, 3, 4].map((i) => ({ src: `/demo-images/demo-${i}.svg`, alt: `${t("uikit.sampleProduct")} ${i}` }));
  const suggestions = [
    { id: "1", label: locale === "ar" ? "جراب حماية" : "Protective case", hint: t("uikit.sampleCategory"), value: "case" },
    { id: "2", label: locale === "ar" ? "شاحن سريع 25W" : "Fast charger 25W", hint: locale === "ar" ? "شواحن" : "Chargers", value: "charger" },
  ].filter((s) => search === "" || s.label.toLowerCase().includes(search.toLowerCase()));
  return (
    <div className="container uikit">
      <header className="uikit-head">
        <h1>{t("uikit.title")}</h1>
        <p className="text-muted">{t("uikit.subtitle")}</p>
        <Breadcrumb ariaLabel={t("uikit.breadcrumb")} items={[{ label: t("nav.home"), to: "/" }, { label: t("uikit.title") }]} />
      </header>

      <section aria-labelledby="k-buttons" className="uikit-section">
        <h2 id="k-buttons">{t("uikit.buttons")}</h2>
        <div className="uikit-row">
          <Button>{t("uikit.primary")}</Button>
          <Button variant="secondary">{t("uikit.secondary")}</Button>
          <Button variant="ghost">{t("uikit.ghost")}</Button>
          <Button loading>{t("uikit.loading")}</Button>
          <Button disabled>{t("uikit.disabled")}</Button>
          <Button size="lg">{t("uikit.large")}</Button>
          <Button size="sm" variant="secondary">{t("uikit.secondary")} S</Button>
        </div>
      </section>

      <section aria-labelledby="k-forms" className="uikit-section">
        <h2 id="k-forms">{t("uikit.forms")}</h2>
        <div className="uikit-form-grid">
          <Input id="k-name" label={t("uikit.name")} hint={t("uikit.nameHint")} required placeholder="Ahmed Mohamed" />
          <Input id="k-phone" label={t("uikit.phone")} required inputMode="tel" dir="ltr" value={phone} error={phoneError} onChange={(e) => setPhone(e.target.value)} placeholder="01xxxxxxxxx" />
          <Select id="k-gov" label={t("uikit.gov")} required defaultValue="">
            <option value="" disabled>{t("uikit.choose")}</option>
            <option value="cairo">{t("uikit.cairo")}</option>
            <option value="giza">{t("uikit.giza")}</option>
            <option value="alex">{t("uikit.alex")}</option>
          </Select>
          <Textarea id="k-notes" label={t("uikit.notes")} hint={t("uikit.notesHint")} />
          <Input id="k-disabled" label={t("uikit.disabled")} disabled value="—" />
        </div>
        <h3>{t("uikit.choices")}</h3>
        <Radio id="k-cod" name="pay" label={t("uikit.cod")} description={t("uikit.codDesc")} defaultChecked />
        <Radio id="k-dis" name="pay" label={t("uikit.disabledChoice")} disabled />
        <Checkbox id="k-save" label={t("uikit.saveDetails")} description={t("uikit.saveDetailsDesc")} />
        <div className="uikit-row">
          <QuantitySelector value={qty} onChange={setQty} min={1} max={12} label={t("uikit.qty")} decreaseLabel={t("uikit.qtyDecrease")} increaseLabel={t("uikit.qtyIncrease")} hint={t("uikit.qtyHint")} />
        </div>
      </section>

      <section aria-labelledby="k-badges" className="uikit-section">
        <h2 id="k-badges">{t("uikit.badges")}</h2>
        <div className="uikit-row">
          <Badge tone="success">{t("uikit.inStock")}</Badge>
          <Badge tone="warning">{t("uikit.lowStock")}</Badge>
          <Badge tone="error">{t("uikit.outOfStock")}</Badge>
          <Badge>{t("uikit.discount")}</Badge>
          <Badge tone="soft">{t("uikit.newTag")}</Badge>
          <Chip selected={chipSel} onClick={() => setChipSel((v) => !v)}>{t("uikit.sampleCategory")}</Chip>
          <Chip selected onClick={() => {}} onRemove={() => {}} removeLabel={t("uikit.close")}>Anker</Chip>
        </div>
      </section>

      <section aria-labelledby="k-search" className="uikit-section">
        <h2 id="k-search">{t("uikit.search")}</h2>
        <SearchBar value={search} onChange={setSearch} onSubmit={() => {}} suggestions={suggestions} placeholder={t("uikit.searchPh")} searchLabel={t("uikit.searchLabel")} suggestionsLabel={t("uikit.suggestions")} />
      </section>

      <div className="uikit-two-col">
        <section aria-labelledby="k-tabs" className="uikit-section">
          <h2 id="k-tabs">{t("uikit.tabs")}</h2>
          <Tabs ariaLabel={t("uikit.tabs")} tabs={[
            { id: "specs", label: t("uikit.tabSpecs"), content: <p>{t("uikit.specsBody")}</p> },
            { id: "warranty", label: t("uikit.tabWarranty"), content: <p>{t("uikit.warrantyBody")}</p> },
            { id: "delivery", label: t("uikit.tabDelivery"), content: <p>{t("uikit.deliveryBody")}</p> },
          ]} />
          <h2>{t("uikit.accordion")}</h2>
          <Accordion items={[
            { id: "a1", title: t("uikit.acc1"), content: <p>{t("uikit.acc1Body")}</p> },
            { id: "a2", title: t("uikit.acc2"), content: <p>{t("uikit.acc2Body")}</p> },
          ]} />
        </section>
        <section aria-labelledby="k-gallery" className="uikit-section">
          <h2 id="k-gallery">{t("uikit.gallery")}</h2>
          <ImageGallery images={images} labels={{ mainLabel: t("uikit.galleryMain"), openViewer: t("uikit.openViewer"), zoomIn: t("uikit.zoomIn"), zoomOut: t("uikit.zoomOut"), thumbsLabel: t("uikit.thumbs"), viewImage: t("uikit.viewImage"), viewerTitle: t("uikit.viewerTitle"), close: t("uikit.close"), previous: t("uikit.previous"), next: t("uikit.next") }} />
          <p className="uikit-price"><strong className="ltr-isolate">{formatEGP(45000, locale)}</strong> <s className="text-muted ltr-isolate">{formatEGP(56000, locale)}</s></p>
          <p>{t("uikit.sampleProduct")}</p>
        </section>
      </div>

      <section aria-labelledby="k-overlays" className="uikit-section">
        <h2 id="k-overlays">{t("uikit.overlays")}</h2>
        <div className="uikit-row">
          <Button onClick={() => setModal(true)}>{t("uikit.openModal")}</Button>
          <Button variant="secondary" onClick={() => setDrawer(true)}>{t("uikit.openDrawer")}</Button>
          <Button variant="secondary" onClick={() => setSheet(true)}>{t("uikit.openSheet")}</Button>
        </div>
        <Modal open={modal} onClose={() => setModal(false)} title={t("uikit.modalTitle")} closeLabel={t("uikit.close")}>
          <p>{t("uikit.modalBody")}</p>
          <div className="uikit-row uikit-actions">
            <Button variant="secondary" onClick={() => setModal(false)}>{t("uikit.cancel")}</Button>
            <Button onClick={() => setModal(false)}>{t("uikit.confirm")}</Button>
          </div>
        </Modal>
        <Drawer open={drawer} onClose={() => setDrawer(false)} title={t("uikit.drawerTitle")} closeLabel={t("uikit.close")}>
          <p>{t("uikit.modalBody")}</p>
        </Drawer>
        <BottomSheet open={sheet} onClose={() => setSheet(false)} title={t("uikit.sheetTitle")} closeLabel={t("uikit.close")}>
          <Checkbox id="k-f1" label={t("uikit.inStock")} defaultChecked />
          <Checkbox id="k-f2" label="Anker" />
          <div className="uikit-actions"><Button onClick={() => setSheet(false)}>{t("uikit.confirm")}</Button></div>
        </BottomSheet>
      </section>

      <section aria-labelledby="k-feedback" className="uikit-section">
        <h2 id="k-feedback">{t("uikit.feedback")}</h2>
        <div className="uikit-row">
          <Button onClick={() => toast.push({ message: t("uikit.toastOk"), tone: "success" })}>{t("uikit.showToast")}</Button>
          <Button variant="secondary" onClick={() => toast.push({ message: t("uikit.toastErr"), tone: "error" })}>{t("uikit.showErrorToast")}</Button>
        </div>
        <div className="uikit-state-grid">
          <EmptyState title={t("uikit.emptyTitle")} body={t("uikit.emptyBody")} actionLabel={t("uikit.emptyAction")} onAction={() => {}} />
          <ErrorState title={t("uikit.errorTitle")} body={t("uikit.errorBody")} retryLabel={t("uikit.retry")} onRetry={() => {}} />
          <SuccessState title={t("uikit.successTitle")} body={t("uikit.successBody")} />
        </div>
      </section>

      <section aria-labelledby="k-states" className="uikit-section">
        <h2 id="k-states">{t("uikit.states")}</h2>
        <Spinner label={t("uikit.loading")} />
        <div className="uikit-card-grid">
          <ProductCardSkeleton /><ProductCardSkeleton /><ProductCardSkeleton /><ProductCardSkeleton />
        </div>
        <Skeleton variant="text" lines={3} />
      </section>

      <section aria-labelledby="k-pagination" className="uikit-section">
        <h2 id="k-pagination">{t("uikit.pagination")}</h2>
        <Pagination page={page} totalPages={9} onChange={setPage} labels={{ nav: t("uikit.pagination"), previous: t("uikit.previous"), next: t("uikit.next"), page: t("uikit.page") }} />
      </section>
    </div>
  );
}
