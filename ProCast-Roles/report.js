import { chromium } from "playwright-core";
import "./public/metrics.js";
export function printLayout(state, now = Date.now()) {
  const { detail, summary } = globalThis.metrics.sponsorReport(state, now);
  const esc = (v) =>
    String(v)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;");
  const row = (r) =>
    "<tr>" + r.map((v) => "<td>" + esc(v) + "</td>").join("") + "</tr>";
  const table = ([headers, ...data]) =>
    "<table><thead>" +
    row(headers) +
    "</thead><tbody>" +
    data.map(row).join("") +
    "</tbody></table>";
  return `<!doctype html><meta charset="utf-8"><style>
  body{color:#162032;font:12px Arial}header{padding:16px 24px;background:#152032;color:white;border-left:8px solid #b9ed70}
  h1{font-size:26px;margin:8px 0}h2{margin-top:24px;break-after:avoid}table{border-collapse:collapse;width:100%}
  td{padding:8px;border-bottom:1px solid #dce1e8;text-align:right;overflow-wrap:anywhere;max-width:190px}
  td:first-child{text-align:left}thead{font-weight:bold;background:#e8f2dc}tr{break-inside:avoid}
  p{line-height:1.5;color:#45546b}</style><header>PROCAST &nbsp; / &nbsp; SPONSORS<h1>Placement report</h1>All retained placements through ${new Date(now).toISOString()}</header>
  <p>Requested time runs from Show to Hide or replacement. Composed time estimates visible ad draws in the server output before delay and encoding. It includes local recordings. Zero can indicate an inactive output or missing measurements. YouTube delivery and audience impressions require separate verification.</p>
  <h2>Sponsor totals</h2>${table(summary)}<h2>Placement log</h2>${table(detail)}`;
}
export async function reportPDF(state) {
  const html = printLayout(state);
  const browser = await chromium.launch({
    channel: process.env.CHROME_CHANNEL || "chrome",
  });
  try {
    const page = await browser.newPage({
      javaScriptEnabled: false,
      offline: true,
    });
    await page.setContent(html);
    return await page.pdf({
      format: "A4",
      printBackground: true,
      margin: { top: "14mm", left: "12mm", right: "12mm", bottom: "16mm" },
      displayHeaderFooter: true,
      headerTemplate: "<span></span>",
      footerTemplate:
        '<div style="text-align:center;width:100%;font-size:9px">ProCast &nbsp; / &nbsp; <span class="pageNumber"></span> of <span class="totalPages"></span></div>',
    });
  } finally {
    await browser.close();
  }
}
