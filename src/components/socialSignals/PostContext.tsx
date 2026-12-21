"use client";

import { useEffect, useMemo, useState, type CSSProperties, type Ref } from "react";
import { createPortal } from "react-dom";

import {
  postTextSegments,
  quoteContext,
  replyLabel,
  sourceImageUrls,
} from "@/lib/centaur/postContext";
import { sourceText } from "@/lib/centaur/sourceText";
import { cn } from "@/lib/utils";
import type { FeedItem } from "@/components/socialSignals/SocialSignalCard";

type PostContextVariant = "grid" | "pin" | "rail";

function stopCardEvent(event: { stopPropagation: () => void; preventDefault?: () => void }) {
  event.stopPropagation();
}

function PostLink({
  href,
  label,
  className,
}: {
  href: string;
  label: string;
  className?: string;
}) {
  if (!href) {
    return <span className={className}>{label}</span>;
  }
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className={cn("underline-offset-2 hover:underline", className)}
      onClick={stopCardEvent}
      onKeyDown={stopCardEvent}
      data-post-link=""
    >
      {label}
    </a>
  );
}

export function PostContext({
  source,
  variant,
  expanded = true,
  collapsedText = "",
  textClassName,
  textStyle,
  textRef,
}: {
  source: FeedItem["source"];
  variant: PostContextVariant;
  expanded?: boolean;
  collapsedText?: string;
  textClassName?: string;
  textStyle?: CSSProperties;
  textRef?: Ref<HTMLDivElement>;
}) {
  const images = useMemo(() => sourceImageUrls(source), [source]);
  const [loaded, setLoaded] = useState<string[]>([]);
  const [failed, setFailed] = useState<string[]>([]);
  const [fullSrc, setFullSrc] = useState("");
  const reply = replyLabel(source);
  const quote = quoteContext(source);
  const segments = useMemo(
    () => (collapsedText ? [{ type: "text", text: collapsedText }] : postTextSegments(source, { loaded, failed })),
    [collapsedText, source, loaded, failed],
  );
  const showImages = images.length > 0 && (variant !== "rail" || expanded);
  const showChip = variant === "rail" && images.length > 0 && !expanded;
  const frameClass =
    variant === "pin"
      ? "h-16"
      : variant === "rail"
        ? "h-20"
        : "h-auto";
  const tone =
    variant === "grid"
      ? "text-[#1c1916] dark:text-[#f7f3ee]"
      : "text-[#17212E] dark:text-[#E6EDF5]";
  const muted =
    variant === "grid"
      ? "text-[#6f675e] dark:text-[#9a9288]"
      : "text-[#526174] dark:text-[#A7B4C4]";

  useEffect(() => {
    setLoaded([]);
    setFailed([]);
    setFullSrc("");
  }, [source]);

  useEffect(() => {
    if (!fullSrc) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setFullSrc("");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [fullSrc]);

  const markLoaded = (url: string) => {
    setLoaded((current) => (current.includes(url) ? current : [...current, url]));
  };
  const markFailed = (url: string) => {
    setFailed((current) => (current.includes(url) ? current : [...current, url]));
  };

  const openFull = (url: string) => {
    setFullSrc(url);
  };

  return (
    <div className={cn("min-w-0", variant === "grid" && "flex shrink-0 flex-col")} data-post-context={variant}>
      {images.map((url) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={`probe-${url}`}
          src={url}
          alt=""
          className="hidden"
          onLoad={() => markLoaded(url)}
          onError={() => markFailed(url)}
        />
      ))}
      {reply ? (
        <p className={cn("mb-1 text-[11px] leading-4", muted)} data-post-reply="">
          {reply}
        </p>
      ) : null}
      <div ref={textRef} className={cn("whitespace-pre-wrap break-words", tone, textClassName)} style={textStyle} data-post-text="">
        {segments.length ? (
          segments.map((segment, index) => {
            if (segment.type === "text") return <span key={`t-${index}`}>{segment.text}</span>;
            if (segment.type === "hidden") return null;
            if (segment.type === "link") {
              return (
                <PostLink
                  key={`l-${index}`}
                  href={segment.href || ""}
                  label={segment.label || segment.url || ""}
                  className={tone}
                />
              );
            }
            return null;
          })
        ) : (
          <span>{sourceText(source?.text) || "Source text is unavailable."}</span>
        )}
      </div>
      {quote ? (
        <div
          className={cn(
            "mt-2 rounded-md border px-2 py-1.5",
            variant === "grid"
              ? "shrink-0 border-[#e4ddd4] bg-[#f7f4ef] dark:border-[#2c2824] dark:bg-[#161310]"
              : "border-[#D6DEE7] bg-[#F8FAFC] dark:border-[#2B3746] dark:bg-[#202A36]",
          )}
          data-post-quote={quote.available ? "available" : "unavailable"}
        >
          <p className={cn("text-[10px] font-medium uppercase tracking-[0.06em]", muted)}>Quoted post</p>
          {quote.available ? (
            <>
              <p className={cn("mt-0.5 truncate text-[12px] font-medium", tone)} data-post-quote-author="">
                {quote.author}
                {quote.handle ? <span className={cn("ml-1 font-normal", muted)}>@{quote.handle}</span> : null}
              </p>
              {quote.excerpt ? (
                <p
                  className={cn(
                    "mt-0.5 text-[12px] leading-4",
                    variant === "grid" ? "whitespace-pre-wrap break-words" : "line-clamp-2",
                    muted,
                  )}
                  data-post-quote-excerpt=""
                >
                  {quote.excerpt}
                </p>
              ) : null}
            </>
          ) : (
            <p className={cn("mt-0.5 text-[12px] leading-4", muted)} data-post-quote-unavailable="">
              Quoted post unavailable
            </p>
          )}
          {quote.permalink ? (
            <PostLink
              href={quote.permalink}
              label="View quoted post"
              className={cn("mt-1 inline-block text-[11px] font-medium", tone)}
            />
          ) : null}
        </div>
      ) : null}
      {showChip ? (
        <span
          className={cn(
            "mt-1 inline-flex h-5 items-center rounded-full border px-2 text-[10px] font-medium",
            "border-[#D6DEE7] text-[#526174] dark:border-[#2B3746] dark:text-[#A7B4C4]",
          )}
          data-post-image-chip=""
        >
          Image
        </span>
      ) : null}
      {showImages ? (
        <div className={cn("mt-2 flex items-end gap-1.5", variant === "grid" && "shrink-0")} data-post-media="">
          <button
            type="button"
            className={cn("relative block w-full overflow-hidden rounded-md bg-[#f3efe8] dark:bg-[#161310]", frameClass)}
            onClick={(event) => {
              stopCardEvent(event);
              event.preventDefault();
              openFull(images[0]);
            }}
            onKeyDown={stopCardEvent}
            data-post-image=""
            aria-label="Open post image"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={images[0]}
              alt=""
              className={variant === "grid" ? "h-auto w-full object-contain" : "h-full w-full object-contain"}
              onLoad={() => markLoaded(images[0])}
              onError={() => markFailed(images[0])}
            />
          </button>
          {images.length > 1 ? (
            <span className={cn("shrink-0 pb-1 text-[11px] font-medium", muted)} data-post-image-more="">
              {`+${images.length - 1}`}
            </span>
          ) : null}
        </div>
      ) : null}
      {fullSrc && typeof document !== "undefined"
        ? createPortal(
            <div
              className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-4"
              data-post-image-full=""
              onClick={(event) => {
                stopCardEvent(event);
                setFullSrc("");
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={fullSrc}
                alt=""
                className="max-h-full max-w-full object-contain"
                onClick={stopCardEvent}
              />
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}