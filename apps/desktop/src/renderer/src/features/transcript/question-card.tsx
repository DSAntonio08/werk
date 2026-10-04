import { describeAnswer, describeQuestions, type Question, type QuestionAnswer } from "@rokura/protocol";
import { CircleHelpIcon } from "lucide-react";
import { type KeyboardEvent, type ReactNode, useEffect, useId, useRef, useState } from "react";
import { CheckIcon, PencilIcon, SpinnerIcon, XIcon } from "@/components/icons";
import {
  Kbd,
  ProposalActions,
  ProposalBody,
  ProposalFrame,
  ProposalHeader,
  ProposalNote,
} from "@/components/proposal-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import type { ApprovalItem } from "./group-items";
import type { Answer } from "./transcript-reducer";

/** What the user has filled in for one question so far. */
type Draft = { choices: string[]; text: string; yes?: boolean };

const initialDraft = (q: Question): Draft => ({ choices: [], text: q.type === "text" ? (q.default ?? "") : "" });

function toAnswer(q: Question, d: Draft): QuestionAnswer | null {
  if (q.type === "confirm") return d.yes === undefined ? null : { yes: d.yes };
  if (q.type === "text") return d.text.trim() ? { text: d.text } : null;
  const text = d.text.trim();
  if (d.choices.length === 0 && !text) return null;
  return { ...(d.choices.length ? { choices: d.choices } : {}), ...(text ? { text } : {}) };
}

/** Questions the agent asked: a form while waiting, then the answers given, left in place. */
export function QuestionCard({ item, onAnswer }: { item: ApprovalItem; onAnswer: Answer }) {
  const { action } = item;
  if (action.kind !== "question") return null;
  if (item.status === "rejected") {
    return <ProposalNote icon={<XIcon size={12} />}>Not answered: {describeQuestions(action.questions)}</ProposalNote>;
  }
  if (item.status === "approved") {
    if (action.skipped || !action.answers) {
      return <ProposalNote icon={<XIcon size={12} />}>Skipped: {describeQuestions(action.questions)}</ProposalNote>;
    }
    return <Answered questions={action.questions} answers={action.answers} />;
  }
  return <Pending item={item} questions={action.questions} onAnswer={onAnswer} />;
}

function Pending({ item, questions, onAnswer }: { item: ApprovalItem; questions: Question[]; onAnswer: Answer }) {
  const [drafts, setDrafts] = useState<Draft[]>(() => questions.map(initialDraft));
  const [busy, setBusy] = useState(false);
  const answers = questions.map((q, i) => toAnswer(q, drafts[i]!));
  const ready = answers.every((a) => a !== null);
  const left = answers.filter((a) => a === null).length;

  const update = (i: number, change: Partial<Draft>) =>
    setDrafts((ds) => ds.map((d, j) => (j === i ? { ...d, ...change } : d)));
  const respond = async (skipped: boolean) => {
    if (busy || (!skipped && !ready)) return;
    setBusy(true);
    const revised = { kind: "question" as const, questions, ...(skipped ? { skipped: true } : { answers }) };
    await onAnswer(item.id, true, undefined, revised).catch(() => setBusy(false));
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      void respond(false);
    }
  };

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: catches ⌘↵ from the fields inside
    <div onKeyDown={onKeyDown}>
      <ProposalFrame>
        <ProposalBody className="gap-5 py-4">
          {questions.map((q, i) => (
            <QuestionField
              // biome-ignore lint/suspicious/noArrayIndexKey: the questions never change
              key={i}
              question={q}
              eyebrow={questions.length === 1 ? "A question for you" : `Question ${i + 1} of ${questions.length}`}
              icon={
                questions.length === 1 ? (
                  <CircleHelpIcon size={14} />
                ) : answers[i] ? (
                  <CheckIcon size={12} />
                ) : (
                  <span className="text-[11px] font-semibold tabular-nums">{i + 1}</span>
                )
              }
              draft={drafts[i]!}
              disabled={busy}
              autoFocus={i === 0}
              onChange={(change) => update(i, change)}
              onSubmit={() => void respond(false)}
            />
          ))}
        </ProposalBody>
        <ProposalActions
          leading={
            <span className="flex items-center gap-1.5 type-caption text-muted-ink [--text-caption-size:11px]">
              {ready ? (
                <>
                  <Kbd>⌘</Kbd>
                  <Kbd>↵</Kbd>
                  <span>to send</span>
                </>
              ) : questions.length > 1 ? (
                `${left} of ${questions.length} left to answer`
              ) : null}
            </span>
          }
        >
          <Button
            size="sm"
            variant="ghost"
            className="text-muted-ink"
            onClick={() => void respond(true)}
            disabled={busy}
          >
            Skip
          </Button>
          <Button size="sm" onClick={() => void respond(false)} disabled={busy || !ready}>
            {busy && <SpinnerIcon size={13} />}
            {questions.length === 1 ? "Answer" : "Send answers"}
          </Button>
        </ProposalActions>
      </ProposalFrame>
    </div>
  );
}

