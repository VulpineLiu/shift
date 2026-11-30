import {
  forwardRef,
  type ButtonHTMLAttributes,
  type ElementType,
  type HTMLAttributes,
  type InputHTMLAttributes,
  type LabelHTMLAttributes,
  type ReactNode,
  type TextareaHTMLAttributes,
} from "react";
import { Check, Search, X } from "lucide-react";

function cx(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(" ");
}

export type ButtonVariant =
  | "primary"
  | "secondary"
  | "ghost"
  | "quiet"
  | "outline"
  | "danger"
  | "success"
  | "toolbar"
  | "toolbar-primary"
  | "toolbar-danger"
  | "inverse"
  | "glass-dark"
  | "plain"
  | "card"
  | "tab";

export type ButtonSize = "xs" | "sm" | "md" | "lg" | "xl";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  iconOnly?: boolean;
  active?: boolean;
  block?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = "secondary",
    size = "md",
    iconOnly = false,
    active = false,
    block = false,
    className,
    type = "button",
    ...props
  },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={cx(
        "ui-button",
        `ui-button--${variant}`,
        `ui-button--${size}`,
        iconOnly && "ui-button--icon",
        block && "ui-button--block",
        active && "is-active",
        className,
      )}
      data-active={active || undefined}
      {...props}
    />
  );
});

export interface IconButtonProps extends Omit<ButtonProps, "children" | "iconOnly"> {
  label: string;
  children: ReactNode;
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { label, title, variant = "ghost", size = "sm", className, children, ...props },
  ref,
) {
  return (
    <Button
      ref={ref}
      variant={variant}
      size={size}
      iconOnly
      aria-label={label}
      title={title ?? label}
      className={className}
      {...props}
    >
      {children}
    </Button>
  );
});

export type SurfaceVariant =
  | "glass"
  | "solid"
  | "muted"
  | "inset"
  | "danger"
  | "dark"
  | "plain";
export type SurfaceRadius = "sm" | "md" | "lg" | "xl" | "hero";

export interface SurfaceProps extends HTMLAttributes<HTMLDivElement> {
  variant?: SurfaceVariant;
  radius?: SurfaceRadius;
  as?: ElementType;
}

export function Surface({
  variant = "glass",
  radius = "lg",
  as: Component = "div",
  className,
  ...props
}: SurfaceProps) {
  return (
    <Component
      className={cx(
        "ui-surface",
        `ui-surface--${variant}`,
        `ui-surface--radius-${radius}`,
        className,
      )}
      {...props}
    />
  );
}

export interface SectionProps extends HTMLAttributes<HTMLElement> {}

export function Section({ className, ...props }: SectionProps) {
  return <section className={cx("ui-section", className)} {...props} />;
}

export interface SectionTitleProps extends HTMLAttributes<HTMLDivElement> {
  icon?: ReactNode;
  actions?: ReactNode;
}

export function SectionTitle({ icon, actions, children, className, ...props }: SectionTitleProps) {
  return (
    <div className={cx("ui-section-title", className)} {...props}>
      {icon}
      <span className="ui-section-title__copy">{children}</span>
      {actions ? <span className="ui-section-title__actions">{actions}</span> : null}
    </div>
  );
}

export type BadgeTone = "neutral" | "accent" | "success" | "danger" | "warning" | "info";

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
  plain?: boolean;
}

export function Badge({ tone = "neutral", plain = false, className, ...props }: BadgeProps) {
  return (
    <span
      className={cx("ui-badge", `ui-badge--${tone}`, plain && "ui-badge--plain", className)}
      {...props}
    />
  );
}

export type BannerTone = "accent" | "success" | "danger" | "neutral";

export interface BannerProps extends HTMLAttributes<HTMLDivElement> {
  tone?: BannerTone;
  icon?: ReactNode;
  action?: ReactNode;
  compact?: boolean;
  inline?: boolean;
}

export function Banner({
  tone = "accent",
  icon,
  action,
  compact = false,
  inline = false,
  children,
  className,
  ...props
}: BannerProps) {
  return (
    <div
      className={cx(
        "ui-banner",
        `ui-banner--${tone}`,
        compact && "ui-banner--compact",
        inline && "ui-banner--inline",
        className,
      )}
      {...props}
    >
      {icon}
      <span className="ui-banner__copy">{children}</span>
      {action ? <span className="ui-banner__action">{action}</span> : null}
    </div>
  );
}

export interface SwitchRowProps {
  label: ReactNode;
  checked: boolean;
  onChange: (checked: boolean) => void;
  divider?: boolean;
  disabled?: boolean;
  className?: string;
}

