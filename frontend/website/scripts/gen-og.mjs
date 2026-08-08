/**
 * Generates social OG images (1200×630) for each locale + a logo square.
 * Requires a TTF/OTF font on disk — points to the fontsource woff2 assets.
 * Usage: `pnpm run og` (from frontend/website)
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import satori from "satori";
import sharp from "sharp";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = join(root, "public", "og");

const LOCALES = [
  { code: "en", name: "Opseron", sub: "The enterprise operating system" },
  { code: "fr", name: "Opseron", sub: "Le système d'exploitation d'entreprise" },
  { code: "de", name: "Opseron", sub: "Das Enterprise-Betriebssystem" },
  { code: "es", name: "Opseron", sub: "El sistema operativo empresarial" },
  { code: "zh", name: "Opseron", sub: "企业操作系统" },
  { code: "ar", name: "Opseron", sub: "نظام تشغيل المؤسسات" },
];

const CREAM = "#f2efe9";
const INK = "#121212";
const ACCENT = "#ff3e1a";
const GOLD = "#f5b942";
const HAIR = "#c7c0b2";

async function loadFonts() {
  const dir = join(root, "scripts", "fonts");
  const files = {
    barlowBold: join(dir, "Barlow-Bold.ttf"),
    barlowMedium: join(dir, "Barlow-Medium.ttf"),
    serifItalic: join(dir, "InstrumentSerif-Italic.ttf"),
  };
  for (const f of Object.values(files)) {
    if (!existsSync(f)) {
      throw new Error(`Missing scripts/fonts/${f.split(/[\\/]/).pop()} — download from google/fonts repo and place it there`);
    }
  }
  return {
    barlowBold: await readFile(files.barlowBold),
    barlowMedium: await readFile(files.barlowMedium),
    serifItalic: await readFile(files.serifItalic),
  };
}

function crosshairMark() {
  return {
    type: "div",
    props: {
      style: {
        display: "flex",
        alignItems: "center",
        gap: "16px",
      },
      children: [
        {
          type: "div",
          props: {
            style: {
              width: "44px",
              height: "44px",
              display: "flex",
              border: `2px solid ${ACCENT}`,
              borderRadius: "50%",
              position: "relative",
            },
            children: [
              { type: "div", props: { style: { position: "absolute", left: "20px", top: "-6px", width: "4px", height: "56px", background: ACCENT } } },
              { type: "div", props: { style: { position: "absolute", top: "20px", left: "-6px", width: "56px", height: "4px", background: ACCENT } } },
            ],
          },
        },
        {
          type: "span",
          props: {
            style: { fontFamily: "Barlow", fontWeight: 700, fontSize: "30px", color: INK },
            children: "Opseron",
          },
        },
      ],
    },
  };
}

function homeCard(locale) {
  return {
    type: "div",
    props: {
      style: {
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: "56px 64px",
        backgroundColor: CREAM,
        color: INK,
      },
      children: [
        crosshairMark(),
        {
          type: "div",
          props: {
            style: { display: "flex", flexDirection: "column", gap: "8px" },
            children: [
              {
                type: "div",
                props: {
                  style: { fontFamily: "Barlow", fontWeight: 700, fontSize: "76px", lineHeight: 1.05, color: INK },
                  children: "Run the whole company,",
                },
              },
              {
                type: "div",
                props: {
                  style: { fontFamily: "InstrumentSerif", fontStyle: "italic", fontSize: "88px", lineHeight: 1.05, color: ACCENT },
                  children: "on one system.",
                },
              },
            ],
          },
        },
        {
          type: "div",
          props: {
            style: { display: "flex", justifyContent: "space-between", alignItems: "center", borderTop: `1px solid ${HAIR}`, paddingTop: "24px" },
            children: [
              { type: "span", props: { style: { fontFamily: "Barlow", fontWeight: 500, fontSize: "24px", color: INK }, children: locale.sub } },
              {
                type: "span",
                props: {
                  style: {
                    fontFamily: "Barlow",
                    fontWeight: 700,
                    fontSize: "20px",
                    letterSpacing: "2px",
                    color: INK,
                    background: GOLD,
                    padding: "10px 22px",
                    borderRadius: "999px",
                  },
                  children: "LIVE IN < 24H",
                },
              },
            ],
          },
        },
      ],
    },
  };
}

function logoCard() {
  return {
    type: "div",
    props: {
      style: {
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: "20px",
        backgroundColor: CREAM,
      },
      children: [
        {
          type: "div",
          props: {
            style: {
              width: "140px",
              height: "140px",
              display: "flex",
              border: `4px solid ${INK}`,
              borderRadius: "50%",
              position: "relative",
            },
            children: [
              { type: "div", props: { style: { position: "absolute", left: "66px", top: "-16px", width: "8px", height: "172px", background: ACCENT } } },
              { type: "div", props: { style: { position: "absolute", top: "66px", left: "-16px", width: "172px", height: "8px", background: ACCENT } } },
            ],
          },
        },
        { type: "div", props: { style: { fontFamily: "Barlow", fontWeight: 700, fontSize: "56px", color: INK }, children: "Opseron" } },
      ],
    },
  };
}

async function main() {
  const fonts = await loadFonts();
  const fontList = [
    { name: "Barlow", data: fonts.barlowBold, weight: 700, style: "normal" },
    { name: "Barlow", data: fonts.barlowMedium, weight: 500, style: "normal" },
    { name: "InstrumentSerif", data: fonts.serifItalic, weight: 400, style: "italic" },
  ];
  for (const locale of LOCALES) {
    const dir = join(outDir, locale.code);
    await mkdir(dir, { recursive: true });
    const svg = await satori(homeCard(locale), {
      width: 1200,
      height: 630,
      fonts: fontList,
    });
    const png = await sharp(Buffer.from(svg)).png().toBuffer();
    await writeFile(join(dir, "home.png"), png);
    console.log(`✓ ${locale.code}/home.png`);
  }
  await mkdir(join(outDir, "en"), { recursive: true });
  const svg = await satori(logoCard(), { width: 1200, height: 630, fonts: fontList });
  const png = await sharp(Buffer.from(svg)).png().toBuffer();
  await writeFile(join(outDir, "en", "logo.png"), png);
  console.log("✓ en/logo.png");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
