import type * as React from "react";
import { Field } from "./Field.tsx";
interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> { id: string; label: string; required?: boolean; hint?: string; error?: string }
export function Input({ id, label, required, hint, error, ...rest }: InputProps) {
  return (
    <Field id={id} label={label} required={required} hint={hint} error={error}>
      {({ describedBy, invalid }) => (<input id={id} className="control" aria-describedby={describedBy} aria-invalid={invalid || undefined} required={required} {...rest} />)}
    </Field>
  );
}