export function SwitchRow({
  label,
  checked,
  onChange,
  divider = false,
  disabled = false,
  className,
}: SwitchRowProps) {
  return (
    <div className={cx("ui-switch-row", divider && "ui-switch-row--divider", className)}>
      <span className="ui-switch-row__label">{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        className="ui-switch"
        disabled={disabled}
        onClick={() => onChange(!checked)}
      />
    </div>
  );
}

export interface SegmentedOption<T extends string> {
  value: T;
  label: ReactNode;
}

export interface SegmentedProps<T extends string> {
  value: T;
  options: Array<SegmentedOption<T>>;
  onChange: (value: T) => void;
  ariaLabel: string;
  className?: string;
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
  className,
}: SegmentedProps<T>) {
  return (
    <div className={cx("ui-segmented", className)} role="radiogroup" aria-label={ariaLabel}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={value === option.value}
          className="ui-segmented__item"
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  function Input({ className, ...props }, ref) {
    return <input ref={ref} className={cx("ui-input", className)} {...props} />;
  },
);

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(
  function Textarea({ className, ...props }, ref) {
    return <textarea ref={ref} className={cx("ui-textarea", className)} {...props} />;
  },
);

export interface SearchFieldProps {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  clearLabel: string;
  className?: string;
}

export function SearchField({
  value,
  onChange,
  placeholder,
  clearLabel,
  className,
}: SearchFieldProps) {
  return (
    <label className={cx("ui-search", className)}>
      <Search size={15} />
      <input
        className="ui-search__input"
        value={value}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
      />
      {value ? (
        <IconButton
          label={clearLabel}
          variant="ghost"
          size="xs"
          onClick={() => onChange("")}
        >
          <X size={13} />
        </IconButton>
      ) : null}
    </label>
  );
}

export interface ProgressBarProps {
  value?: number;
  indeterminate?: boolean;
  tone?: "accent" | "success";
  size?: "xs" | "sm" | "md" | "lg";
  label?: ReactNode;
  className?: string;
}

export function ProgressBar({
  value = 0,
  indeterminate = false,
  tone = "accent",
  size = "sm",
  label,
  className,
}: ProgressBarProps) {
  return (
    <div
      className={cx(
        "ui-progress",
        `ui-progress--${size}`,
        `ui-progress--${tone}`,
        indeterminate && "ui-progress--indeterminate",
        className,
      )}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={indeterminate ? undefined : Math.round(value)}
    >
      <span
        className="ui-progress__fill"
        style={indeterminate ? undefined : { width: `${Math.max(0, Math.min(100, value))}%` }}
      />
      {label ? <span className="ui-progress__label">{label}</span> : null}
    </div>
  );
}

export interface EmptyStateProps extends Omit<HTMLAttributes<HTMLDivElement>, "title"> {
  glyph?: ReactNode;
  title?: ReactNode;
}

export function EmptyState({ glyph, title, children, className, ...props }: EmptyStateProps) {
  return (
    <div className={cx("ui-empty", className)} {...props}>
      {glyph ? <span className="ui-empty__glyph">{glyph}</span> : null}
      {title ? <strong className="ui-empty__title">{title}</strong> : null}
      {children ? <p className="ui-empty__copy">{children}</p> : null}
    </div>
  );
}

export interface ToastProps extends HTMLAttributes<HTMLDivElement> {
  tone?: "neutral" | "error";
  size?: "sm" | "md";
}

export function Toast({ tone = "neutral", size = "md", className, ...props }: ToastProps) {
  return (
    <div className={cx("ui-toast", `ui-toast--${tone}`, `ui-toast--${size}`, className)} {...props} />
  );
}

export interface ToolbarProps extends HTMLAttributes<HTMLDivElement> {
  tone?: "light" | "dark";
  variant?: "floating" | "bar";
}

export const Toolbar = forwardRef<HTMLDivElement, ToolbarProps>(function Toolbar(
  { tone = "light", variant = "floating", className, ...props },
  ref,
) {
  return (
    <div
      ref={ref}
      className={cx(
        "ui-toolbar",
        `ui-toolbar--${variant}`,
        tone === "dark" && "ui-toolbar--dark",
        className,
      )}
      {...props}
    />
  );
});

export function ToolbarDivider({ className }: { className?: string }) {
  return <span className={cx("ui-toolbar__divider", className)} aria-hidden="true" />;
}

export function CheckboxMark({ checked }: { checked: boolean }) {
  return (
    <span className="ui-checkbox__box" data-checked={checked || undefined} aria-hidden="true">
      {checked ? <Check size={11} strokeWidth={3} /> : null}
    </span>
  );
}

export interface CheckboxProps
  extends Omit<LabelHTMLAttributes<HTMLLabelElement>, "onChange"> {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}

export const Checkbox = forwardRef<HTMLLabelElement, CheckboxProps>(function Checkbox(
  { checked, onChange, disabled = false, className, children, ...props },
  ref,
) {
  return (
    <label ref={ref} className={cx("ui-checkbox", className)} {...props}>
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={() => onChange(!checked)}
      />
      <CheckboxMark checked={checked} />
      {children}
    </label>
  );
});

export interface KbdProps {
  children: ReactNode;
  tone?: "light" | "dark";
  size?: "sm" | "md";
}

export function Kbd({ children, tone = "light", size = "md" }: KbdProps) {
  return (
    <kbd className={cx("ui-kbd", `ui-kbd--${tone}`, `ui-kbd--${size}`)}>
      {children}
    </kbd>
  );
}

export function Code({ children, className, ...props }: HTMLAttributes<HTMLElement>) {
  return (
    <code className={cx("ui-code", className)} {...props}>
      {children}
    </code>
  );
}
