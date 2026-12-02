import { formatMytCertificateDateTime } from "@/lib/time";
import { resolveAvatarUrl, toCorsSafeImageUrl } from "@/lib/utils";
import type { CategoryTier } from "@/types/database";

export interface CertificateVoteItem {
  sortOrder: number;
  categoryName: string;
  tier: CategoryTier;
  nomineeName: string;
  nomineeSubtitle?: string | null;
}

export interface CertificateBallotInput {
  receiptCode: string;
  votedAtIso: string;
  ballotNumber?: number;
  voterDisplayName: string;
  voterUsername?: string | null;
  voterAvatarUrl?: string | null;
  voterDiscordId?: string | null;
  items: CertificateVoteItem[];
}

const CANVAS_WIDTH = 1080;
const CANVAS_HEIGHT = 1520;
const ITEMS_PER_PAGE = 8;

const TIER_STYLES: Record<
  CategoryTier,
  { label: string; text: string; border: string; bg: string }
> = {
  TIER_1: {
    label: "SPECIAL",
    text: "#E4E4E7",
    border: "rgba(212, 212, 216, 0.35)",
    bg: "rgba(212, 212, 216, 0.10)",
  },
  TIER_2: {
    label: "BONSANG",
    text: "#7DD3FC",
    border: "rgba(56, 189, 248, 0.40)",
    bg: "rgba(56, 189, 248, 0.12)",
  },
  TIER_3: {
    label: "DAESANG",
    text: "#F5DF96",
    border: "rgba(212, 175, 55, 0.50)",
    bg: "rgba(212, 175, 55, 0.16)",
  },
};

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function truncateTextToWidth(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  const clean = text.trim();
  if (!clean) return "";
  if (ctx.measureText(clean).width <= maxWidth) return clean;
  const ellipsis = "…";
  let low = 0;
  let high = clean.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    const candidate = clean.slice(0, mid) + ellipsis;
    if (ctx.measureText(candidate).width <= maxWidth) {
      low = mid;
    } else {
      high = mid - 1;
    }
  }
  return clean.slice(0, Math.max(1, low)) + ellipsis;
}

function loadImageSafe(
  src: string,
  timeoutMs = 4500
): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (typeof Image === "undefined" || !src) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = "anonymous";
    let settled = false;

    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(null);
      }
    }, timeoutMs);

    img.onload = () => {
      if (!settled) {
        settled = true;
        window.clearTimeout(timer);
        resolve(img);
      }
    };

    img.onerror = () => {
      if (!settled) {
        settled = true;
        window.clearTimeout(timer);
        resolve(null);
      }
    };

    img.src = src;
  });
}

async function loadCertificateAssets(input: CertificateBallotInput) {
  if (typeof document !== "undefined" && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Proceed with fallback fonts
    }
  }

  const rawAvatar = resolveAvatarUrl(
    input.voterAvatarUrl,
    input.voterDiscordId,
    256
  );
  const safeAvatarUrl = toCorsSafeImageUrl(rawAvatar);

  const [crestImg, avatarImg] = await Promise.all([
    loadImageSafe("/logos/mywav-icon.png"),
    loadImageSafe(safeAvatarUrl),
  ]);

  return { crestImg, avatarImg };
}

