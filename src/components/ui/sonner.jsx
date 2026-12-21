"use client";
import { useTheme } from "next-themes"
import { Toaster as Sonner } from "sonner"

const Toaster = ({
  ...props
}) => {
  const { theme = "system" } = useTheme()

  return (
    (<Sonner
      theme={theme}
      position="top-right"
      closeButton
      // Viewport must not block the page; only each toast captures pointer.
      className="toaster group !pointer-events-none"
      toastOptions={{
        classNames: {
          toast:
            "group toast pointer-events-auto group-[.toaster]:bg-white group-[.toaster]:text-slate-950 group-[.toaster]:border-slate-200 group-[.toaster]:shadow-lg dark:group-[.toaster]:bg-slate-950 dark:group-[.toaster]:text-slate-50 dark:group-[.toaster]:border-slate-800",
          description: "group-[.toast]:text-slate-500 dark:group-[.toast]:text-slate-400",
          actionButton:
            "group-[.toast]:bg-slate-900 group-[.toast]:text-slate-50 dark:group-[.toast]:bg-slate-50 dark:group-[.toast]:text-slate-900",
          cancelButton:
            "group-[.toast]:bg-slate-100 group-[.toast]:text-slate-500 dark:group-[.toast]:bg-slate-800 dark:group-[.toast]:text-slate-400",
          closeButton:
            "group-[.toast]:pointer-events-auto group-[.toast]:bg-transparent group-[.toast]:border-slate-200 group-[.toast]:text-slate-500 hover:group-[.toast]:bg-slate-100 dark:group-[.toast]:border-slate-700 dark:group-[.toast]:text-slate-400 dark:hover:group-[.toast]:bg-slate-800",
        },
      }}
      {...props} />)
  );
}

export { Toaster }