/** Whether a key press came from somewhere the user types. */
const fromTextField = (e: KeyboardEvent) => {
  const t = e.target as HTMLElement;
  return t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable;
};

function QuestionField({
  question: q,
  eyebrow,
  icon,
  draft,
  disabled,
  autoFocus,
  onChange,
  onSubmit,
}: {
  question: Question;
  eyebrow: string;
  icon: ReactNode;
  draft: Draft;
  disabled: boolean;
  autoFocus: boolean;
  onChange: (change: Partial<Draft>) => void;
  onSubmit: () => void;
}) {
  const submitOnEnter = (e: KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey && !e.metaKey && !e.ctrlKey) {
      e.preventDefault();
      onSubmit();
    }
  };

  // Choices and yes/no share one list of rows, picked by click or by number key.
  const rows: { label: string; description?: string; recommended?: boolean; selected: boolean; pick: () => void }[] =
    q.type === "choice"
      ? (q.options ?? []).map((o) => {
          const selected = draft.choices.includes(o.label);
          return {
            label: o.label,
            description: o.description,
            recommended: o.label === q.recommended,
            selected,
            pick: () =>
              q.multiple
                ? onChange({
                    choices: selected ? draft.choices.filter((c) => c !== o.label) : [...draft.choices, o.label],
                  })
                : onChange({ choices: [o.label], text: "" }),
          };
        })
      : q.type === "confirm"
        ? [true, false].map((yes) => ({
            label: q.labels ? q.labels[yes ? 0 : 1] : yes ? "Yes" : "No",
            selected: draft.yes === yes,
            pick: () => onChange({ yes }),
          }))
        : [];
  const numbered = rows.length > 1 && rows.length <= 9;

  const pickByNumber = (e: KeyboardEvent) => {
    if (!numbered || disabled || fromTextField(e) || e.metaKey || e.ctrlKey || e.altKey) return;
    const n = Number(e.key);
    if (Number.isInteger(n) && n >= 1 && n <= rows.length) {
      e.preventDefault();
      rows[n - 1]!.pick();
    }
  };

  const typed = q.type === "choice" && draft.text.trim().length > 0;
  const otherId = useId();
  const firstRow = useRef<HTMLButtonElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: focus once, when the card appears
  useEffect(() => {
    if (autoFocus && q.type === "confirm") firstRow.current?.focus();
  }, []);

  return (
    <fieldset className="flex min-w-0 flex-col gap-3" disabled={disabled}>
      <legend className="sr-only">{q.prompt}</legend>
      <div aria-hidden>
        <ProposalHeader
          icon={icon}
          eyebrow={q.type === "choice" && q.multiple ? `${eyebrow} · Pick any` : eyebrow}
          title={<span className="whitespace-pre-wrap">{q.prompt}</span>}
        />
      </div>

      <div className="sm:pl-[34px]">
        {rows.length > 0 && (
          // No box of its own: the card already frames it, and each row's hover and selected tint show its extent.
          // Pulled out by the rows' padding so the marks line up with the question above.
          // biome-ignore lint/a11y/noStaticElementInteractions: number keys pick a row while one has focus
          <div onKeyDown={pickByNumber} className="-mx-3 flex flex-col gap-0.5">
            {rows.map((row, i) => (
              <button
                key={row.label}
                type="button"
                aria-pressed={row.selected}
                onClick={row.pick}
                ref={i === 0 ? firstRow : undefined}
                className={cn(
                  "group/row flex w-full items-start gap-3 rounded-(--radius-control) px-3 py-2.5 text-left outline-none transition-colors duration-(--duration-fast) hover:bg-surface-soft focus-visible:bg-surface-soft focus-visible:shadow-[inset_2px_0_0_var(--color-ink)]",
                  row.selected &&
                    "bg-[color-mix(in_srgb,var(--color-attention)_14%,var(--color-surface))] hover:bg-[color-mix(in_srgb,var(--color-attention)_20%,var(--color-surface))]",
                )}
              >
                <Mark selected={row.selected} round={!(q.type === "choice" && q.multiple)} />
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 type-small font-medium text-ink">
                    {row.label}
                    {row.recommended && (
                      <span className="inline-flex h-[18px] items-center rounded-full bg-success-soft px-1.5 text-[10.5px] font-medium text-success-ink">
                        Recommended
                      </span>
                    )}
                  </span>
                  {row.description && (
                    <span className="type-caption text-muted-ink leading-snug">{row.description}</span>
                  )}
                </span>
              </button>
            ))}
            {q.type === "choice" && (
              <label
                htmlFor={otherId}
                className={cn(
                  "flex cursor-text items-center gap-3 rounded-(--radius-control) px-3 py-2 transition-colors duration-(--duration-fast) focus-within:bg-surface-soft hover:bg-surface-soft",
                  typed && "bg-[color-mix(in_srgb,var(--color-attention)_14%,var(--color-surface))]",
                )}
              >
                <span className="inline-flex size-4 shrink-0 items-center justify-center text-muted-ink">
                  <PencilIcon size={12} />
                </span>
                <span className="sr-only">Your own answer</span>
                <Input
                  id={otherId}
                  value={draft.text}
                  placeholder={q.multiple ? "Anything else? Type it here…" : "Something else…"}
                  onChange={(e) =>
                    onChange(q.multiple ? { text: e.target.value } : { text: e.target.value, choices: [] })
                  }
                  onKeyDown={submitOnEnter}
                  className="h-6 rounded-none border-0 bg-transparent px-0 py-0 shadow-none focus-visible:ring-0 dark:bg-transparent"
                />
              </label>
            )}
          </div>
        )}

        {q.type === "text" &&
          (q.multiline ? (
            <Textarea
              value={draft.text}
              placeholder={q.placeholder ?? "Type your answer…"}
              onChange={(e) => onChange({ text: e.target.value })}
              autoFocus={autoFocus}
              className="min-h-24 bg-surface"
            />
          ) : (
            <Input
              value={draft.text}
              placeholder={q.placeholder ?? "Type your answer…"}
              onChange={(e) => onChange({ text: e.target.value })}
              onKeyDown={submitOnEnter}
              autoFocus={autoFocus}
              className="h-9 bg-surface"
            />
          ))}
      </div>
    </fieldset>
  );
}

