"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { motion, useInView } from "motion/react";
import { cn } from "@/lib/utils";

const MOTION = {
  article: motion.article,
  div: motion.div,
  h1: motion.h1,
  h2: motion.h2,
  h3: motion.h3,
  h4: motion.h4,
  h5: motion.h5,
  h6: motion.h6,
  li: motion.li,
  p: motion.p,
  section: motion.section,
  span: motion.span,
};

function cursorGlyph(style) {
  if (style === "block") return "▌";
  if (style === "underscore") return "_";
  return "|";
}

/**
 * Magic UI–style typing animation (MIT).
 * @see https://magicui.design/docs/components/typing-animation
 */
export function TypingAnimation({
  children,
  words,
  className,
  duration = 100,
  typeSpeed,
  deleteSpeed,
  delay = 0,
  pauseDelay = 1000,
  loop = false,
  as: Component = "span",
  startOnView = true,
  showCursor = true,
  blinkCursor = true,
  cursorStyle = "line",
  ...props
}) {
  const MotionComponent = MOTION[Component] || motion.span;
  const [displayedText, setDisplayedText] = useState("");
  const [currentWordIndex, setCurrentWordIndex] = useState(0);
  const [currentCharIndex, setCurrentCharIndex] = useState(0);
  const [phase, setPhase] = useState("typing");
  const elementRef = useRef(null);
  const isInView = useInView(elementRef, { amount: 0.3, once: true });

  const wordsToAnimate = useMemo(
    () => words ?? (children ? [children] : []),
    [words, children],
  );
  const hasMultipleWords = wordsToAnimate.length > 1;
  const typingSpeed = typeSpeed ?? duration;
  const deletingSpeed = deleteSpeed ?? typingSpeed / 2;
  const shouldStart = startOnView ? isInView : true;

  const animationSourceKey = useMemo(
    () => (words ? words.join("\0") : children ?? ""),
    [words, children],
  );
  const [prevSourceKey, setPrevSourceKey] = useState(animationSourceKey);
  if (prevSourceKey !== animationSourceKey) {
    setPrevSourceKey(animationSourceKey);
    setDisplayedText("");
    setCurrentWordIndex(0);
    setCurrentCharIndex(0);
    setPhase("typing");
  }

  useEffect(() => {
    let timeout = null;
    if (!shouldStart || !wordsToAnimate.length) {
      return undefined;
    }
    const timeoutDelay =
      delay > 0 && displayedText === ""
        ? delay
        : phase === "typing"
          ? typingSpeed
          : phase === "deleting"
            ? deletingSpeed
            : pauseDelay;

    timeout = window.setTimeout(() => {
      const currentWord = wordsToAnimate[currentWordIndex] || "";
      const graphemes = Array.from(currentWord);

      if (phase === "typing") {
        if (currentCharIndex < graphemes.length) {
          setDisplayedText(graphemes.slice(0, currentCharIndex + 1).join(""));
          setCurrentCharIndex(currentCharIndex + 1);
        } else if (hasMultipleWords || loop) {
          const isLastWord = currentWordIndex === wordsToAnimate.length - 1;
          if (!isLastWord || loop) setPhase("pause");
        }
        return;
      }
      if (phase === "pause") {
        setPhase("deleting");
        return;
      }
      if (currentCharIndex > 0) {
        setDisplayedText(graphemes.slice(0, currentCharIndex - 1).join(""));
        setCurrentCharIndex(currentCharIndex - 1);
      } else {
        setCurrentWordIndex((currentWordIndex + 1) % wordsToAnimate.length);
        setPhase("typing");
      }
    }, timeoutDelay);

    return () => {
      if (timeout != null) window.clearTimeout(timeout);
    };
  }, [
    shouldStart,
    phase,
    currentCharIndex,
    currentWordIndex,
    displayedText,
    wordsToAnimate,
    hasMultipleWords,
    loop,
    typingSpeed,
    deletingSpeed,
    pauseDelay,
    delay,
  ]);

  const currentWordGraphemes = Array.from(wordsToAnimate[currentWordIndex] || "");
  const isComplete =
    !loop &&
    currentWordIndex === wordsToAnimate.length - 1 &&
    currentCharIndex >= currentWordGraphemes.length &&
    phase !== "deleting";
  const shouldShowCursor =
    showCursor &&
    !isComplete &&
    (hasMultipleWords || loop || currentCharIndex < currentWordGraphemes.length);

  return (
    <MotionComponent ref={elementRef} className={cn("inline-block leading-none", className)} {...props}>
      {displayedText}
      {shouldShowCursor ? (
        <motion.span
          className="inline-block"
          animate={blinkCursor ? { opacity: [1, 0, 1] } : undefined}
          transition={blinkCursor ? { duration: 0.8, repeat: Infinity, ease: "linear" } : undefined}
        >
          {cursorGlyph(cursorStyle)}
        </motion.span>
      ) : null}
    </MotionComponent>
  );
}
