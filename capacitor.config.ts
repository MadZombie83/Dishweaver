import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "app.reelcipe.cookbook",
  appName: "Dishweaver",
  webDir: "dist",
  android: { allowMixedContent: false },
  plugins: { SystemBars: { style: "LIGHT" } },
};
export default config;
