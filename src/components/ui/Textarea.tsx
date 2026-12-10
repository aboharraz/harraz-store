import type * as React from "react";
import { Field } from "./Field.tsx";
interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> { id: string; label: string; required?: boolean; hint?: string; error?: string }
export function Textarea({ id, label, required, hint, error, ...rest }: TextareaProps) {
  return (
    <Field id={id} label={label} required={required} hint={hint} error={error}>
      {({ describedBy, invalid }) => (<textarea id={id} className="control" aria-describedby={describedBy} aria-invalid={invalid || undefined} required={required} {...rest} />)}
    </Field>
  );
}
