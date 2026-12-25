import { stripMarkdown } from "./markdown.js";

export class VoiceController {
  constructor({ onTranscript, onListeningChange, onSpeakingChange, onStatus }) {
    this.onTranscript = onTranscript;
    this.onListeningChange = onListeningChange;
    this.onSpeakingChange = onSpeakingChange;
    this.onStatus = onStatus;

    this.ttsEnabled = false;
    this.isListening = false;
    this.recognition = null;

    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    this.recognitionSupported = Boolean(SpeechRec);
    this.synthesisSupported = "speechSynthesis" in window;

    if (SpeechRec) {
      const rec = new SpeechRec();
      rec.lang = navigator.language || "en-US";
      rec.interimResults = true;
      rec.continuous = false;

      rec.onstart = () => {
        this.isListening = true;
        this.onListeningChange?.(true);
      };

      rec.onresult = (event) => {
        let transcript = "";
        let isFinal = false;
        for (let i = event.resultIndex; i < event.results.length; i++) {
          transcript += event.results[i][0].transcript;
          if (event.results[i].isFinal) isFinal = true;
        }
        this.onTranscript?.(transcript.trim(), isFinal);
      };

      rec.onerror = (event) => {
        this.isListening = false;
        this.onListeningChange?.(false);
        if (event.error !== "aborted" && event.error !== "no-speech") {
          this.onStatus?.(`Voice input error: ${event.error}`);
        }
      };

      rec.onend = () => {
        this.isListening = false;
        this.onListeningChange?.(false);
      };

      this.recognition = rec;
    }
  }

  toggleListening() {
    if (!this.recognitionSupported || !this.recognition) {
      this.onStatus?.("Voice input is not supported in this browser.");
      return false;
    }
    if (this.isListening) {
      this.recognition.stop();
      return false;
    }
    this.stopSpeaking();
    try {
      this.recognition.start();
      return true;
    } catch {
      this.onStatus?.("Could not start microphone listening.");
      return false;
    }
  }

  toggleTts() {
    if (!this.synthesisSupported) {
      this.onStatus?.("Voice output (SpeechSynthesis) is not supported in this browser.");
      this.ttsEnabled = false;
      return false;
    }
    this.ttsEnabled = !this.ttsEnabled;
    if (!this.ttsEnabled) this.stopSpeaking();
    return this.ttsEnabled;
  }

  speak(markdownText) {
    if (!this.ttsEnabled || !this.synthesisSupported) return;
    const clean = stripMarkdown(markdownText);
    if (!clean) return;

    this.stopSpeaking();
    const utter = new SpeechSynthesisUtterance(clean.slice(0, 1200));
    utter.rate = 0.98;
    utter.pitch = 0.96;

    const voices = window.speechSynthesis.getVoices();
    const preferred =
      voices.find((v) => /en/i.test(v.lang) && /natural|google|samantha|aria|daniel/i.test(v.name)) ||
      voices.find((v) => /en/i.test(v.lang));
    if (preferred) utter.voice = preferred;

    utter.onstart = () => this.onSpeakingChange?.(true);
    utter.onend = () => this.onSpeakingChange?.(false);
    utter.onerror = () => this.onSpeakingChange?.(false);

    window.speechSynthesis.speak(utter);
  }

  stopSpeaking() {
    if (this.synthesisSupported) {
      window.speechSynthesis.cancel();
      this.onSpeakingChange?.(false);
    }
  }
}
