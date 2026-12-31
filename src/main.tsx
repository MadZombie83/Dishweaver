import { createRoot } from "react-dom/client";
import { Capacitor, SystemBars, SystemBarsStyle } from "@capacitor/core";
import RecipeApp from "./recipe-app";
import { VoiceSpeechRoot } from "./components/voice-speech";
import "./styles.css";

const darkScheme = window.matchMedia("(prefers-color-scheme: dark)");

function syncSystemBars() {
  if (!Capacitor.isNativePlatform()) return;
  void SystemBars.setStyle({ style: darkScheme.matches ? SystemBarsStyle.Dark : SystemBarsStyle.Light }).catch(() => {});
}

syncSystemBars();
darkScheme.addEventListener("change", syncSystemBars);

createRoot(document.getElementById("root")!).render(<VoiceSpeechRoot><RecipeApp /></VoiceSpeechRoot>);
