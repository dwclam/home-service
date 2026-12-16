import React from 'react'
import { AlertCircle } from 'lucide-react'

export const FormField = ({
  label,
  labelAction,
  htmlFor,
  required = false,
  error = '',
  className = '',
  children,
}) => {
  const hasError = Boolean(error)
  const errorId = htmlFor ? `${htmlFor}-error` : undefined
  const fieldLabel = label && (
    <label
      htmlFor={htmlFor}
      className="block mb-1.5 text-sm font-medium text-ink font-sans select-none"
    >
      {label}
      {required && (
        <span className="text-red-500 ml-1 font-semibold" aria-hidden="true">
          *
        </span>
      )}
    </label>
  )

  return (
    <div className={`w-full flex flex-col ${className}`.trim()}>
      {labelAction ? (
        <div className="flex items-baseline justify-between gap-2">
          {fieldLabel}
          {labelAction}
        </div>
      ) : fieldLabel}

      {React.isValidElement(children)
        ? React.cloneElement(children, {
            id: children.props.id || htmlFor,
            ...(typeof children.type !== 'string'
              ? { error: children.props.error ?? hasError }
              : {}),
            'aria-invalid': hasError ? 'true' : undefined,
            'aria-describedby':
              hasError && errorId
                ? errorId
                : children.props['aria-describedby'],
          })
        : children}

      {hasError && (
        <p
          id={errorId}
          role="alert"
          className="text-xs text-red-500 font-sans mt-1.5 flex items-center gap-1.5 leading-tight"
        >
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{error}</span>
        </p>
      )}
    </div>
  )
}

export default FormField
