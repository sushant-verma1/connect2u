import { useEffect, useRef, useState } from "react";
import {
  AnimatePresence,
  animate,
  motion,
  useMotionValue,
  useSpring,
  useReducedMotion,
  useTransform,
  type PanInfo,
} from "motion/react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { SlidingNumber } from "@animate-ui/react/primitives/texts/sliding-number";
import { ArrowRight } from "./AnimatedArrowRight";

type Channel = "whatsapp" | "sms" | "email";
type Demo = {
  sessionId: string;
  status: "active" | "verified" | "failed";
  channel: Channel | null;
  delivery: { channel: Channel; code: string } | null;
  completed: number;
  expiresAt: number;
  serverNow: number;
  localDeadline: number;
};
function withDeadline(data: Omit<Demo, "localDeadline">): Demo {
  return {
    ...data,
    localDeadline: performance.now() + Math.max(0, data.expiresAt - data.serverNow),
  };
}
const name = (channel: Channel) =>
  channel === "sms" ? "SMS" : channel === "email" ? "Email" : "WhatsApp";
async function post(path: string, body: object = {}): Promise<Demo> {
  const response = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await response
    .json()
    .catch(() => ({ error: "The demo server is unavailable. Please try again." }));
  if (!response.ok)
    throw new Error(data.error || "The demo server is unavailable. Please try again.");
  return withDeadline(data);
}
export function ChannelIcon({ channel }: { channel: Channel }) {
  if (channel === "email")
    return (
      <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <rect x="3" y="5" width="18" height="14" rx="2" stroke="currentColor" strokeWidth="1.8" />
        <path
          d="m4 7 8 6 8-6"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  return channel === "whatsapp" ? (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="currentColor"
        d="M12.04 2a9.9 9.9 0 0 0-8.55 14.93L2 22l5.22-1.37A9.99 9.99 0 1 0 12.04 2Zm0 18.15a8.12 8.12 0 0 1-4.14-1.13l-.3-.18-3.1.82.83-3.02-.2-.31a8.15 8.15 0 1 1 6.91 3.82Zm4.47-6.1c-.24-.12-1.44-.71-1.66-.8-.23-.08-.39-.12-.55.12-.16.25-.63.8-.77.96-.14.16-.28.18-.52.06-.24-.12-1.02-.37-1.94-1.2-.72-.64-1.21-1.44-1.35-1.69-.14-.24-.01-.37.11-.49.11-.11.24-.28.37-.42.12-.14.16-.24.24-.4.08-.17.04-.31-.02-.43-.06-.12-.55-1.32-.75-1.8-.2-.47-.4-.4-.55-.4h-.47c-.16 0-.43.06-.65.3-.22.24-.85.83-.85 2.03s.87 2.36.99 2.52c.12.16 1.72 2.63 4.17 3.69.58.25 1.04.4 1.39.51.58.19 1.1.16 1.52.1.46-.07 1.44-.59 1.64-1.16.21-.57.21-1.06.15-1.16-.06-.1-.22-.16-.46-.28Z"
      />
    </svg>
  ) : (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M5 5.5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-8l-4.5 3v-3H5a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path d="M7 10h10M7 13.5h7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

/* Card pile and throw thresholds adapted from Kokonut UI Card Stack (MIT),
   by @dorianbaffier. See KOKONUT-LICENSE.txt. */
const TILTS = [0, -2, 1.5, -1];
const SLOT_Y = 9;
const SLOT_SCALE = 0.035;
const THROW_DISTANCE = 0.35;
const THROW_VELOCITY = 500;

function OtpCard({
  delivery,
  busy,
  onDecision,
  expired,
  deadline,
  onExpired,
  showGuide,
}: {
  delivery: NonNullable<Demo["delivery"]>;
  busy: boolean;
  onDecision: (kind: "verify" | "miss", channel?: Channel) => Promise<void>;
  expired: boolean;
  deadline: number;
  onExpired: () => void;
  showGuide: boolean;
}) {
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const rotate = useTransform(x, [-300, 300], [-18, 18]);
  const prefersReducedMotion = useReducedMotion();
  const focusTarget = useMotionValue(0);
  const focusSpring = useSpring(focusTarget, { stiffness: 340, damping: 32, mass: 0.7 });
  const focus = prefersReducedMotion ? focusTarget : focusSpring;
  const leftStrength = useTransform(
    () =>
      Math.min(Math.max(-x.get() / 180, 0), 1) *
      (1 - Math.min(Math.abs(y.get()) / 180, 1)) *
      focus.get(),
  );
  const rightStrength = useTransform(
    () =>
      Math.min(Math.max(x.get() / 180, 0), 1) *
      (1 - Math.min(Math.abs(y.get()) / 180, 1)) *
      focus.get(),
  );
  const downStrength = useTransform(() => Math.min(Math.max(y.get() / 180, 0), 1) * focus.get());
  const upStrength = useTransform(
    () =>
      Math.min(Math.max(-y.get() / 180, 0), 1) *
      (1 - Math.min(Math.abs(x.get()) / 180, 1)) *
      focus.get(),
  );
  const backdropOpacity = useTransform(focus, [0, 1], [0, 0.42]);
  const leftOpacity = useTransform(leftStrength, [0, 1], [0.035, 0.85]);
  const rightOpacity = useTransform(rightStrength, [0, 1], [0.035, 0.85]);
  const dropOpacity = useTransform(downStrength, [0, 1], [0, 0.85]);
  const upOpacity = useTransform(upStrength, [0, 1], [0.035, 0.85]);
  const leftScale = useTransform(leftStrength, [0, 1], [0.78, 1.14]);
  const rightScale = useTransform(rightStrength, [0, 1], [0.78, 1.14]);
  const dropScale = useTransform(downStrength, [0, 1], [0.8, 1.12]);
  const upScale = useTransform(upStrength, [0, 1], [0.8, 1.12]);
  const committing = useRef(false);
  function snapBack(velocityX = 0, velocityY = 0) {
    const spring = { type: "spring" as const, stiffness: 420, damping: 30 };
    void animate(
      x,
      0,
      prefersReducedMotion ? { duration: 0.1 } : { ...spring, velocity: velocityX },
    );
    void animate(
      y,
      0,
      prefersReducedMotion ? { duration: 0.1 } : { ...spring, velocity: velocityY },
    );
  }
  async function decide(direction: "left" | "right" | "up" | "down", velocity = 0) {
    if (busy || committing.current) return;
    if (direction !== "down" && performance.now() >= deadline) {
      onExpired();
      snapBack();
      return;
    }
    committing.current = true;
    const axis = direction === "down" || direction === "up" ? y : x;
    const target =
      direction === "down" ? 430 : direction === "up" ? -430 : direction === "left" ? -520 : 520;
    await animate(
      axis,
      target,
      prefersReducedMotion
        ? { duration: 0.12 }
        : { type: "spring", stiffness: 150, damping: 20, velocity },
    );
    try {
      await onDecision(
        direction === "down" ? "miss" : "verify",
        direction === "down"
          ? undefined
          : direction === "left"
            ? "whatsapp"
            : direction === "right"
              ? "sms"
              : "email",
      );
    } finally {
      x.set(0);
      y.set(0);
      committing.current = false;
    }
  }
  function endDrag(_event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) {
    focusTarget.set(0);
    const horizontal = Math.abs(info.offset.x);
    const downward = Math.max(0, info.offset.y);
    const upward = Math.max(0, -info.offset.y);
    const width = Math.min(340, window.innerWidth * 0.72);
    if (
      upward > horizontal &&
      (upward > width * THROW_DISTANCE || info.velocity.y < -THROW_VELOCITY)
    )
      void decide("up", info.velocity.y);
    else if (
      downward > horizontal &&
      (downward > width * THROW_DISTANCE || info.velocity.y > THROW_VELOCITY)
    )
      void decide("down", info.velocity.y);
    else if (horizontal > width * THROW_DISTANCE || Math.abs(info.velocity.x) > THROW_VELOCITY)
      void decide(info.offset.x < 0 ? "left" : "right", info.velocity.x);
    else snapBack(info.velocity.x, info.velocity.y);
  }
  return (
    <div className="swipe-stage">
      <motion.div
        className="swipe-backdrop"
        aria-hidden="true"
        style={{ opacity: backdropOpacity }}
      />
      <div className="swipe-zones" aria-hidden="true">
        <motion.div
          className="swipe-zone zone-left"
          style={{ opacity: leftOpacity, scale: leftScale, transformOrigin: "left center" }}
        >
          <ChannelIcon channel="whatsapp" />
          <span>WhatsApp</span>
        </motion.div>
        <motion.div
          className="swipe-zone zone-right"
          style={{ opacity: rightOpacity, scale: rightScale, transformOrigin: "right center" }}
        >
          <ChannelIcon channel="sms" />
          <span>SMS</span>
        </motion.div>
        <motion.div
          className="swipe-email"
          style={{ opacity: upOpacity, scale: upScale, transformOrigin: "center top" }}
        >
          <ChannelIcon channel="email" />
          <span>Email</span>
        </motion.div>
        <motion.div
          className="swipe-drop"
          style={{ opacity: dropOpacity, scale: dropScale, transformOrigin: "center bottom" }}
        >
          ↓ <span>Missed</span>
        </motion.div>
      </div>
      <div className="otp-deck">
        <div
          className={`swipe-guide-spotlight ${showGuide ? "is-visible" : ""}`}
          aria-hidden="true"
        />
        {expired && !showGuide && (
          <span className="expired-drop-arrow" aria-hidden="true">
            <ArrowRight
              size={28}
              animate={!prefersReducedMotion}
              animation="default-loop"
              loop
              loopDelay={0.7}
            />
          </span>
        )}
        {showGuide && (
          <div
            className="swipe-guide-directions"
            aria-label="Swipe up for email, left for WhatsApp, right for SMS, or down to miss"
          >
            {(
              [
                ["up", "Email"],
                ["left", "WhatsApp"],
                ["right", "SMS"],
                ["down", "Missed"],
              ] as const
            ).map(([direction, label]) => (
              <div className={`swipe-guide-direction guide-${direction}`} key={direction}>
                <span className="swipe-guide-arrow">
                  <ArrowRight
                    size={22}
                    aria-hidden="true"
                    animate={!prefersReducedMotion}
                    animation="default-loop"
                    loop
                    loopDelay={0.7}
                  />
                </span>
                <span>{label}</span>
              </div>
            ))}
          </div>
        )}
        {[2, 1].map((depth) => (
          <div
            key={depth}
            aria-hidden="true"
            className="otp-card-back"
            style={{
              transform: `translateY(${depth * SLOT_Y}px) rotate(${TILTS[depth]}deg) scale(${1 - depth * SLOT_SCALE})`,
              zIndex: 3 - depth,
            }}
          />
        ))}
        <motion.div
          className={`swipe-card ${delivery.channel} ${expired ? "is-expired" : ""}`}
          role="button"
          tabIndex={0}
          aria-label={`${name(delivery.channel)} simulated code ${delivery.code.split("").join(" ")}. ${expired ? "OTP expired. Swipe down to discard." : "Swipe left for WhatsApp, right for SMS, up for email, or down to miss."} Use arrow keys for the same actions.`}
          aria-disabled={busy}
          style={{ x, y, rotate, zIndex: 30, touchAction: "none" }}
          drag={!busy}
          dragMomentum={false}
          onPointerDown={() => {
            if (!busy) focusTarget.set(1);
          }}
          onPointerUp={() => focusTarget.set(0)}
          onPointerCancel={() => focusTarget.set(0)}
          onDragEnd={endDrag}
          onKeyDown={(event) => {
            if (
              event.key === "ArrowLeft" ||
              event.key === "ArrowRight" ||
              event.key === "ArrowUp" ||
              event.key === "ArrowDown"
            ) {
              event.preventDefault();
              void decide(
                event.key === "ArrowLeft"
                  ? "left"
                  : event.key === "ArrowRight"
                    ? "right"
                    : event.key === "ArrowUp"
                      ? "up"
                      : "down",
              );
            }
          }}
        >
          <div className="swipe-card-top">
            <span>
              CONNECT2U <b> / </b> SIMULATION
            </span>
            <span className="swipe-card-icon">
              <ChannelIcon channel={delivery.channel} />
            </span>
          </div>
          <div className="swipe-card-main">
            <span>YOUR SIMULATED CODE</span>
            <strong>{delivery.code}</strong>
            <div className="swipe-card-rule" />
            <p>
              {expired
                ? "Expired · swipe down to discard."
                : "Swipe left, right or up to verify · down to miss."}
            </p>
          </div>
          <div className="swipe-card-bottom">
            <span>ONE CODE. SMARTER ROUTING.</span>
            <span>↗</span>
          </div>
        </motion.div>
      </div>
    </div>
  );
}
export function RoutingDemoPage() {
  const prefersReducedMotion = useReducedMotion();
  const [demo, setDemo] = useState<Demo | null>(null);
  const [message, setMessage] = useState(
    "Swipe left for WhatsApp, right for SMS, up for Email, or down to miss. Each decision shapes the next route.",
  );
  const [busy, setBusy] = useState(false);
  const [completed, setCompleted] = useState(0);
  const [reportHint, setReportHint] = useState(false);
  const [swipeGuide, setSwipeGuide] = useState(false);
  const reportLinkRef = useRef<HTMLAnchorElement>(null);
  const [now, setNow] = useState(() => performance.now());
  const initialized = useRef(false);
  const sessionId = demo?.sessionId ?? sessionStorage.getItem("connect2u-demo-session");
  useEffect(() => {
    if (
      demo?.delivery &&
      completed === 0 &&
      sessionId &&
      !sessionStorage.getItem(`connect2u-swipe-guide-${sessionId}`)
    ) {
      setSwipeGuide(true);
    }
  }, [demo?.delivery, completed, sessionId]);
  useEffect(() => {
    if (!swipeGuide || !sessionId) return;
    const dismiss = () => {
      sessionStorage.setItem(`connect2u-swipe-guide-${sessionId}`, "dismissed");
      setSwipeGuide(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" || event.key.startsWith("Arrow")) dismiss();
    };
    window.addEventListener("pointerdown", dismiss);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", dismiss);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [swipeGuide, sessionId]);
  useEffect(() => {
    if (
      completed >= 10 &&
      sessionId &&
      !sessionStorage.getItem(`connect2u-report-hint-${sessionId}`)
    ) {
      setReportHint(true);
    }
  }, [completed, sessionId]);
  useEffect(() => {
    if (!reportHint || !sessionId) return;
    const dismiss = (event: PointerEvent) => {
      if (reportLinkRef.current?.contains(event.target as Node)) return;
      sessionStorage.setItem(`connect2u-report-hint-${sessionId}`, "dismissed");
      setReportHint(false);
    };
    const dismissOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      sessionStorage.setItem(`connect2u-report-hint-${sessionId}`, "dismissed");
      setReportHint(false);
    };
    window.addEventListener("pointerdown", dismiss);
    window.addEventListener("keydown", dismissOnEscape);
    return () => {
      window.removeEventListener("pointerdown", dismiss);
      window.removeEventListener("keydown", dismissOnEscape);
    };
  }, [reportHint, sessionId]);
  useEffect(() => {
    if (!demo?.delivery) return;
    setNow(performance.now());
    const interval = window.setInterval(() => setNow(performance.now()), 200);
    return () => window.clearInterval(interval);
  }, [demo?.localDeadline, demo?.delivery]);
  const remaining = demo?.delivery
    ? Math.min(30, Math.max(0, Math.ceil((demo.localDeadline - now) / 1000)))
    : 0;
  const expired = !!demo?.delivery && remaining === 0;
  async function start(sessionId?: string) {
    const result = await post("/v1/demo/otp/start", sessionId ? { sessionId } : {});
    sessionStorage.setItem("connect2u-demo-session", result.sessionId);
    setDemo(result);
    setCompleted(result.completed);
    if (result.status === "failed") setMessage("Failed to verify. No channels are available.");
  }
  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;
    toast.dismiss();
    setBusy(true);
    const sessionId = sessionStorage.getItem("connect2u-demo-session");
    const resume = async () => {
      if (!sessionId) return start();
      const response = await fetch(`/v1/demo/otp/${encodeURIComponent(sessionId)}`);
      if (response.status === 404) {
        sessionStorage.removeItem("connect2u-demo-session");
        return start();
      }
      if (!response.ok) throw new Error("Unable to restore the demo session.");
      const restored = withDeadline(await response.json());
      setCompleted(restored.completed);
      if (restored.status === "active") setDemo(restored);
      else await start(restored.sessionId);
    };
    void resume()
      .catch((error) =>
        setMessage(error instanceof Error ? error.message : "Unable to start the demo."),
      )
      .finally(() => setBusy(false));
  }, []);
  async function decision(kind: "verify" | "miss", channel?: Channel) {
    if (!demo?.delivery || busy) return;
    setBusy(true);
    try {
      const response = await post(
        `/v1/demo/otp/${demo.sessionId}/${kind === "verify" ? "verify" : "next"}`,
        kind === "verify" ? { code: demo.delivery.code, channel } : {},
      );
      setCompleted(response.completed);
      if (response.status === "active") {
        setDemo(response);
        setMessage("Missed delivery. The router chose the next channel.");
      } else {
        setDemo(null);
        setMessage(
          response.status === "verified"
            ? `Delivered by ${name(demo.delivery.channel)}, verified with ${name(channel!)}. The next route reflects your choice.`
            : "Failed to verify. No channels remain.",
        );
        await new Promise((resolve) => setTimeout(resolve, 900));
        await start(demo.sessionId);
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="swipe-page">
      {demo?.delivery && (
        <div
          className={`otp-clock ${demo.delivery.channel} ${expired ? "is-expired" : ""}`}
          role="timer"
          aria-label={`OTP expires in ${remaining} seconds`}
        >
          <span className="otp-clock-label">{expired ? "OTP EXPIRED" : "CODE EXPIRES IN"}</span>
          <span className="otp-clock-digits" aria-hidden="true">
            <span>00:</span>
            <SlidingNumber number={Math.floor(remaining / 10)} initiallyStable />
            <SlidingNumber number={remaining % 10} initiallyStable />
          </span>
        </div>
      )}
      {completed >= 10 ? (
        <div className={`report-control ${reportHint ? "has-spotlight" : ""}`}>
          <div className="report-spotlight" aria-hidden="true" />
          {reportHint && (
            <div className="report-hint" role="status">
              <span>View the report</span>
              <div className="report-hint-arrow" aria-hidden="true">
                <ArrowRight
                  size={26}
                  animate={!prefersReducedMotion}
                  animation="default-loop"
                  loop
                  loopDelay={0.7}
                />
              </div>
            </div>
          )}
          <Link
            ref={reportLinkRef}
            className="report-link"
            to="/demo/report"
            onClick={() => {
              if (sessionId)
                sessionStorage.setItem(`connect2u-report-hint-${sessionId}`, "dismissed");
              setReportHint(false);
            }}
          >
            View report <span>↗</span>
          </Link>
        </div>
      ) : (
        <div
          className="report-progress"
          role="status"
          aria-label={`${completed} of 10 to view report`}
        >
          <span className="report-progress-count" aria-hidden="true">
            <SlidingNumber number={completed} initiallyStable />
            <span>/10</span>
          </span>
          <span className="otp-clock-label">TO VIEW REPORT</span>
        </div>
      )}
      <div className="swipe-demo">
        <AnimatePresence mode="wait">
          {demo?.delivery && (
            <OtpCard
              key={`${demo.sessionId}-${demo.delivery.channel}-${demo.delivery.code}`}
              delivery={demo.delivery}
              busy={busy}
              onDecision={decision}
              expired={expired}
              deadline={demo.localDeadline}
              onExpired={() => setMessage("OTP expired")}
              showGuide={swipeGuide}
            />
          )}
        </AnimatePresence>
        {swipeGuide && (
          <div className="swipe-guide-instructions" role="note">
            <strong>Drag the OTP to choose a channel</strong>
          </div>
        )}
        <p className="swipe-message" aria-live="polite">
          {message}
        </p>
        {!demo?.delivery && !busy && (
          <button
            className="swipe-retry"
            onClick={() => {
              setBusy(true);
              void start(demo?.sessionId)
                .catch((error) =>
                  setMessage(error instanceof Error ? error.message : "Unable to start."),
                )
                .finally(() => setBusy(false));
            }}
          >
            Try again ↗
          </button>
        )}
      </div>
    </main>
  );
}
