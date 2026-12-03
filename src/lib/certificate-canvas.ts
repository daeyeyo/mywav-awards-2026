import { formatMytCertificateDateTime } from "@/lib/time";
import { resolveAvatarUrl, toCorsSafeImageUrl } from "@/lib/utils";
import type { CategoryTier, CategoryType } from "@/types/database";

export interface CertificateVoteItem {
  sortOrder: number;
  categoryName: string;
  tier: CategoryTier;
  nomineeType: CategoryType;
  nomineeName: string;
  nomineeSubtitle?: string | null;
  nomineeAvatarUrl?: string | null;
  nomineeSecondaryAvatarUrl?: string | null;
  nomineeDiscordId?: string | null;
  nomineeSecondaryDiscordId?: string | null;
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

const CANVAS_WIDTH = 1500;
const CANVAS_HEIGHT = 2120;

const TIER_STYLES: Record<
  CategoryTier,
  { label: string; text: string; border: string; bg: string }
> = {
  TIER_1: {
    label: "SPECIAL",
    text: "#E4E4E7",
    border: "rgba(212, 212, 216, 0.36)",
    bg: "rgba(212, 212, 216, 0.11)",
  },
  TIER_2: {
    label: "BONSANG",
    text: "#7DD3FC",
    border: "rgba(56, 189, 248, 0.42)",
    bg: "rgba(56, 189, 248, 0.12)",
  },
  TIER_3: {
    label: "DAESANG",
    text: "#F5DF96",
    border: "rgba(212, 175, 55, 0.52)",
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

function drawImageCover(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number
) {
  const sw = img.naturalWidth || img.width;
  const sh = img.naturalHeight || img.height;
  if (!sw || !sh) {
    ctx.drawImage(img, dx, dy, dw, dh);
    return;
  }
  const srcRatio = sw / sh;
  const dstRatio = dw / dh;
  let sx = 0;
  let sy = 0;
  let sWidth = sw;
  let sHeight = sh;

  if (srcRatio > dstRatio) {
    sWidth = sh * dstRatio;
    sx = (sw - sWidth) / 2;
  } else if (srcRatio < dstRatio) {
    sHeight = sw / dstRatio;
    sy = (sh - sHeight) / 2;
  }

  ctx.drawImage(img, sx, sy, sWidth, sHeight, dx, dy, dw, dh);
}

function getInitials(label: string, fallback = "MW"): string {
  const words = label
    .trim()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return fallback;
  if (words.length === 1) {
    return words[0].slice(0, 2).toUpperCase();
  }
  return `${words[0][0] ?? ""}${words[1][0] ?? ""}`.toUpperCase();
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

function getItemImageUrls(item: CertificateVoteItem): {
  primaryUrl: string | null;
  secondaryUrl: string | null;
} {
  if (item.nomineeType === "DUO") {
    const pRaw = resolveAvatarUrl(
      item.nomineeAvatarUrl,
      item.nomineeDiscordId,
      256
    );
    const sRaw = resolveAvatarUrl(
      item.nomineeSecondaryAvatarUrl,
      item.nomineeSecondaryDiscordId,
      256
    );
    return {
      primaryUrl: pRaw ? toCorsSafeImageUrl(pRaw) : null,
      secondaryUrl: sRaw ? toCorsSafeImageUrl(sRaw) : null,
    };
  }

  if (item.nomineeType === "MEMBER") {
    const pRaw = resolveAvatarUrl(
      item.nomineeAvatarUrl,
      item.nomineeDiscordId,
      256
    );
    return {
      primaryUrl: pRaw ? toCorsSafeImageUrl(pRaw) : null,
      secondaryUrl: null,
    };
  }

  // CUSTOM category: load icon/avatar if provided, else use clean tier monogram badge
  const customRaw = item.nomineeAvatarUrl?.trim();
  return {
    primaryUrl: customRaw ? toCorsSafeImageUrl(customRaw) : null,
    secondaryUrl: null,
  };
}

async function loadCertificateAssets(input: CertificateBallotInput) {
  if (typeof document !== "undefined" && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Proceed with fallback fonts
    }
  }

  const voterSafeUrl = toCorsSafeImageUrl(
    resolveAvatarUrl(input.voterAvatarUrl, input.voterDiscordId, 256)
  );

  const uniqueUrls = new Set<string>(["/logos/mywav-icon.png", voterSafeUrl]);
  for (const item of input.items) {
    const { primaryUrl, secondaryUrl } = getItemImageUrls(item);
    if (primaryUrl) uniqueUrls.add(primaryUrl);
    if (secondaryUrl) uniqueUrls.add(secondaryUrl);
  }

  const entries = await Promise.all(
    Array.from(uniqueUrls).map(async (url) => {
      const img = await loadImageSafe(url);
      return [url, img] as const;
    })
  );

  const imageMap = new Map<string, HTMLImageElement | null>(entries);
  return {
    crestImg: imageMap.get("/logos/mywav-icon.png") ?? null,
    voterAvatarImg: imageMap.get(voterSafeUrl) ?? null,
    imageMap,
  };
}

function drawRoundedIcon(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  radius: number,
  img: HTMLImageElement | null,
  fallbackText: string,
  tierMeta: { text: string; border: string; bg: string }
) {
  ctx.save();
  drawRoundedRect(ctx, x, y, size, size, radius);
  ctx.clip();
  if (img) {
    ctx.fillStyle = "#161622";
    ctx.fillRect(x, y, size, size);
    drawImageCover(ctx, img, x, y, size, size);
  } else {
    ctx.fillStyle = tierMeta.bg;
    ctx.fillRect(x, y, size, size);
    ctx.fillStyle = tierMeta.text;
    ctx.font = "800 22px 'Plus Jakarta Sans', system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(fallbackText, x + size / 2, y + size / 2 + 1);
  }
  ctx.restore();

  drawRoundedRect(ctx, x, y, size, size, radius);
  ctx.strokeStyle = img ? "rgba(212, 175, 55, 0.45)" : tierMeta.border;
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function drawCircularAvatar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  img: HTMLImageElement | null,
  fallbackText: string,
  borderColor: string
) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();
  if (img) {
    ctx.fillStyle = "#161622";
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    drawImageCover(ctx, img, cx - r, cy - r, r * 2, r * 2);
  } else {
    ctx.fillStyle = "#222233";
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    ctx.fillStyle = "#F5DF96";
    ctx.font = `800 ${Math.round(r * 0.72)}px 'Plus Jakarta Sans', system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(fallbackText, cx, cy + 1);
  }
  ctx.restore();

  ctx.beginPath();
  ctx.arc(cx, cy, r + 1, 0, Math.PI * 2);
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 2;
  ctx.stroke();
}

export async function renderVotingCertificatePng(
  input: CertificateBallotInput
): Promise<string> {
  const { crestImg, voterAvatarImg, imageMap } = await loadCertificateAssets(input);

  const canvas = document.createElement("canvas");
  canvas.width = CANVAS_WIDTH;
  canvas.height = CANVAS_HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("2D canvas context unavailable.");
  }

  const sortedItems = [...input.items]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .slice(0, 24);

  // 1. Background Base + Gold Radial Spotlight
  ctx.fillStyle = "#09090E";
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

  const bgGrad = ctx.createRadialGradient(
    CANVAS_WIDTH / 2,
    220,
    60,
    CANVAS_WIDTH / 2,
    CANVAS_HEIGHT / 2,
    1300
  );
  bgGrad.addColorStop(0, "rgba(212, 175, 55, 0.14)");
  bgGrad.addColorStop(0.45, "rgba(20, 20, 32, 0.65)");
  bgGrad.addColorStop(1, "rgba(9, 9, 14, 0.98)");
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

  // Subtle decorative grid dots
  ctx.fillStyle = "rgba(255, 255, 255, 0.025)";
  for (let gx = 64; gx < CANVAS_WIDTH - 48; gx += 40) {
    for (let gy = 64; gy < CANVAS_HEIGHT - 48; gy += 40) {
      ctx.fillRect(gx, gy, 1.5, 1.5);
    }
  }

  // 2. Double Gold Certificate Borders
  drawRoundedRect(ctx, 28, 28, CANVAS_WIDTH - 56, CANVAS_HEIGHT - 56, 38);
  ctx.strokeStyle = "rgba(212, 175, 55, 0.45)";
  ctx.lineWidth = 2.25;
  ctx.stroke();

  drawRoundedRect(ctx, 44, 44, CANVAS_WIDTH - 88, CANVAS_HEIGHT - 88, 30);
  ctx.strokeStyle = "rgba(255, 255, 255, 0.08)";
  ctx.lineWidth = 1;
  ctx.stroke();

  // 3. Certificate Header (y = 70..186)
  drawRoundedRect(ctx, 76, 72, 82, 82, 20);
  ctx.fillStyle = "rgba(212, 175, 55, 0.12)";
  ctx.fill();
  ctx.strokeStyle = "rgba(212, 175, 55, 0.5)";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  if (crestImg) {
    ctx.drawImage(crestImg, 91, 87, 52, 52);
  } else {
    ctx.fillStyle = "#F5DF96";
    ctx.font = "800 28px 'Plus Jakarta Sans', system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("MW", 117, 113);
  }

  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#E5C358";
  ctx.font = "700 16px 'Onest', system-ui, sans-serif";
  ctx.fillText("MALAYSIAN WAV COMMUNITY · OFFICIAL RECORD", 178, 95);

  ctx.fillStyle = "#FFFFFF";
  ctx.font = "800 38px 'Plus Jakarta Sans', system-ui, sans-serif";
  ctx.fillText("MYWAV Awards 2026", 178, 136);

  ctx.fillStyle = "#A1A1AA";
  ctx.font = "600 17px 'Onest', system-ui, sans-serif";
  ctx.fillText("Official Voting Certificate · Complete 24-Category Ballot", 178, 162);

  // Right Header Pills
  drawRoundedRect(ctx, 1132, 74, 292, 38, 19);
  ctx.fillStyle = "rgba(212, 175, 55, 0.16)";
  ctx.fill();
  ctx.strokeStyle = "rgba(212, 175, 55, 0.52)";
  ctx.lineWidth = 1.25;
  ctx.stroke();
  ctx.textAlign = "center";
  ctx.fillStyle = "#F5DF96";
  ctx.font = "700 14px 'Geist Mono', ui-monospace, monospace";
  ctx.fillText("OFFICIAL 24 / 24 BALLOT", 1278, 98);

  drawRoundedRect(ctx, 1152, 122, 272, 32, 16);
  ctx.fillStyle = "rgba(16, 185, 129, 0.14)";
  ctx.fill();
  ctx.strokeStyle = "rgba(52, 211, 153, 0.42)";
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = "#6EE7B7";
  ctx.font = "700 13px 'Geist Mono', ui-monospace, monospace";
  ctx.fillText("VERIFIED MALAYSIAN WAV VOTE", 1288, 143);

  // Header Divider
  ctx.strokeStyle = "rgba(255, 255, 255, 0.1)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(76, 184);
  ctx.lineTo(CANVAS_WIDTH - 76, 184);
  ctx.stroke();

  // 4. Voter & Timestamp Metadata Card (y = 206..338)
  drawRoundedRect(ctx, 76, 206, 1348, 132, 24);
  ctx.fillStyle = "rgba(22, 22, 32, 0.92)";
  ctx.fill();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.11)";
  ctx.lineWidth = 1.25;
  ctx.stroke();

  const voterAvX = 148;
  const voterAvY = 272;
  drawCircularAvatar(
    ctx,
    voterAvX,
    voterAvY,
    42,
    voterAvatarImg,
    getInitials(input.voterDisplayName, "W"),
    "rgba(212, 175, 55, 0.78)"
  );

  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#A1A1AA";
  ctx.font = "700 12px 'Geist Mono', ui-monospace, monospace";
  ctx.fillText("VOTER IDENTITY", 214, 236);

  ctx.fillStyle = "#FFFFFF";
  ctx.font = "800 28px 'Plus Jakarta Sans', system-ui, sans-serif";
  ctx.fillText(truncateTextToWidth(ctx, input.voterDisplayName, 600), 214, 271);

  const handleText = input.voterUsername
    ? `@${input.voterUsername}`
    : input.voterDiscordId
      ? `Discord ID: ${input.voterDiscordId}`
      : "Verified Malaysian WAV Member";
  ctx.fillStyle = "#D4D4D8";
  ctx.font = "500 16px 'Onest', system-ui, sans-serif";
  ctx.fillText(truncateTextToWidth(ctx, handleText, 600), 214, 297);

  ctx.fillStyle = "#71717A";
  ctx.font = "600 12px 'Geist Mono', ui-monospace, monospace";
  ctx.fillText(
    `BALLOT #${input.ballotNumber ?? 1} · 1 VOTE TICKET REDEEMED`,
    214,
    322
  );

  // Vertical Separator inside Metadata Card
  ctx.strokeStyle = "rgba(255, 255, 255, 0.09)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(860, 224);
  ctx.lineTo(860, 320);
  ctx.stroke();

  // Right Column: Timestamp (MYT) & Certificate ID
  ctx.fillStyle = "#A1A1AA";
  ctx.font = "700 12px 'Geist Mono', ui-monospace, monospace";
  ctx.fillText("DATE & TIME OF VOTING (MYT)", 892, 236);

  ctx.fillStyle = "#FFFFFF";
  ctx.font = "700 21px 'Onest', system-ui, sans-serif";
  ctx.fillText(formatMytCertificateDateTime(input.votedAtIso), 892, 266);

  ctx.fillStyle = "#A1A1AA";
  ctx.font = "700 12px 'Geist Mono', ui-monospace, monospace";
  ctx.fillText("CERTIFICATE / BALLOT ID", 892, 296);

  ctx.fillStyle = "#F5DF96";
  ctx.font = "700 18px 'Geist Mono', ui-monospace, monospace";
  ctx.fillText(truncateTextToWidth(ctx, input.receiptCode, 500), 892, 323);

  // 5. Section Header & Tier Legend (y = 374)
  ctx.textAlign = "left";
  ctx.fillStyle = "#E5C358";
  ctx.font = "700 14px 'Geist Mono', ui-monospace, monospace";
  ctx.fillText("OFFICIAL SELECTIONS · ALL 24 CATEGORIES", 78, 374);

  const legendItems: Array<{ label: string; color: string }> = [
    { label: "SPECIAL", color: "#E4E4E7" },
    { label: "BONSANG", color: "#7DD3FC" },
    { label: "DAESANG", color: "#F5DF96" },
  ];
  let lx = CANVAS_WIDTH - 78;
  ctx.font = "700 12px 'Geist Mono', ui-monospace, monospace";
  for (let i = legendItems.length - 1; i >= 0; i--) {
    const leg = legendItems[i];
    const w = ctx.measureText(leg.label).width;
    ctx.textAlign = "right";
    ctx.fillStyle = leg.color;
    ctx.fillText(leg.label, lx, 374);
    ctx.beginPath();
    ctx.arc(lx - w - 10, 369, 4, 0, Math.PI * 2);
    ctx.fill();
    lx -= w + 34;
  }

  // 6. 2-Column × 12-Row Category Cards Grid (y = 392..1964)
  const gridStartY = 392;
  const colPositions = [76, 760];
  const cardWidth = 664;
  const cardHeight = 120;
  const rowGap = 12;

  for (let i = 0; i < 24; i++) {
    const col = i < 12 ? 0 : 1;
    const row = i % 12;
    const cardX = colPositions[col];
    const cardY = gridStartY + row * (cardHeight + rowGap);
    const item = sortedItems[i];

    drawRoundedRect(ctx, cardX, cardY, cardWidth, cardHeight, 18);
    ctx.fillStyle =
      row % 2 === 0 ? "rgba(20, 20, 29, 0.94)" : "rgba(17, 17, 25, 0.94)";
    ctx.fill();
    ctx.strokeStyle = item
      ? "rgba(212, 175, 55, 0.24)"
      : "rgba(255, 255, 255, 0.06)";
    ctx.lineWidth = 1;
    ctx.stroke();

    if (!item) continue;

    const tierMeta = TIER_STYLES[item.tier] ?? TIER_STYLES.TIER_1;
    const { primaryUrl, secondaryUrl } = getItemImageUrls(item);
    const primaryImg = primaryUrl ? (imageMap.get(primaryUrl) ?? null) : null;
    const secondaryImg = secondaryUrl
      ? (imageMap.get(secondaryUrl) ?? null)
      : null;

    // Left Nominee Icon / Avatar Area (76px wide visual zone)
    const iconBoxX = cardX + 16;
    const iconBoxY = cardY + 24;
    const iconSize = 72;

    if (item.nomineeType === "DUO") {
      // Overlapping dual circular avatars
      drawCircularAvatar(
        ctx,
        iconBoxX + 24,
        cardY + 56,
        24,
        primaryImg,
        getInitials(item.nomineeName.split("×")[0] ?? item.nomineeName, "A"),
        "rgba(212, 175, 55, 0.55)"
      );
      // Cutout dark halo behind second avatar
      ctx.beginPath();
      ctx.arc(iconBoxX + 52, cardY + 66, 26, 0, Math.PI * 2);
      ctx.fillStyle = "#12121A";
      ctx.fill();
      drawCircularAvatar(
        ctx,
        iconBoxX + 52,
        cardY + 66,
        24,
        secondaryImg,
        getInitials(item.nomineeName.split("×")[1] ?? item.nomineeName, "B"),
        "rgba(212, 175, 55, 0.72)"
      );
    } else {
      const fallback = getInitials(item.nomineeName, "MW");
      drawRoundedIcon(
        ctx,
        iconBoxX,
        iconBoxY,
        iconSize,
        18,
        primaryImg,
        fallback,
        tierMeta
      );
    }

    const textX = cardX + 106;
    const textRight = cardX + cardWidth - 18;
    const textMaxWidth = textRight - textX;

    // Top Meta Row: #XX serial pill + tier pill + right VOTED badge
    drawRoundedRect(ctx, textX, cardY + 14, 46, 22, 11);
    ctx.fillStyle = "rgba(212, 175, 55, 0.16)";
    ctx.fill();
    ctx.strokeStyle = "rgba(212, 175, 55, 0.42)";
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = "#F5DF96";
    ctx.font = "700 12px 'Geist Mono', ui-monospace, monospace";
    ctx.fillText(
      `#${String(item.sortOrder).padStart(2, "0")}`,
      textX + 23,
      cardY + 29
    );

    drawRoundedRect(ctx, textX + 54, cardY + 14, 82, 22, 11);
    ctx.fillStyle = tierMeta.bg;
    ctx.fill();
    ctx.strokeStyle = tierMeta.border;
    ctx.stroke();
    ctx.fillStyle = tierMeta.text;
    ctx.font = "700 11px 'Geist Mono', ui-monospace, monospace";
    ctx.fillText(tierMeta.label, textX + 95, cardY + 29);

    ctx.textAlign = "right";
    ctx.fillStyle = "#6EE7B7";
    ctx.font = "700 11px 'Geist Mono', ui-monospace, monospace";
    ctx.fillText("✓ VOTED", textRight, cardY + 29);

    // Category Name
    ctx.textAlign = "left";
    ctx.fillStyle = "#D4D4D8";
    ctx.font = "600 17px 'Onest', system-ui, sans-serif";
    ctx.fillText(
      truncateTextToWidth(ctx, item.categoryName, textMaxWidth),
      textX,
      cardY + 64
    );

    // Voted Nominee Name
    ctx.fillStyle = "#F5DF96";
    ctx.font = "800 21px 'Plus Jakarta Sans', system-ui, sans-serif";
    ctx.fillText(
      truncateTextToWidth(ctx, item.nomineeName, textMaxWidth),
      textX,
      cardY + 96
    );
  }

  // 7. Certificate Footer (y = 1994..2088)
  ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
  ctx.lineWidth = 1;
  ctx.setLineDash([6, 6]);
  ctx.beginPath();
  ctx.moveTo(76, 1992);
  ctx.lineTo(CANVAS_WIDTH - 76, 1992);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.textAlign = "left";
  ctx.fillStyle = "#D4D4D8";
  ctx.font = "600 16px 'Onest', system-ui, sans-serif";
  ctx.fillText(
    "Malaysian WAV Community · MYWAV Awards 2026 Official Voting Certificate",
    76,
    2028
  );

  // Right Verified 24/24 Pill
  drawRoundedRect(ctx, CANVAS_WIDTH - 246, 2004, 170, 32, 16);
  ctx.fillStyle = "rgba(212, 175, 55, 0.16)";
  ctx.fill();
  ctx.strokeStyle = "rgba(212, 175, 55, 0.48)";
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.fillStyle = "#F5DF96";
  ctx.font = "700 13px 'Geist Mono', ui-monospace, monospace";
  ctx.fillText("24 / 24 VERIFIED", CANVAS_WIDTH - 161, 2025);

  // Subtle Footer Credit
  ctx.textAlign = "center";
  ctx.fillStyle = "#71717A";
  ctx.font = "500 14px 'Onest', system-ui, sans-serif";
  ctx.fillText("Developed by daeyeyo (@tonebit)", CANVAS_WIDTH / 2, 2066);

  return canvas.toDataURL("image/png");
}

export function triggerPngDownload(dataUrl: string, filename: string): void {
  const link = document.createElement("a");
  link.download = filename;
  link.href = dataUrl;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
