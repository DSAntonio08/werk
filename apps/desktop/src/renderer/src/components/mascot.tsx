/**
 * Rokura's mascot and logo: a round little white spirit with soft ears, made of
 * a few simple shapes so it reads the same as a 16px icon or a large illustration.
 * The static artwork is also kept in `assets/logo.svg`; keep the two in sync.
 */
const BODY = "#ffffff";
const SHADE = "#e9e4f2";
const BLUSH = "#cbb6ff";
const INK = "#2b2622";
/** A soft, warm outline instead of a hard black one. */
const OUTLINE = "#8a8094";

/** Round body with two soft ear nubs on top. */
const BODY_PATH =
  "M19.5 19 C15.5 15.5 13.5 10 16.2 7.4 C19 4.8 24.6 9.4 28.3 14.4 Q32 13.4 35.7 14.4 C39.4 9.4 45 4.8 47.8 7.4 C50.5 10 48.5 15.5 44.5 19 C53 25 56 34 56 43 C56 54 46 59 32 59 C18 59 8 54 8 43 C8 34 11 25 19 19 Z";

/**
 * The mascot's moods. Only the eyes, brows and mouth change, so it's always recognisably the same character.
 * - default: the everyday face.
 * - sleepy: closed eyes, for quiet, empty places.
 * - worried: raised brows and a small frown, for errors.
 * - thinking: eyes glancing up and around, for while the agent works.
 */
export type MascotExpression = "default" | "sleepy" | "worried" | "thinking";

const FACE_STROKE = { fill: "none", stroke: INK, strokeWidth: 1.4, strokeLinecap: "round" } as const;

function OpenEyes({ animated }: { animated: boolean }) {
  return (
    <g
      className={animated ? "animate-[mascot-blink_5s_ease-in-out_infinite]" : undefined}
      style={{ transformOrigin: "32px 35px", transformBox: "view-box" }}
    >
      <ellipse cx="25" cy="35" rx="2.4" ry="3" fill={INK} />
      <ellipse cx="39" cy="35" rx="2.4" ry="3" fill={INK} />
      <circle cx="25.8" cy="34" r="0.9" fill={BODY} />
      <circle cx="39.8" cy="34" r="0.9" fill={BODY} />
    </g>
  );
}

function Face({ expression, animated }: { expression: MascotExpression; animated: boolean }) {
  switch (expression) {
    case "sleepy":
      return (
        <>
          {/* Closed eyes, curving down, and a relaxed little smile */}
          <path d="M22.5 35 Q25 37.2 27.5 35 M36.5 35 Q39 37.2 41.5 35" {...FACE_STROKE} strokeWidth={1.6} />
          <path d="M30.6 40 Q32 41.3 33.4 40" {...FACE_STROKE} />
        </>
      );
    case "thinking":
      return (
        <>
          {/* Eyes looking up and to the side, drifting slowly as if mulling it over */}
          <g
            className={animated ? "animate-[mascot-glance_3s_ease-in-out_infinite]" : undefined}
            transform="translate(1.4 -1.2)"
          >
            <OpenEyes animated={animated} />
          </g>
          {/* A small, slightly lopsided "hmm" mouth */}
          <path d="M30.6 40.6 L33.6 40" {...FACE_STROKE} />
        </>
      );
    case "worried":
      return (
        <>
          <OpenEyes animated={animated} />
          {/* Brows lifting towards the middle, and a small frown */}
          <path d="M21.8 30 L27 28.6 M37 28.6 L42.2 30" {...FACE_STROKE} />
          <path d="M30.4 41 Q32 39.6 33.6 41" {...FACE_STROKE} />
        </>
      );
    default:
      return (
        <>
          <OpenEyes animated={animated} />
          {/* Tiny gentle smile */}
          <path d="M30 39.5 Q32 41.5 34 39.5" {...FACE_STROKE} />
        </>
      );
  }
}

export function MascotArt({
  animated = false,
  expression = "default",
}: {
  animated?: boolean;
  expression?: MascotExpression;
}) {
  return (
    <>
      <path d={BODY_PATH} fill={BODY} stroke={OUTLINE} strokeWidth="2" strokeLinejoin="round" />
      {/* Inner ears */}
      <ellipse cx="19.4" cy="11.6" rx="1.9" ry="3" transform="rotate(-38 19.4 11.6)" fill={BLUSH} opacity="0.55" />
      <ellipse cx="44.6" cy="11.6" rx="1.9" ry="3" transform="rotate(38 44.6 11.6)" fill={BLUSH} opacity="0.55" />
      {/* Soft shading along the lower right */}
      <path d="M52 39 C54 47 51 54 41 56 C48.5 51 51 46 52 39 Z" fill={SHADE} />
      <Face expression={expression} animated={animated} />
    </>
  );
}

export function Mascot({
  size = 56,
  animated = true,
  expression = "default",
  className = "",
}: {
  size?: number;
  animated?: boolean;
  expression?: MascotExpression;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 64 64"
      width={size}
      height={size}
      aria-hidden="true"
      className={`mascot ${animated ? "animate-[mascot-float_3.6s_ease-in-out_infinite]" : ""} ${className}`}
    >
      <MascotArt animated={animated} expression={expression} />
    </svg>
  );
}
