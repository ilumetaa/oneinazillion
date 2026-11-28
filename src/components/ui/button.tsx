import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Minimal arcade button. The game only ever uses the "arcade" variant,
 * which hands all visual styling to the arcade.css classes (.btn, ...).
 */
export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "arcade" | "default";
  size?: "arcade" | "default";
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = "arcade", size = "arcade", type = "button", ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      className={
        variant === "arcade" && size === "arcade"
          ? cn("arcade-control", className)
          : cn("inline-flex items-center justify-center gap-2 rounded-md text-sm font-medium", className)
      }
      {...props}
    />
  ),
);
Button.displayName = "Button";

export { Button };
