import { Capacitor, registerPlugin, type PluginListenerHandle } from "@capacitor/core";
import type { SpeechEvent, SpeechProvider } from "./speech-session";
export type VoiceStatus = {
  enabled: boolean; supported: boolean; status: string; phase: string;
  processing: "device"; language: "en"; model: string;
  totalBytes: number; downloadedBytes: number; storedBytes: number;
  microphonePermission?: string;
};
export interface OfflineSpeechProvider extends SpeechProvider {
  status(): Promise<VoiceStatus>;
  configure(options: { enabled: boolean }): Promise<VoiceStatus>;
  install(): Promise<VoiceStatus>;
  removeModel(): Promise<VoiceStatus>;
  addListener(event: "session", listener: (event: SpeechEvent) => void): Promise<PluginListenerHandle>;
  addListener(event: "modelProgress", listener: (event: VoiceStatus) => void): Promise<PluginListenerHandle>;
}
export const voiceNative = Capacitor.isNativePlatform();
export const OfflineSpeech = registerPlugin<OfflineSpeechProvider>("OfflineSpeech");