/** A radio dot or checkbox tick. */
function Mark({ selected, round }: { selected: boolean; round: boolean }) {
  return (
    <span
      className={cn(
        "mt-0.5 inline-flex size-4 shrink-0 items-center justify-center border transition-colors duration-(--duration-fast)",
        round ? "rounded-full" : "rounded-[4px]",
        selected
          ? "border-ink bg-ink text-canvas"
          : "border-[color-mix(in_srgb,var(--color-ink)_28%,transparent)] bg-surface group-hover/row:border-[color-mix(in_srgb,var(--color-ink)_50%,transparent)]",
      )}
    >
      {selected && (round ? <span className="size-1.5 rounded-full bg-canvas" /> : <CheckIcon size={10} />)}
    </span>
  );
}

/**
 * Answered questions stay a card, settled: the same frame, icon and "asked you" label as while it waited, so it
 * reads as something the agent explicitly stopped to ask; the answer sits under it, tinted like a picked option.
 */
function Answered({ questions, answers }: { questions: Question[]; answers: (QuestionAnswer | null)[] }) {
  return (
    <ProposalFrame settled>
      <ProposalBody className="gap-4">
        {questions.map((q, i) => {
          const answer = describeAnswer(q, answers[i]);
          return (
            // biome-ignore lint/suspicious/noArrayIndexKey: the questions never change
            <div key={i} className="flex min-w-0 flex-col gap-2">
              <ProposalHeader
                icon={<CircleHelpIcon size={14} />}
                eyebrow={questions.length === 1 ? "The agent asked you" : `Question ${i + 1} of ${questions.length}`}
                title={<span className="whitespace-pre-wrap">{q.prompt}</span>}
              />
              <div className="sm:pl-[34px]">
                <div
                  className={cn(
                    "flex items-start gap-2 rounded-(--radius-control) px-3 py-2 type-small",
                    answer
                      ? "bg-[color-mix(in_srgb,var(--color-attention)_14%,var(--color-surface))] text-ink"
                      : "border border-dashed border-hairline text-muted-soft",
                  )}
                >
                  <span className="inline-flex h-[1lh] shrink-0 items-center">
                    {answer ? <CheckIcon size={12} /> : <XIcon size={12} />}
                  </span>
                  <span className="min-w-0 whitespace-pre-wrap wrap-break-word">
                    {answer ? (
                      <>
                        <span className="sr-only">You answered: </span>
                        {answer}
                      </>
                    ) : (
                      "No answer"
                    )}
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </ProposalBody>
    </ProposalFrame>
  );
}
