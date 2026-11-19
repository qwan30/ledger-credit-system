import {
  cloneElement,
  isValidElement,
  type ButtonHTMLAttributes,
  type ReactElement,
  type ReactNode,
} from "react";

import { cn } from "@/lib/utils";

type ButtonVariant = "primary" | "secondary" | "ghost";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  asChild?: boolean;
  children: ReactNode;
  variant?: ButtonVariant;
}

const variantClasses: Record<ButtonVariant, string> = {
  primary: "bg-accent text-on-accent hover:opacity-90",
  secondary: "border border-line-strong bg-card text-ink hover:bg-soft",
  ghost: "bg-transparent text-ink-2 hover:bg-soft hover:text-ink",
};

export function Button({
  asChild = false,
  children,
  className,
  type = "button",
  variant = "primary",
  ...props
}: ButtonProps) {
  const classes = cn(
    "tactile-control inline-flex min-h-10 items-center justify-center rounded-lg px-4 text-xs font-medium sm:text-sm disabled:opacity-50",
    variantClasses[variant],
    className,
  );

  if (asChild) {
    if (!isValidElement(children)) {
      throw new Error(
        "Button with asChild expects a single React element child.",
      );
    }

    const child = children as ReactElement<{ className?: string }>;

    return cloneElement(child, {
      className: cn(classes, child.props.className),
    });
  }

  return (
    <button className={classes} type={type} {...props}>
      {children}
    </button>
  );
}
