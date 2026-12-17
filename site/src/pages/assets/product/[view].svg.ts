import type { APIRoute, GetStaticPaths } from "astro";

// The gallery shares a frame so the same landmarks stay put between views.
const examples = {
  "start-here": [
    "Workspace",
    "Project · bookstore",
    "$ git status",
    "On branch checkout",
    "Working tree clean",
    "$ npm test",
    "18 tests passed",
  ],
  "finalized-run": [
    "Report",
    "Checkout totals",
    "Completed · 42s",
    "2 files changed",
    "  src/cart.ts",
    "  tests/cart.test.ts",
    "18 tests passed",
  ],
  "control-plane": [
    "Overview",
    "Tasks",
    "Checkout totals      Completed",
    "Search index         Running",
    "Style check          Failed",
    "Documentation        Completed",
  ],
  cockpit: [
    "Review",
    "Code review",
    "src/cart.ts",
    "+ round(total)",
    "  before tax",
    "Ready for review",
  ],
  anatomy: [
    "Layout",
    "Workspace layout",
    "↑  Tabs in this project",
    "←  Sessions and open tools",
    "↓  Resources and status",
  ],
};

export const getStaticPaths: GetStaticPaths = () =>
  Object.entries(examples).map(([view, lines]) => ({
    params: { view },
    props: { lines },
  }));

export const GET: APIRoute = ({ params, props }) => {
  const [tab, ...lines] = props.lines as string[];
  const overview = params.view === "control-plane";
  const split = params.view === "cockpit";
  const rows = (items: string[], x: number) =>
    items
      .map(
        (item, i) =>
          `<text x="${x}" y="${175 + i * 66}" fill="${i === 0 ? "#ffffff" : "#c7cacd"}" font-weight="${i === 0 ? 700 : 400}">${item}</text>`,
      )
      .join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="800" viewBox="0 0 1280 800">
  <title>Vibecrafted · ${tab} · Demo</title>
  <rect width="1280" height="800" fill="#17181b"/>
  <g font-family="ui-monospace,Menlo,Consolas,monospace" font-size="26" fill="#f3f3f2">
    <rect width="1280" height="64" fill="#222326"/>
    <text x="22" y="41" font-weight="bold">Vibecrafted.</text>
    <rect x="310" y="10" width="220" height="44" fill="#dedede"/>
    <text x="330" y="41" fill="#191a1d" font-weight="bold">${tab}</text>
    <text x="558" y="41" fill="#b9bbbe">${overview ? "Runs" : "Shell"}</text>
    <text x="1256" y="41" text-anchor="end">${overview ? "Browser" : "Composer  Panels  Quick cmd"}</text>
    <rect x="305" y="64" width="2" height="672" fill="#636569"/>
    <text x="22" y="120" font-size="23" fill="#abaeb4">${overview ? "WORKSPACE" : "SESSIONS  2"}</text>
    <rect x="10" y="143" width="283" height="46" fill="#393b42"/>
    ${rows(overview ? ["Overview", "Runs", "Lifecycle", "Events"] : ["01 bookstore", "   Review", "   Shell", "02 catalogue", "   Shell"], 22)}
    ${rows(lines, 351)}
    ${split ? '<path stroke="#636569" stroke-width="2" d="M804 64 V736"/>' + rows(["Tests", "$ npm test", "18 passed", "0 failed"], 840) : ""}
    <rect y="736" width="1280" height="64" fill="#222326"/>
    <text x="22" y="777" font-size="23" font-weight="bold">DEMO</text>
    <text x="1256" y="777" text-anchor="end" font-size="23">${overview ? "1 RUNNING   2 COMPLETED   1 FAILED" : "LIVE 2   CPU 14%   MEM 8/32 GB   DISK 124 GB   HEALTH OK"}</text>
  </g>
</svg>`;
  return new Response(svg, { headers: { "Content-Type": "image/svg+xml" } });
};
