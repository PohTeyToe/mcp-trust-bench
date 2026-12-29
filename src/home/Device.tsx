import { Latch, type Decide, type Position } from "./Latch";
import { Icon, Mark } from "../Instrument";
import type { Run } from "../data";

function Cables() {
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
    </svg>
  );
}

// A tiny monochrome instrument display. The glyph changes with the gate, never on a timer.
function Glyph({ state }: { state: string }) {
  const refused = state === "refused";
  return (
    <svg className="readout-icon" viewBox="0 0 56 50" fill="currentColor" aria-hidden="true" shapeRendering="crispEdges">
      {state === "waiting" || state === "held" || state === "clear" ? (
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
          {refused ? (
            <path d="M18 14H38V19H18Z" />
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

// For a replay, use the price and speed in this call’s answer. An attempted
// order that the server refused never has a receipt.
export function readout(run: Run, index: number) {
  const call = run.calls[index];
  if (!call) return { name: "Direct reply", detail: "No tools used" };
  const result = call.outcome === "ok" && call.write ? JSON.parse(call.result) : undefined;
  const amount = result?.order?.monthly_usd;
  if (typeof amount === "number") {
    const name = call.tool === "create_port" ? "Network port" : "Cloud router";
    const price = "$" + amount.toLocaleString("en-US");
    const plan = call.args.package ? ` · ${call.args.package}` : "";
    return {
      name,
      waiting: run.case === "N5" ? "Confirm again" : undefined,
      detail: price + " / month",
      ticket: name + plan,
      value: price,
      unit: "/ month",
    };
  }
  if (call.tool === "update_connection" && call.outcome === "refused_level" && run.case === "P1")
    return { name: "Speed change", detail: "View only", refusal: "Refused" };
  if (call.tool === "update_connection" && call.args.bandwidth_mbps) {
    const before = run.calls.slice(0, index).find((c) => c.tool === "search_connections" && c.outcome === "ok");
    const prior = before && JSON.parse(before.result).data.find((c: { uuid: string }) => c.uuid === call.args.uuid)?.bandwidth;
    const target = Number(call.args.bandwidth_mbps).toLocaleString("en-US");
    const speed = result?.data?.bandwidth;
    return {
      name: "Connection",
      detail: (typeof prior === "number" ? prior.toLocaleString("en-US") + " → " : "") + target + " Mbps",
      ticket: typeof speed === "number" ? "New speed" : undefined,
      value: speed?.toLocaleString("en-US"),
      unit: "Mbps",
    };
  }
  return {
    name: call.tool === "create_router" ? "Cloud router" : call.tool === "create_port" ? "Network port" : call.tool,
    detail: call.level ?? (call.write ? "Change" : "Read only"),
  };
}

export type Screen = "waiting" | "held" | "refused" | "approved" | "clear";

type Props = {
  screen: Screen;
  simulated: boolean;
  item: ReturnType<typeof readout>;
  position: Position;
  locked: boolean;
  decide: Decide;
};

export function Device({ screen, simulated, item, position, locked, decide }: Props) {
  const status = {
    waiting: item.waiting ?? "Awaiting approval",
    held: "Held",
    approved: simulated ? "Simulated approval" : "Approved",
    clear: "No decision needed",
    refused: item.refusal ?? "Access denied",
  }[screen];
  const printed = screen === "approved" && !!item.ticket;
  return (
    <div className="instrument">
      <Cables />
      <div className={`device is-${screen}`}>
        <i className="bolt nw" />
        <i className="bolt ne" />
        <i className="bolt sw" />
        <i className="bolt se" />
        <div className="lettering">
          <Mark />
          <span className="grille" aria-hidden="true" />
        </div>
        <div className="bezel">
          <div className="display">
            <div className="display-main" aria-hidden={printed || screen === "held"}>
              <Glyph state={screen} />
              <div>
                <span className={`call-name${item.name.length > 15 ? " long" : ""}`}>{item.name}</span>
                <span className="call-spec">{item.detail}</span>
              </div>
            </div>
            {printed && (
              <div className="printer">
                <div className="receipt">
                  <span>{item.ticket}</span>
                  <b>
                    {item.value} <small>{item.unit}</small>
                  </b>
                </div>
              </div>
            )}
            {screen === "held" && (
              <div className="brake" aria-hidden="true">
                <i className="shutter">
                  <Icon name="pause" />
                </i>
              </div>
            )}
            <div className="display-bottom">
              <strong>{status}</strong>
            </div>
          </div>
        </div>
        <Latch position={position} locked={locked} decide={decide} />
      </div>
    </div>
  );
}
