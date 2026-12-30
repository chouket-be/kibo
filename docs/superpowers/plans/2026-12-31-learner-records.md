# Learner Records (lot 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans.

**Goal:** the audio and the summary of a chapter are written from what the student did in the application.

**Architecture:** the window sends the records of one chapter with the request; the engine reads them instead of its own
copy of the progress, which the window never writes.

**Spec:** `docs/superpowers/specs/2026-12-31-student-follow-up-design.md`, lot 1. Stacked on `feat/text-style` (PR 60).

## Global Constraints

- The window never writes the engine's progress.
- Without records (older window), requests behave as before.
- A student who has not started a chapter gets the same summary request and cache stamp as before.
- No new dependency.

## Review Focus

- Summaries already written: kept for a chapter never worked on.
- A correction or "forget" of the student: respected by audio and summary.
- A damaged `learner` field: ignored, never an error.
- The Drive export: a summary with a longer stamp is not reported as outdated.
- A fresh start in the engine: older log lines stay ignored.

### Task 1: The engine reads the records it is sent

**Files:** `sprint/server/{learner,audio,coach,prompts,api}.ts`, test `sprint/scripts/records.test.ts`

**Produces:** `interface Sent { level: number; started: boolean; state: Partial<StudyPersistedState> }`,
`readSent(raw: unknown): Sent | undefined`, `profileFor(store, ch, sent?, feedback?, now?): Profile`,
`coach.summary(ref, sent?)`, `audio.status(ref, sent?)`, `audio.start(ref, sent?)`, `POST /api/audio/status`.

- [ ] Failing tests, run, implement, run, commit.

### Task 2: The window sends them

**Files:** create `src/engine/records.ts`; modify `src/engine/{ForYou,Listen}.tsx`; test `scripts/test-engine.ts`

**Produces:** `learnerRecords(chapter: Chapter, state: StudyPersistedState, now: number): Sent`

- [ ] Failing test, run, implement, run, commit.
