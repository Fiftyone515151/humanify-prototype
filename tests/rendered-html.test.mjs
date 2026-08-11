import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("build emits the Humanify application and capability assets", () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(projectRoot, "dist/client/.vite/manifest.json"), "utf8"));
  const appAsset = Object.values(manifest).find((entry) => String(entry.file).includes("HumanifyApp"));
  assert.ok(appAsset, "Humanify client bundle is missing");
  const javascript = fs.readFileSync(path.join(projectRoot, "dist/client", appAsset.file), "utf8");

  assert.match(javascript, /Turn your task into a reusable Skill/);
  assert.match(javascript, /New Chat/);
  assert.match(javascript, /Take the guided tour/);
  assert.match(javascript, /Internal Work/);
  assert.match(javascript, /Client Work/);
  assert.match(javascript, /Finish Task/);
  assert.match(javascript, /Review What Humanify Learned/);
  assert.match(javascript, /Skill Hub/);
  assert.match(javascript, /Turn one task into reusable organizational capability/);
  assert.match(javascript, /Most AI work disappears when the chat ends/);
  assert.match(javascript, /From one useful result to a reusable system/);
  assert.match(javascript, /Learn more about Humanify/);
  assert.match(javascript, /The Problem/);
  assert.match(javascript, /The Solution/);
  assert.match(javascript, /Forward Deployed Engineer/);
  assert.match(javascript, /Let machines carry repetition/);
  assert.match(javascript, /Build knowledge that compounds with every task/);
  assert.match(javascript, /Get started/);
  assert.match(javascript, /Log in/);
  assert.match(javascript, /\/og\.png/);
  assert.ok(fs.existsSync(path.join(projectRoot, "dist/.openai/drizzle/0000_sharp_grim_reaper.sql")));
  assert.ok(fs.existsSync(path.join(projectRoot, "dist/client/demo/northstar-quarterly-report.pdf")));
  assert.ok(fs.existsSync(path.join(projectRoot, "dist/client/demo/northstar-financials.xlsx")));
  assert.ok(fs.existsSync(path.join(projectRoot, "dist/client/og.png")));
});
