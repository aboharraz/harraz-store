import type * as React from "react";
import type { ReactNode } from "react";
import { Field } from "./Field.tsx";
interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> { id: string; label: string; required?: boolean; hint?: string; error?: string; children?: ReactNode }
export function Select({ id, label, required, hint, error, children, ...rest }: SelectProps) {
  return (
    <Field id={id} label={label} required={required} hint={hint} error={error}>
      {({ describedBy, invalid }) => (<select id={id} className="control" aria-describedby={describedBy} aria-invalid={invalid || undefined} required={required} {...rest}>{children}</select>)}
    </Field>
  );
}
