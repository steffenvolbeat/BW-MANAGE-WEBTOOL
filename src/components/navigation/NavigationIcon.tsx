import type { ComponentType, SVGProps } from "react";

interface Props {
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  size?: number;
  className?: string;
}

/** Explicit SVG dimensions keep navigation icons bounded independently of utility CSS. */
export default function NavigationIcon({ icon: Icon, size = 18, className }: Props) {
  return (
    <Icon
      aria-hidden="true"
      focusable="false"
      width={size}
      height={size}
      className={className}
      style={{
        display: "block",
        width: size,
        height: size,
        minWidth: size,
        maxWidth: size,
        minHeight: size,
        maxHeight: size,
        flex: `0 0 ${size}px`,
      }}
    />
  );
}
