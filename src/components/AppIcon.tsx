type Props = {
  size?: number;
  className?: string;
  decorative?: boolean;
  title?: string;
};

export function AppIcon({ size = 32, className, decorative = false, title = "棋譜帳" }: Props) {
  return (
    <img
      src="/app-icon.png"
      srcSet="/app-icon.png 128w, /app-icon-256.png 256w, /app-icon-512.png 512w"
      sizes={`${size}px`}
      width={size}
      height={size}
      decoding="async"
      draggable={false}
      className={className}
      {...(decorative ? { alt: "", "aria-hidden": true } : { alt: title })}
    />
  );
}
