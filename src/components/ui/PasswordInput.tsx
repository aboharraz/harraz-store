import { useState } from "react";
import type * as React from "react";
import { Eye, EyeOff } from "lucide-react";
import { useLocale } from "../../context/LocaleContext.tsx";
import { Field } from "./Field.tsx";
import "./Field.css";

// Password field with a show/hide control (2026-12-14). Big products let
// people check what they typed before submitting; the toggle is a real
// button (keyboard reachable, aria-pressed) and never changes the value.
interface PasswordInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "type"> {
  id: string;
  label: string;
  required?: boolean;
  hint?: string;
  error?: string;
  /** React 19 passes ref as a normal prop; forwarded to the input. */
  ref?: React.Ref<HTMLInputElement>;
}

export function PasswordInput({ id, label, required, hint, error, ref, ...rest }: PasswordInputProps) {
  const { t } = useLocale();
  const [visible, setVisible] = useState(false);
  return (
    <Field id={id} label={label} required={required} hint={hint} error={error}>
      {({ describedBy, invalid }) => (
        <div className="password-field">
          <input
            id={id}
            ref={ref}
            className="control password-control"
            type={visible ? "text" : "password"}
            dir="ltr"
            aria-describedby={describedBy}
            aria-invalid={invalid || undefined}
            required={required}
            {...rest}
          />
          <button
            type="button"
            className="password-toggle"
            aria-pressed={visible}
            aria-label={t(visible ? "auth.hidePassword" : "auth.showPassword")}
            title={t(visible ? "auth.hidePassword" : "auth.showPassword")}
            onClick={() => setVisible((v) => !v)}
          >
            {visible
              ? <EyeOff size={18} aria-hidden="true" />
              : <Eye size={18} aria-hidden="true" />}
          </button>
        </div>
      )}
    </Field>
  );
}