function drawCertificatePageWithAssets(
  input: CertificateBallotInput,
  pageNumber: 1 | 2 | 3,
  crestImg: HTMLImageElement | null,
  avatarImg: HTMLImageElement | null
): string {
  const canvas = document.createElement("canvas");
  canvas.width = CANVAS_WIDTH;
  canvas.height = CANVAS_HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("2D canvas context unavailable.");
  }

  const sortedItems = [...input.items].sort(
    (a, b) => a.sortOrder - b.sortOrder
  );
  const startIndex = (pageNumber - 1) * ITEMS_PER_PAGE;
  const pageItems = sortedItems.slice(startIndex, startIndex + ITEMS_PER_PAGE);
  const rangeStart = startIndex + 1;
  const rangeEnd = startIndex + ITEMS_PER_PAGE;

  // 1. Background Base + Radial Spotlight
  ctx.fillStyle = "#09090E";
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

  const bgGrad = ctx.createRadialGradient(
    CANVAS_WIDTH / 2,
    180,
    40,
    CANVAS_WIDTH / 2,
    CANVAS_HEIGHT / 2,
    980
  );
  bgGrad.addColorStop(0, "rgba(212, 175, 55, 0.14)");
  bgGrad.addColorStop(0.45, "rgba(20, 20, 32, 0.65)");
  bgGrad.addColorStop(1, "rgba(9, 9, 14, 0.98)");
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

  // Subtle decorative grid dots
  ctx.fillStyle = "rgba(255, 255, 255, 0.025)";
  for (let gx = 64; gx < CANVAS_WIDTH - 48; gx += 36) {
    for (let gy = 64; gy < CANVAS_HEIGHT - 48; gy += 36) {
      ctx.fillRect(gx, gy, 1.5, 1.5);
    }
  }

  // 2. Double Gold Certificate Frames
  drawRoundedRect(ctx, 28, 28, CANVAS_WIDTH - 56, CANVAS_HEIGHT - 56, 36);
  ctx.strokeStyle = "rgba(212, 175, 55, 0.42)";
  ctx.lineWidth = 2;
  ctx.stroke();

  drawRoundedRect(ctx, 42, 42, CANVAS_WIDTH - 84, CANVAS_HEIGHT - 84, 28);
  ctx.strokeStyle = "rgba(255, 255, 255, 0.08)";
  ctx.lineWidth = 1;
  ctx.stroke();

  // 3. Certificate Header
  // Crest box
  drawRoundedRect(ctx, 72, 74, 72, 72, 18);
  ctx.fillStyle = "rgba(212, 175, 55, 0.12)";
  ctx.fill();
  ctx.strokeStyle = "rgba(212, 175, 55, 0.48)";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  if (crestImg) {
    ctx.drawImage(crestImg, 84, 86, 48, 48);
  } else {
    ctx.fillStyle = "#F5DF96";
    ctx.font = "800 24px 'Plus Jakarta Sans', system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("MW", 108, 110);
  }

  // Header Titles
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#E5C358";
  ctx.font = "700 15px 'Onest', system-ui, sans-serif";
  ctx.fillText("MALAYSIAN WAV COMMUNITY · OFFICIAL RECORD", 162, 95);

  ctx.fillStyle = "#FFFFFF";
  ctx.font = "800 32px 'Plus Jakarta Sans', system-ui, sans-serif";
  ctx.fillText("MYWAV Awards 2026", 162, 132);

  ctx.fillStyle = "#A1A1AA";
  ctx.font = "600 15px 'Onest', system-ui, sans-serif";
  ctx.fillText("Official Voting Certificate", 162, 156);

  // Right Header Badges: Official Certificate + Page Scope
  drawRoundedRect(ctx, 742, 76, 266, 36, 18);
  ctx.fillStyle = "rgba(212, 175, 55, 0.16)";
  ctx.fill();
  ctx.strokeStyle = "rgba(212, 175, 55, 0.5)";
  ctx.lineWidth = 1.25;
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.fillStyle = "#F5DF96";
  ctx.font = "700 13px 'Geist Mono', ui-monospace, monospace";
  ctx.fillText(`PAGE ${pageNumber} OF 3 · CAT ${rangeStart}–${rangeEnd}`, 875, 99);

  drawRoundedRect(ctx, 792, 122, 216, 30, 15);
  ctx.fillStyle = "rgba(16, 185, 129, 0.14)";
  ctx.fill();
  ctx.strokeStyle = "rgba(52, 211, 153, 0.42)";
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = "#6EE7B7";
  ctx.font = "700 12px 'Geist Mono', ui-monospace, monospace";
  ctx.fillText("VERIFIED 24/24 BALLOT", 900, 141);

  // Header Divider
  ctx.strokeStyle = "rgba(255, 255, 255, 0.1)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(72, 184);
  ctx.lineTo(CANVAS_WIDTH - 72, 184);
  ctx.stroke();

  // 4. Voter & Timestamp Metadata Card
  drawRoundedRect(ctx, 72, 206, 936, 144, 24);
  ctx.fillStyle = "rgba(22, 22, 32, 0.92)";
  ctx.fill();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.11)";
  ctx.lineWidth = 1.25;
  ctx.stroke();

  // Voter Avatar
  const avCenterX = 142;
  const avCenterY = 278;
  const avRadius = 42;

  ctx.save();
  ctx.beginPath();
  ctx.arc(avCenterX, avCenterY, avRadius, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();
  if (avatarImg) {
    ctx.drawImage(
      avatarImg,
      avCenterX - avRadius,
      avCenterY - avRadius,
      avRadius * 2,
      avRadius * 2
    );
  } else {
    ctx.fillStyle = "#272736";
    ctx.fillRect(
      avCenterX - avRadius,
      avCenterY - avRadius,
      avRadius * 2,
      avRadius * 2
    );
    ctx.fillStyle = "#F5DF96";
    ctx.font = "800 30px 'Plus Jakarta Sans', system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(
      (input.voterDisplayName.trim()[0] || "W").toUpperCase(),
      avCenterX,
      avCenterY
    );
  }
  ctx.restore();

  ctx.beginPath();
  ctx.arc(avCenterX, avCenterY, avRadius + 1.5, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(212, 175, 55, 0.72)";
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // Voter Name & Handle
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#A1A1AA";
  ctx.font = "700 12px 'Geist Mono', ui-monospace, monospace";
  ctx.fillText("VOTER IDENTITY", 204, 240);

  ctx.fillStyle = "#FFFFFF";
  ctx.font = "800 26px 'Plus Jakarta Sans', system-ui, sans-serif";
  const displayTrunc = truncateTextToWidth(ctx, input.voterDisplayName, 370);
  ctx.fillText(displayTrunc, 204, 274);

  const handleText = input.voterUsername
    ? `@${input.voterUsername}`
    : input.voterDiscordId
      ? `Discord ID: ${input.voterDiscordId}`
      : "Verified Malaysian WAV Member";
  ctx.fillStyle = "#D4D4D8";
  ctx.font = "500 16px 'Onest', system-ui, sans-serif";
  ctx.fillText(truncateTextToWidth(ctx, handleText, 370), 204, 302);

  ctx.fillStyle = "#71717A";
  ctx.font = "600 12px 'Geist Mono', ui-monospace, monospace";
  ctx.fillText(
    `BALLOT #${input.ballotNumber ?? 1} · 1 TICKET REDEEMED`,
    204,
    328
  );

  // Vertical Separator inside Metadata Card
  ctx.strokeStyle = "rgba(255, 255, 255, 0.09)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(602, 226);
  ctx.lineTo(602, 330);
  ctx.stroke();

  // Right Column: Timestamp (MYT) & Certificate ID
  ctx.fillStyle = "#A1A1AA";
  ctx.font = "700 12px 'Geist Mono', ui-monospace, monospace";
  ctx.fillText("DATE & TIME OF VOTING (MYT)", 628, 240);

  ctx.fillStyle = "#FFFFFF";
  ctx.font = "700 19px 'Onest', system-ui, sans-serif";
  ctx.fillText(formatMytCertificateDateTime(input.votedAtIso), 628, 268);

  ctx.fillStyle = "#A1A1AA";
  ctx.font = "700 12px 'Geist Mono', ui-monospace, monospace";
  ctx.fillText("CERTIFICATE / BALLOT ID", 628, 299);

  ctx.fillStyle = "#F5DF96";
  ctx.font = "700 17px 'Geist Mono', ui-monospace, monospace";
  ctx.fillText(truncateTextToWidth(ctx, input.receiptCode, 356), 628, 326);

  // 5. Section Label
  ctx.fillStyle = "#E5C358";
  ctx.font = "700 13px 'Geist Mono', ui-monospace, monospace";
  ctx.fillText(
    `CAST SELECTIONS · CATEGORIES ${rangeStart} TO ${rangeEnd} (8 OF 24)`,
    74,
    384
  );

  // 6. 8 Category Vote Cards
  const listStartY = 402;
  const rowHeight = 110;
  const rowGap = 12;

  for (let i = 0; i < ITEMS_PER_PAGE; i++) {
    const rowY = listStartY + i * (rowHeight + rowGap);
    const item = pageItems[i];

    drawRoundedRect(ctx, 72, rowY, 936, rowHeight, 18);
    ctx.fillStyle = i % 2 === 0 ? "rgba(20, 20, 29, 0.94)" : "rgba(17, 17, 25, 0.94)";
    ctx.fill();
    ctx.strokeStyle = item
      ? "rgba(212, 175, 55, 0.22)"
      : "rgba(255, 255, 255, 0.06)";
    ctx.lineWidth = 1;
    ctx.stroke();

    if (!item) continue;

    const tierMeta = TIER_STYLES[item.tier] ?? TIER_STYLES.TIER_1;

    // Serial pill (#01..#24)
    drawRoundedRect(ctx, 94, rowY + 20, 52, 26, 13);
    ctx.fillStyle = "rgba(212, 175, 55, 0.16)";
    ctx.fill();
    ctx.strokeStyle = "rgba(212, 175, 55, 0.42)";
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.fillStyle = "#F5DF96";
    ctx.font = "700 13px 'Geist Mono', ui-monospace, monospace";
    ctx.fillText(
      `#${String(item.sortOrder).padStart(2, "0")}`,
      120,
      rowY + 38
    );

    // Tier pill
    drawRoundedRect(ctx, 156, rowY + 20, 92, 26, 13);
    ctx.fillStyle = tierMeta.bg;
    ctx.fill();
    ctx.strokeStyle = tierMeta.border;
    ctx.stroke();

    ctx.fillStyle = tierMeta.text;
    ctx.font = "700 11px 'Geist Mono', ui-monospace, monospace";
    ctx.fillText(tierMeta.label, 202, rowY + 37);

    // Category Name (Left side)
    ctx.textAlign = "left";
    ctx.fillStyle = "#FFFFFF";
    ctx.font = "700 20px 'Plus Jakarta Sans', system-ui, sans-serif";
    ctx.fillText(
      truncateTextToWidth(ctx, item.categoryName, 445),
      94,
      rowY + 82
    );

    // Subtle divider between Category & Voted Finalist
    ctx.strokeStyle = "rgba(255, 255, 255, 0.07)";
    ctx.beginPath();
    ctx.moveTo(558, rowY + 22);
    ctx.lineTo(558, rowY + rowHeight - 22);
    ctx.stroke();

    // Voted Finalist (Right side)
    ctx.textAlign = "right";
    ctx.fillStyle = "#6EE7B7";
    ctx.font = "700 11px 'Geist Mono', ui-monospace, monospace";
    ctx.fillText("✓ VOTED FINALIST", 984, rowY + 35);

    ctx.fillStyle = "#F5DF96";
    ctx.font = "800 22px 'Plus Jakarta Sans', system-ui, sans-serif";
    ctx.fillText(
      truncateTextToWidth(ctx, item.nomineeName, 408),
      984,
      rowY + 69
    );

    if (item.nomineeSubtitle) {
      ctx.fillStyle = "#A1A1AA";
      ctx.font = "500 14px 'Onest', system-ui, sans-serif";
      ctx.fillText(
        truncateTextToWidth(ctx, item.nomineeSubtitle, 408),
        984,
        rowY + 93
      );
    }
  }

  // 7. Certificate Footer
  ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
  ctx.lineWidth = 1;
  ctx.setLineDash([6, 6]);
  ctx.beginPath();
  ctx.moveTo(72, 1388);
  ctx.lineTo(CANVAS_WIDTH - 72, 1388);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.textAlign = "left";
  ctx.fillStyle = "#D4D4D8";
  ctx.font = "600 15px 'Onest', system-ui, sans-serif";
  ctx.fillText(
    "Malaysian WAV Community · MYWAV Awards 2026 Official Voting Certificate",
    72,
    1422
  );

  // Page Indicator Pill on Right
  drawRoundedRect(ctx, 880, 1399, 128, 32, 16);
  ctx.fillStyle = "rgba(212, 175, 55, 0.16)";
  ctx.fill();
  ctx.strokeStyle = "rgba(212, 175, 55, 0.48)";
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.fillStyle = "#F5DF96";
  ctx.font = "700 14px 'Geist Mono', ui-monospace, monospace";
  ctx.fillText(`Page ${pageNumber} / 3`, 944, 1420);

  // Subtle Footer Credit
  ctx.textAlign = "center";
  ctx.fillStyle = "#71717A";
  ctx.font = "500 13px 'Onest', system-ui, sans-serif";
  ctx.fillText("Developed by daeyeyo (@tonebit)", CANVAS_WIDTH / 2, 1464);

  return canvas.toDataURL("image/png");
}

export async function renderCertificatePagePng(
  input: CertificateBallotInput,
  pageNumber: 1 | 2 | 3
): Promise<string> {
  const { crestImg, avatarImg } = await loadCertificateAssets(input);
  return drawCertificatePageWithAssets(input, pageNumber, crestImg, avatarImg);
}

export async function renderAllCertificatePages(
  input: CertificateBallotInput
): Promise<[string, string, string]> {
  const { crestImg, avatarImg } = await loadCertificateAssets(input);
  const p1 = drawCertificatePageWithAssets(input, 1, crestImg, avatarImg);
  const p2 = drawCertificatePageWithAssets(input, 2, crestImg, avatarImg);
  const p3 = drawCertificatePageWithAssets(input, 3, crestImg, avatarImg);
  return [p1, p2, p3];
}

export function triggerPngDownload(dataUrl: string, filename: string): void {
  const link = document.createElement("a");
  link.download = filename;
  link.href = dataUrl;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
