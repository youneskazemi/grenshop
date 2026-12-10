export function BrandLogo({
  variant = "dark-bg",
  size = "md",
}: {
  variant?: "dark-bg" | "light-bg";
  size?: "sm" | "md";
}) {
  const iconSize = size === "sm" ? 28 : 34;
  const textSize = size === "sm" ? "text-lg" : "text-xl";
  const primaryText =
    variant === "dark-bg" ? "text-white" : "text-[#111827] dark:text-white";

  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      <svg
        width={iconSize}
        height={iconSize}
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <path
          d="M20 2.5L35 11.2V16.8L29 13.4L20 8.2L10.5 13.7V26.3L20 31.8L29.5 26.3V22.4H21.2V17.4H35V28.8L20 37.5L5 28.8V11.2L20 2.5Z"
          fill="#8B5CF6"
        />
      </svg>
      <span
        className={`font-display font-bold tracking-tight ${textSize} leading-none`}
      >
        <span className={primaryText}>Gren</span>
        <span className="text-[#8B5CF6]">Shop</span>
      </span>
    </span>
  );
}
