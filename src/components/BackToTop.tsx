import { useEffect, useState } from "react";

export default function BackToTop() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const onScroll = () => setVisible(window.scrollY > 200);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const handleClick = () => {
    const prefersReduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    window.scrollTo({ top: 0, behavior: prefersReduced ? "auto" : "smooth" });
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      aria-label="Yukarı çık"
      title="Yukarı çık"
      aria-hidden={!visible}
      tabIndex={visible ? 0 : -1}
      className={
        `fixed right-[max(1rem,env(safe-area-inset-right))] bottom-[max(1.5rem,env(safe-area-inset-bottom))] z-50 flex cursor-pointer items-center justify-center rounded-full bg-white p-3 text-neutral-900 shadow-[0px_0px_6px_1px_rgba(0,0,0,0.2)] transition-[opacity,transform] duration-200 focus:outline-none focus-visible:ring-4 focus-visible:ring-neutral-900 dark:bg-neutral-800 dark:text-neutral-100 dark:shadow-[0px_0px_6px_1px_rgba(255,255,255,0.3)] dark:focus-visible:ring-white ` +
        (visible
          ? "pointer-events-auto scale-100 opacity-100"
          : "pointer-events-none scale-75 opacity-0")
      }
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-6 w-6"
        aria-hidden="true"
      >
        <path d="M5 15l7-7 7 7" />
      </svg>
    </button>
  );
}
