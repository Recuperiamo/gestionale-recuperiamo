"use client";

import { useEffect, useRef, useState } from "react";

interface QuizHistoryEntry {
  source: string;
  quizId: number;
}

function readEntry(state: unknown, source: string): QuizHistoryEntry | null {
  if (!state || typeof state !== "object" || !("__quizNavigation" in state)) return null;
  const entry = state.__quizNavigation;
  if (!entry || typeof entry !== "object" || !("source" in entry) || !("quizId" in entry)) return null;
  return entry.source === source && typeof entry.quizId === "number" && Number.isSafeInteger(entry.quizId) && entry.quizId > 0
    ? { source, quizId: entry.quizId }
    : null;
}

export function useQuizNavigation(source: string, onShow?: () => void) {
  const [quizId, setQuizId] = useState<number | null>(null);
  const currentQuiz = useRef<number | null>(null);
  const confirmBack = useRef<(() => boolean) | null>(null);
  const closing = useRef(false);
  const onShowRef = useRef(onShow);
  onShowRef.current = onShow;

  useEffect(() => {
    function sync(state: unknown) {
      const entry = readEntry(state, source);
      if (entry) {
        closing.current = false;
        currentQuiz.current = entry.quizId;
        onShowRef.current?.();
        setQuizId(entry.quizId);
      } else if (currentQuiz.current !== null) {
        if (!closing.current && confirmBack.current && !confirmBack.current()) {
          window.history.forward();
          return;
        }
        closing.current = false;
        currentQuiz.current = null;
        setQuizId(null);
      }
    }

    sync(window.history.state);
    const onPopState = (event: PopStateEvent) => sync(event.state);
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [source]);

  function open(id: number) {
    if (currentQuiz.current !== null) return;
    window.history.pushState({ __quizNavigation: { source, quizId: id } }, "");
    currentQuiz.current = id;
    setQuizId(id);
  }

  function close() {
    if (closing.current) return;
    if (readEntry(window.history.state, source)) {
      closing.current = true;
      window.history.back();
    } else {
      currentQuiz.current = null;
      setQuizId(null);
    }
  }

  return { quizId, open, close, confirmBack };
}

export type QuizNavigation = ReturnType<typeof useQuizNavigation>;
