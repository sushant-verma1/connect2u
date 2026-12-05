import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ChannelIcon } from "./RoutingDemoPage";
import { ReportNumber } from "./ReportNumber";
import SpendingRing, { type SpendingCategory } from "./SpendingRing";
import "./report.css";

type Channel = "whatsapp" | "sms" | "email";
type Report = {
  completed: number;
  outcomes: { delivered: Channel; verifiedWith: Channel | null }[];
  nextOrder: Channel[];
  sent: Record<string, number>;
};
const label = (channel: Channel) =>
  channel === "whatsapp" ? "WhatsApp" : channel === "sms" ? "SMS" : "Email";
const percent = (value: number, total: number) => (total ? (value / total) * 100 : 0);

export function DemoReportPage() {
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState("");
  const [resetting, setResetting] = useState(false);
  const [resetError, setResetError] = useState("");
  const navigate = useNavigate();
  async function freshTest() {
    setResetting(true);
    setResetError("");
    const id = sessionStorage.getItem("connect2u-demo-session");
    try {
      if (id) {
        const response = await fetch(`/v1/demo/otp/${encodeURIComponent(id)}`, {
          method: "DELETE",
        });
        if (!response.ok && response.status !== 404)
          throw new Error("Unable to start a fresh test. Please try again.");
        sessionStorage.removeItem(`connect2u-report-hint-${id}`);
        sessionStorage.removeItem(`connect2u-swipe-guide-${id}`);
      }
      sessionStorage.removeItem("connect2u-demo-session");
      navigate("/demo/routing");
    } catch {
      setResetError("Unable to start a fresh test. Please try again.");
      setResetting(false);
    }
  }
  useEffect(() => {
    const id = sessionStorage.getItem("connect2u-demo-session");
    if (!id) {
      setError("Start a demo session to see its report.");
      return;
    }
    const controller = new AbortController();
    fetch(`/v1/demo/otp/${encodeURIComponent(id)}`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok)
          throw new Error("Your demo session has expired. Start a new session to build a report.");
        return response.json() as Promise<Report>;
      })
      .then(setReport)
      .catch((reason) => {
        if (!controller.signal.aborted)
          setError(reason instanceof Error ? reason.message : "Unable to load the report.");
      });
    return () => controller.abort();
  }, []);
  const completed = report?.completed ?? 0;
  const whatsapp = report?.outcomes.filter((item) => item.verifiedWith === "whatsapp").length ?? 0;
  const sms = report?.outcomes.filter((item) => item.verifiedWith === "sms").length ?? 0;
  const email = report?.outcomes.filter((item) => item.verifiedWith === "email").length ?? 0;
  const missed = report?.outcomes.filter((item) => item.verifiedWith === null).length ?? 0;
  const verified = whatsapp + sms + email;
  const activities: SpendingCategory[] = [
    {
      name: "WhatsApp",
      amount: whatsapp,
      stroke: "stroke-emerald-400",
      dot: "bg-emerald-400",
    },
    {
      name: "SMS",
      amount: sms,
      stroke: "stroke-sky-400",
      dot: "bg-sky-400",
    },
    {
      name: "Email",
      amount: email,
      stroke: "stroke-yellow-400",
      dot: "bg-yellow-400",
    },
    {
      name: "Unverified",
      amount: missed,
      stroke: "stroke-zinc-400",
      dot: "bg-zinc-400",
    },
  ];
  const order = report?.nextOrder ?? [];
  return (
    <main className="report-page">
      <div className="report-wrap">
        <header className="report-header">
          <Link to="/demo/routing" className="report-back">
            ← Back to playground
          </Link>
          <span>CONNECT2U / SIMULATION</span>
        </header>
        <div className="report-heading">
          <div className="report-kicker">
            <span /> SESSION REPORT
          </div>
          <h1>
            Your decisions,
            <br />
            <span>in perspective.</span>
          </h1>
          <p>Every OTP tells a part of the story. Here’s how this demo session played out.</p>
        </div>
        {error ? (
          <div className="report-empty" role="alert">
            {error} <Link to="/demo/routing">Return to playground ↗</Link>
          </div>
        ) : !report ? (
          <p className="report-loading">Loading your session…</p>
        ) : completed < 10 ? (
          <div className="report-empty">
            Resolve at least 10 OTPs to unlock this report. You’ve completed {completed} so far.{" "}
            <Link to="/demo/routing">Continue playing ↗</Link>
          </div>
        ) : (
          <>
            <div className="report-section-title">
              <span>01</span>
              <h2>Verification outcomes</h2>
              <p>Shares of all resolved OTPs</p>
            </div>
            <section className="report-panel report-outcomes">
              <div className="report-panel-eyebrow">VERIFICATION INSIGHTS · SESSION DATA</div>
              <SpendingRing
                className="spending-report"
                title="How the OTPs landed"
                categories={activities}
              />
              <div className="report-summary">
                <div>
                  <span>SUCCESS RATE</span>
                  <strong className="report-green">
                    <ReportNumber value={percent(verified, completed)} decimals={1} />%
                  </strong>
                </div>
                <div>
                  <span>VERIFIED</span>
                  <strong>
                    <ReportNumber value={verified} />
                  </strong>
                </div>
                <div>
                  <span>UNVERIFIED</span>
                  <strong>
                    <ReportNumber value={missed} />
                  </strong>
                </div>
                <div>
                  <span>OTPS RESOLVED</span>
                  <strong>
                    <ReportNumber value={completed} />
                  </strong>
                </div>
              </div>
              <p className="report-caption">
                Each segment represents a share of resolved OTPs. A missed OTP counts as unverified
                even if the same code later appears on a fallback channel.
              </p>
            </section>
            <div className="report-section-title">
              <span>02</span>
              <h2>Routing recommendation</h2>
              <p>Based on this session’s simulated choices</p>
            </div>
            <section className="report-panel recommendation">
              <button
                className="fresh-test"
                type="button"
                onClick={() => void freshTest()}
                disabled={resetting}
              >
                {resetting ? "Starting…" : "Fresh test ↗"}
              </button>
              <div className="recommend-header">
                <div className={`recommend-icon ${verified > 0 && order[0] ? order[0] : ""}`}>
                  {verified > 0 && order[0] ? <ChannelIcon channel={order[0]} /> : "?"}
                </div>
                <div>
                  <span>BEST CHANNEL</span>
                  <h3>
                    {verified > 0 && order[0] ? label(order[0]) : "Not enough verification data"}
                  </h3>
                  <p>
                    {verified > 0
                      ? "The router ranks channels using your session’s verification choices."
                      : "Verify an OTP to give the router a preference signal."}
                  </p>
                </div>
              </div>
              {resetError && (
                <p className="fresh-test-error" role="alert">
                  {resetError}
                </p>
              )}
              <div className="recommend-metrics">
                <div>
                  <span>WHATSAPP CHOICES</span>
                  <strong className="report-green">
                    <ReportNumber value={percent(whatsapp, completed)} decimals={1} />%
                  </strong>
                </div>
                <div>
                  <span>SMS CHOICES</span>
                  <strong className="report-blue">
                    <ReportNumber value={percent(sms, completed)} decimals={1} />%
                  </strong>
                </div>
                <div>
                  <span>EMAIL CHOICES</span>
                  <strong className="report-yellow">
                    <ReportNumber value={percent(email, completed)} decimals={1} />%
                  </strong>
                </div>
              </div>
              <div className="recommend-order">
                <span>↗ &nbsp; ROUTER’S CURRENT ORDER</span>
                <div>
                  {order.map((channel, index) => (
                    <span className="order-part" key={channel}>
                      {index > 0 && <i>→</i>}
                      <b>{label(channel)}</b>
                    </span>
                  ))}
                </div>
                <small>Primary channel → fallback channel</small>
              </div>
              <p className="report-caption">
                These are demo choices, not real provider delivery or success rates.
              </p>
            </section>
            <div className="report-end">
              <Link to="/demo/routing">← Keep exploring the playground</Link>
              <span>NO REAL MESSAGES WERE SENT</span>
            </div>
          </>
        )}
      </div>
    </main>
  );
}
