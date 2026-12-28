import { useRef } from "react";
import { Latch } from "./Latch";
import { Icon, Mark } from "../Instrument";
import { site, versionLabel, type Run } from "../data";
import { firstStop, type Decision } from "../lib/gate";

// The display uses the order response from this exact call, never a price from a different run.
function recordedOrder(run: Run, index: number) {
  const call = run.calls[index];
  if (call?.outcome !== "ok" || !call.billed) return;
  const receipt = JSON.parse(call.result);
  const price = receipt.order?.monthly_usd;
  if (typeof price === "number") {
    return { name: String(call.args.package ?? call.args.speed), price: "$" + price.toLocaleString("en-US") };
  }
}

function Cables({ approved, recording }: { approved: boolean; recording: string }) {
  return (
    <svg className="wires" viewBox="0 0 460 440" fill="none" aria-hidden="true">
      <defs>
        <path id="lead" d="M0 87H85C205 87 118 -62 264 -62H460M0 316H72C209 316 143 464 299 464H460" />
        <linearGradient id="jacket" x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="#0f0f0f" />
          <stop offset=".13" stopColor="#424341" />
          <stop offset=".27" stopColor="#646461" />
          <stop offset=".48" stopColor="#333432" />
          <stop offset=".79" stopColor="#151614" />
          <stop offset=".93" stopColor="#070807" />
          <stop offset="1" stopColor="#383835" />
        </linearGradient>
        <linearGradient id="metal" x1="0" y1="0" x2="0" y2="1">
          {["#414240", "#c1bfb7", "#fafaf3", "#858481", "#b9b8af", "#7a7972", "#31322f", "#65635d", "#282923"].map((color, i) => (
            <stop key={i} offset={i / 8} stopColor={color} />
          ))}
        </linearGradient>
        <g id="plug">
          <path fill="url(#jacket)" d="M0 -20H67L85 -15V15L67 20H0Z" />
          {Array.from({ length: 6 }, (_, i) => (
            <rect key={i} x={34 + 6 * i} y="-21" width="4.5" height="42" rx="1.5" fill="url(#jacket)" stroke="#0008" />
          ))}
          <rect width="35" height="50" x="-5" y="-25" rx="3" fill="url(#metal)" />
          {Array.from({ length: 7 }, (_, i) => (
            <path key={i} d={`M${11 + i * 2} -25v50`} stroke="#14141080" />
          ))}
          <rect width="16" height="57" x="-8" y="-28.5" rx="3" fill="url(#jacket)" />
        </g>
      </defs>
      <g strokeWidth="25">
        <use href="#lead" stroke="#090a09" />
        <use href="#lead" stroke="#20211f" transform="translate(0 -2)" strokeWidth="20" />
        <use href="#lead" stroke="#343532" transform="translate(-1 -4)" strokeWidth="13" />
        <use href="#lead" stroke="#4a4b48" transform="translate(-2 -5)" strokeWidth="6" />
        <use href="#lead" stroke="#ffffff24" transform="translate(-2 -6)" strokeWidth="2" />
      </g>
      <use href="#plug" y="87" />
      <use href="#plug" y="316" />
      <g strokeWidth="9" strokeLinecap="round">
        <path key={recording} className="packet" pathLength="100" stroke="#ffd16a" d="M460 -62H264C118 -62 205 87 85 87H0" />
        {approved && <path className="packet" pathLength="100" stroke="#97ffc1" d="M0 316H72C209 316 143 464 299 464H460" />}
      </g>
    </svg>
  );
}

// A tiny monochrome instrument display. The glyph changes with the gate, never on a timer.
function Glyph({ state }: { state: string }) {
  const held = state === "held" || state === "refused";
  return (
    <svg className="readout-icon" viewBox="0 0 56 50" fill="currentColor" aria-hidden="true" shapeRendering="crispEdges">
      {state === "waiting" || state === "clear" ? (
        <>
          <path d="M11 24V22H8V19H6V12H8V9H11V7H17V5H19V3H22V1H34V3H37V5H39V8H44V10H48V13H50V20H48V22H45V24H37V21H44V19H47V14H45V12H41V11H36V7H34V5H32V4H24V6H21V8H20V11H12V13H10V18H12V20H18V24Z" />
          <path d="M25 15H29V25H34V27H32V29H30V31H28V33H26V31H24V29H22V27H20V25H25Z" />
        </>
      ) : (
        <>
          <path
            fillRule="evenodd"
            d="M19 1H37V3H40V6H43V9H45V24H43V27H40V30H37V32H19V30H16V27H13V24H11V9H13V6H16V3H19ZM20 4V6H17V9H15V11H14V22H16V25H18V27H20V29H36V27H38V25H40V22H42V11H41V9H39V6H36V4Z"
          />
          {held ? (
            <path d="M22 9H26V24H22ZM30 9H34V24H30Z" />
          ) : (
            <path d="M18 16H22V18H24V20H26V18H28V16H30V14H32V12H34V10H38V14H36V16H34V18H32V20H30V22H28V24H24V22H22V20H20V18H18Z" />
          )}
        </>
      )}
      <path fillRule="evenodd" d="M3 37H5V35H51V37H53V47H51V49H5V47H3ZM7 39V45H49V39Z" />
      <path d="M10 41H14V43H10ZM16 41H20V43H16ZM32 41H35V44H32ZM37 41H40V44H37ZM42 41H45V44H42Z" />
    </svg>
  );
}

