/**
 * Adapted from Kokonut UI Metric Card by @dorianbaffier (MIT).
 * https://github.com/kokonut-labs/kokonutui/blob/main/components/kokonutui/metric-card.tsx
 * Copyright (c) 2025 kokonutUI. See KOKONUT-LICENSE.txt.
 */
import { useState, type KeyboardEvent } from "react";

type Props = {
  channels: string[];
  attempted: string[];
  sent: Record<string, number>;
  verified: Record<string, number>;
  status: "verified" | "failed";
  total: number;
};
const channelLabel = (channel: string) =>
  channel === "sms" ? "SMS" : channel === "whatsapp" ? "WhatsApp" : channel;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function SessionChart({ channels, attempted, sent, verified, status, total }: Props) {
  const [selected, setSelected] = useState(0);
  const index = clamp(selected, 0, Math.max(0, channels.length - 1));
  const current = channels[index];
  const maximum = Math.max(1, ...channels.map((channel) => sent[channel] ?? 0));
  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const move =
      event.key === "ArrowRight" || event.key === "ArrowDown"
        ? 1
        : event.key === "ArrowLeft" || event.key === "ArrowUp"
          ? -1
          : 0;
    if (!move) return;
    event.preventDefault();
    setSelected((position) => clamp(position + move, 0, channels.length - 1));
  }
  return (
    <section className="session-chart" aria-labelledby="session-chart-title">
      <div className="card-top">
        <span>03 / RESULTS</span>
        <span>THIS SESSION</span>
      </div>
      <div className="chart-heading">
        <div>
          <h2 id="session-chart-title">
            See what happened<span>.</span>
          </h2>
          <p>Follow the latest route, then compare channel activity across this session.</p>
        </div>
        <div className={`chart-outcome ${status}`}>
          <span>●</span> {status === "verified" ? "VERIFIED" : "NOT VERIFIED"}
        </div>
      </div>
      <div className="journey">
        <span className="journey-title">LATEST VERIFICATION</span>
        <div className="journey-steps">
          {attempted.length === 0 ? (
            <span>No channel available</span>
          ) : (
            attempted.map((channel, i) => (
              <div className="journey-part" key={`${channel}-${i}`}>
                {i > 0 && (
                  <span className="journey-arrow" aria-hidden="true">
                    →
                  </span>
                )}
                <span className="journey-chip">
                  <b>{String(i + 1).padStart(2, "0")}</b> {channelLabel(channel)}
                </span>
              </div>
            ))
          )}
          <span className="journey-arrow" aria-hidden="true">
            →
          </span>
          <span className={`journey-end ${status}`}>
            {status === "verified" ? "Verified" : "No channels left"}
          </span>
        </div>
        <p>
          {attempted.length > 1
            ? "You requested the next channel during this verification."
            : status === "verified"
              ? "Verified on the first channel."
              : "No further channels were available."}
        </p>
      </div>
      <div className="chart-details">
        <div>
          <h3>Simulated deliveries & verification</h3>
          <p>Session totals · Select a channel for details</p>
        </div>
        <div className="chart-legend">
          <span>
            <i className="legend-sent" /> Simulated OTPs sent
          </span>
          <span>
            <i className="legend-verified" /> Verified
          </span>
        </div>
      </div>
      <div
        className="bar-chart"
        role="group"
        aria-label="Session activity by channel. Use arrow keys or select a channel."
        onKeyDown={handleKeyDown}
      >
        {channels.map((channel, i) => (
          <button
            type="button"
            className={`bar-row ${i === index ? "is-selected" : ""}`}
            key={channel}
            onClick={() => setSelected(i)}
            onMouseEnter={() => setSelected(i)}
            onFocus={() => setSelected(i)}
            aria-pressed={i === index}
            aria-label={`${channelLabel(channel)}: ${sent[channel] ?? 0} simulated OTPs sent, ${verified[channel] ?? 0} verified`}
          >
            <span className="bar-label">{channelLabel(channel)}</span>
            <span className="bar-tracks">
              <span className="bar-line">
                <span
                  className="bar-fill sent"
                  style={{ width: `${((sent[channel] ?? 0) / maximum) * 100}%` }}
                />
                <b>{sent[channel] ?? 0}</b>
              </span>
              <span className="bar-line">
                <span
                  className="bar-fill verified"
                  style={{ width: `${((verified[channel] ?? 0) / maximum) * 100}%` }}
                />
                <b>{verified[channel] ?? 0}</b>
              </span>
            </span>
          </button>
        ))}
      </div>
      {current && (
        <div className="chart-insight" aria-live="polite">
          <span className="insight-dot" />
          <strong>{channelLabel(current)}</strong>
          <span>
            {sent[current] ?? 0} simulated {(sent[current] ?? 0) === 1 ? "code" : "codes"} sent ·{" "}
            {verified[current] ?? 0} successful{" "}
            {(verified[current] ?? 0) === 1 ? "verification" : "verifications"}
          </span>
          <span className="chart-total">{total} total verified</span>
        </div>
      )}
      <p className="chart-note">
        “Sent” means a simulated delivery toast was shown. Choosing the next channel does not imply
        a provider failure.
      </p>
    </section>
  );
}
