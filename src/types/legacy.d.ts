// Typed facades for legacy Phase 1a/1b JavaScript modules whose runtime types
// TypeScript cannot infer usefully (contexts created with createContext(null)
// in .jsx infer `never`; UI-kit prop types inferred from JS destructuring mark
// optional props as required). The legacy files themselves are NOT modified;
// these declarations only describe their existing, verified contracts.
declare module "*LocaleContext.tsx" {
  import type { ReactNode } from "react";
  export interface LocaleValue {
    locale: string;
    direction: string;
    setLocale: (locale: string) => void;
    toggleLocale: () => void;
    t: (key: string) => string;
  }
  export function LocaleProvider(props: { children: ReactNode }): JSX.Element;
  export function useLocale(): LocaleValue;
}
declare module "*feedback/Toast.tsx" {
  import type { ReactNode } from "react";
  export interface ToastInput { message: string; tone?: string; duration?: number }
  export function ToastProvider(props: { children: ReactNode; closeLabel?: string }): JSX.Element;
  export function useToast(): { push: (toast: ToastInput) => number; dismiss: (id: number) => void };
}
// UI-kit primitives (Phase 1b, .jsx): permissive props matching their runtime API.
declare module "*ui/Button.jsx" { import type { ComponentType } from "react"; export const Button: ComponentType<any>; }
declare module "*ui/Input.tsx" { import type { ComponentType } from "react"; export const Input: ComponentType<any>; }
declare module "*ui/Textarea.tsx" { import type { ComponentType } from "react"; export const Textarea: ComponentType<any>; }
declare module "*ui/Select.tsx" { import type { ComponentType } from "react"; export const Select: ComponentType<any>; }
declare module "*ui/QuantitySelector.tsx" { import type { ComponentType } from "react"; export const QuantitySelector: ComponentType<any>; }
declare module "*ui/Badge.jsx" { import type { ComponentType } from "react"; export const Badge: ComponentType<any>; }
declare module "*ui/Breadcrumb.jsx" { import type { ComponentType } from "react"; export const Breadcrumb: ComponentType<any>; }
declare module "*ui/ImageGallery.jsx" { import type { ComponentType } from "react"; export const ImageGallery: ComponentType<any>; }
declare module "*ui/States.tsx" {
  import type { ComponentType } from "react";
  export const EmptyState: ComponentType<any>;
  export const ErrorState: ComponentType<any>;
  export const SuccessState: ComponentType<any>;
}
declare module "*layout/SearchBar.tsx" { import type { ComponentType } from "react"; export const SearchBar: ComponentType<any>; }