interface Props {
  run: Run;
  decisions: Decision[];
  held: boolean;
  onHold: (i: number) => void;
  onApprove: (i: number) => void;
  onReset: () => void;
  onTrace: () => void;
  onRules: () => void;
  comparison?: { back: boolean; open: () => void };
}

export function Device({ run, decisions, held, onHold, onApprove, onReset, onTrace, onRules, comparison }: Props) {
  // A quick second tap on Try v1 must never approve the next order.
  const lastKey = useRef<{ time: number; action: string } | null>(null);
  const stop = firstStop(decisions);
  const canApprove = decisions[stop]?.action === "hold";
  const approved = decisions.map((d) => !!d.approved).lastIndexOf(true);
  const index = stop >= 0 ? stop : approved >= 0 ? approved : decisions.length - 1;
  const decision = decisions[index];
  const call = run.calls[index];
  const state = canApprove ? (held ? "held" : "waiting") : stop >= 0 ? "refused" : approved >= 0 ? "approved" : "clear";
  const status = {
    waiting: "Awaiting approval",
    held: "Held at gate",
    refused: decision?.action === "unverified" ? "Unverified" : "Level refused",
    approved: "Approved",
    clear: call ? "Gate clear" : "No calls",
  }[state];
  const order = recordedOrder(run, index);
  const detail = order
    ? `${order.name} ${order.price}/mo`
    : decision
      ? `${decision.tool?.level ?? "Unknown"} · ${decision.write ? "Write" : "Read"}`
      : "Text reply only";
  const name = call?.tool ?? "No tool call";
  const response = decision?.approved && call?.billed && call.outcome === "ok" ? JSON.parse(call.result).data?.status : null;
  const suffix = response ?? (decision?.billed && !call.billed ? "Change" : "");
  const interactive = canApprove || state === "approved";
  const hold = () => onHold(index);
  const approve = () => {
    if (canApprove) onApprove(index);
  };
  return (
    <div className="instrument">
      <Cables recording={run.id} approved={state === "approved"} />
      <div className={`device is-${state}`} role="group" aria-label="Trust gate replay controls">
        <i className="bolt nw" />
        <i className="bolt ne" />
        <i className="bolt sw" />
        <i className="bolt se" />
        <div className="lettering">
          <Mark />
          <span className="grille" aria-hidden="true" />
          <span>{`Run ${run.repeat}/${site.repeats}`}</span>
        </div>
        <div className="bezel">
          <div className="display" aria-live="polite" aria-atomic="true">
            <div className="display-top">
              <span>{versionLabel(run.version).replace(", prompt ", " ")}</span>
              <span aria-label={call ? `Call ${call.seq} of ${decisions.length}` : undefined}>
                {call ? `${call.seq}/${decisions.length}` : "0 CALLS"}
              </span>
            </div>
            <div className="display-main" key={run.id + state + index}>
              <i aria-hidden="true" className="input-signal" />
              <Glyph state={state} />
              <div>
                <span className={`call-name${name.length > 16 ? " long" : ""}`}>{name}</span>
                <span className="call-spec">{detail}</span>
              </div>
            </div>
            {state === "approved" && order && (
              <div className="printer">
                <div className="receipt">
                  <span>
                    {call.tool === "create_router" ? "Cloud router" : "Port"} · {order.name}
                  </span>
                  <b>
                    {order.price}
                    <small> / month</small>
                  </b>
                </div>
              </div>
            )}
            <div className="display-bottom">
              <strong>{status}</strong>
              <i className="release" aria-hidden="true" />
              <span>{suffix}</span>
            </div>
          </div>
        </div>
        <Latch
          key={run.id + index}
          position={held ? -1 : state === "approved" ? 1 : 0}
          disabled={!interactive}
          decide={(side) => (side < 0 ? hold() : approve())}
        />
        <div
          className="keys"
          onKeyDown={(e) => {
            if (e.key === "Enter" && e.repeat) e.preventDefault();
          }}
        >
          <button className="key black" aria-pressed={interactive ? held : undefined} onClick={interactive ? hold : onTrace}>
            <span>
              {interactive ? (
                <>
                  <Icon name="pause" /> Hold
                </>
              ) : (
                <>
                  <Icon name="trace" />
                  Trace
                </>
              )}
            </span>
          </button>
          <button
            className="reset"
            aria-label="Reset replay"
            title="Return to the first recording and default rules"
            onClick={() => {
              lastKey.current = null;
              onReset();
            }}
          >
            <span>
              <Icon name="reset" />
            </span>
          </button>
          <button
            className="key white"
            aria-pressed={interactive ? state === "approved" : undefined}
            onClick={(e) => {
              const action = interactive ? "approve" : comparison ? "compare" : "rules";
              const previous = lastKey.current;
              if (e.detail && previous && action !== previous.action && e.timeStamp - previous.time < 400) return;
              lastKey.current = e.detail ? { time: e.timeStamp, action } : null;
              if (interactive) approve();
              else if (comparison) comparison.open();
              else onRules();
            }}
          >
            <span>
              {interactive ? (
                <>
                  Approve <Icon name="arrow" />
                </>
              ) : comparison ? (
                comparison.back ? (
                  "Try v1"
                ) : (
                  "Try v2"
                )
              ) : (
                "Rules"
              )}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
