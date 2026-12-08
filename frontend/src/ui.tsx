import { cva, type VariantProps } from "class-variance-authority";
import { clsx, type ClassValue } from "clsx";
import type { ComponentProps } from "react";
import { twMerge } from "tailwind-merge";

function cn(...values: ClassValue[]) {
  return twMerge(clsx(values));
}

// Local shadcn/ui-style primitives with Shortwave's tokens and native semantics.
const buttonVariants = cva("sw-button", {
  variants: {
    variant: { primary: "sw-button-primary", outline: "sw-button-outline" },
    size: { default: "", icon: "sw-button-icon" },
  },
  defaultVariants: { variant: "primary", size: "default" },
});

type ButtonVariants = VariantProps<typeof buttonVariants>;

export function Button({ variant, size, className, type = "button", ...props }: ComponentProps<"button"> & ButtonVariants) {
  return <button type={type} className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}

export function ButtonLink({ variant, size, className, ...props }: ComponentProps<"a"> & ButtonVariants) {
  return <a className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input className={cn("sw-input", className)} {...props} />;
}

export function Card({ className, ...props }: ComponentProps<"section">) {
  return <section className={cn("sw-card", className)} {...props} />;
}
