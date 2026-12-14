"use client";

import * as React from "react";
import { motion, useReducedMotion, type HTMLMotionProps } from "framer-motion";
import { cn } from "@/lib/utils";

type FeatureColor = "orange" | "purple" | "blue";

const colorVariants: Record<FeatureColor, React.CSSProperties> = {
  orange: {
    "--feature-color": "hsl(35 91% 55%)",
    "--feature-color-light": "hsl(41 100% 85%)",
    "--feature-color-dark": "hsl(24 98% 98%)",
  } as React.CSSProperties,
  purple: {
    "--feature-color": "hsl(262 85% 60%)",
    "--feature-color-light": "hsl(261 100% 87%)",
    "--feature-color-dark": "hsl(264 100% 98%)",
  } as React.CSSProperties,
  blue: {
    "--feature-color": "hsl(211 100% 60%)",
    "--feature-color-light": "hsl(210 100% 83%)",
    "--feature-color-dark": "hsl(216 100% 98%)",
  } as React.CSSProperties,
};

export interface AnimatedFeatureCardProps extends Omit<HTMLMotionProps<"article">, "children"> {
  color: FeatureColor;
  children?: React.ReactNode;
}

const AnimatedFeatureCard = React.forwardRef<HTMLElement, AnimatedFeatureCardProps>(
  ({ className, color, children, style, ...props }, ref) => {
    const reduceMotion = useReducedMotion();

    return (
      <motion.article
        ref={ref}
        {...props}
        style={{ ...colorVariants[color], ...style }}
        className={cn("rml-animated-feature-card relative isolate overflow-hidden", className)}
        initial={false}
        whileHover={reduceMotion ? undefined : {
          y: -8,
          boxShadow: "0 20px 25px -5px rgba(0,0,0,.12), 0 10px 10px -5px rgba(0,0,0,.05)",
        }}
        transition={{ type: "spring", stiffness: 200, damping: 15 }}
      >
        <div className="rml-feature-card-glow" aria-hidden="true" />
        <div className="rml-feature-card-content">{children}</div>
      </motion.article>
    );
  }
);

AnimatedFeatureCard.displayName = "AnimatedFeatureCard";

export { AnimatedFeatureCard };
